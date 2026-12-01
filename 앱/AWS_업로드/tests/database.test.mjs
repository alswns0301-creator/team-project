import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { after, test } from "node:test";

// 실제 DB 대신 가짜 연결을 써서 AWS 데이터에는 접속하지 않아.
process.env.NODE_ENV = "test";
process.env.DB_PASSWORD = "local-test-only";
const { pool, rows, one, json, dateSql, dateIso, transaction } =
  await import("../dist/api/apps/api/src/database/db.js");
const { migrate } =
  await import("../dist/api/apps/api/src/database/migrate.js");
const { statuses } = await import("../dist/api/packages/contracts/index.js");
after(async () => {
  await pool.end();
});

const migrationFiles = (await readdir("database/migrations"))
  .filter((file) => file.endsWith(".sql"))
  .sort();
const checksums = new Map();
for (const file of migrationFiles) {
  const source = await readFile(`database/migrations/${file}`, "utf8");
  checksums.set(
    file,
    createHash("sha256").update(source.replace(/\r\n/g, "\n")).digest("hex"),
  );
}

function fakeDatabase() {
  const applied = new Map();
  const constraints = new Set();
  const executed = [];
  let failConstraint = "";
  let lockResult = 1;
  let failUnlock = false;
  let released = 0;
  const db = {
    async query(sql, values = []) {
      executed.push(sql);
      if (sql.includes("GET_LOCK(")) return [{ acquired: lockResult }];
      if (sql.includes("RELEASE_LOCK(")) {
        if (failUnlock) throw new Error("test unlock failure");
        return [{ released: 1 }];
      }
      if (sql.startsWith("SELECT checksum")) {
        return applied.has(values[0])
          ? [{ checksum: applied.get(values[0]) }]
          : [];
      }
      if (sql.includes("FROM information_schema.TABLE_CONSTRAINTS")) {
        return constraints.has(values[1])
          ? [{ CONSTRAINT_NAME: values[1] }]
          : [];
      }
      if (sql.startsWith("INSERT INTO schema_migrations")) {
        applied.set(values[0], values[1]);
        return [];
      }
      const constraint = sql.match(/ADD CONSTRAINT\s+(\w+)/i);
      if (constraint) {
        if (constraint[1] === failConstraint)
          throw new Error("test DDL failure");
        assert.equal(
          constraints.has(constraint[1]),
          false,
          "제약을 중복 추가했어",
        );
        constraints.add(constraint[1]);
        return [];
      }
      if (/^(CREATE TABLE|ALTER TABLE)/.test(sql)) return [];
      throw new Error(`Unexpected test SQL: ${sql}`);
    },
    async release() {
      released++;
    },
  };
  return {
    db,
    applied,
    constraints,
    executed,
    failOn(name) {
      failConstraint = name;
    },
    timeout() {
      lockResult = 0;
    },
    failUnlock() {
      failUnlock = true;
    },
    get released() {
      return released;
    },
  };
}

test("새 설치 후 다시 실행해도 같은 변경을 중복 적용하지 않아", async (t) => {
  const state = fakeDatabase();
  t.mock.method(pool, "getConnection", async () => state.db);
  await migrate();
  assert.deepEqual([...state.applied.keys()], migrationFiles);
  assert.equal(state.constraints.size, 4);
  const ddlCount = state.executed.filter((sql) =>
    /^(CREATE TABLE|ALTER TABLE)/.test(sql),
  ).length;
  await migrate();
  assert.equal(
    state.executed.filter((sql) => /^(CREATE TABLE|ALTER TABLE)/.test(sql))
      .length,
    ddlCount + 1,
  );
  assert.equal(state.released, 2);
});

test("기존 설치의 새 제약 추가가 중간에 실패해도 이어서 적용해", async (t) => {
  const state = fakeDatabase();
  for (const file of migrationFiles.filter(
    (name) => !name.startsWith("003_"),
  )) {
    state.applied.set(file, checksums.get(file));
  }
  state.failOn("ck_payments_status");
  t.mock.method(pool, "getConnection", async () => state.db);
  await assert.rejects(
    migrate(),
    /Migration failed: 003_booking_payment_rules.sql/,
  );
  assert.equal(state.constraints.size, 2);
  assert.equal(state.applied.has("003_booking_payment_rules.sql"), false);
  state.failOn("");
  await migrate();
  assert.equal(state.constraints.size, 4);
  assert.equal(state.applied.has("003_booking_payment_rules.sql"), true);
  assert.equal(
    state.executed.filter(
      (sql) =>
        sql.startsWith("ALTER TABLE bookings") &&
        sql.includes("fk_bookings_payment_method"),
    ).length,
    1,
  );
  assert.equal(state.released, 2);
});

test("이미 적용한 SQL이 바뀌면 중단하고 연결을 반납해", async (t) => {
  const state = fakeDatabase();
  state.applied.set(migrationFiles[0], "changed-checksum");
  t.mock.method(pool, "getConnection", async () => state.db);
  await assert.rejects(migrate(), /Migration checksum mismatch/);
  assert.equal(state.constraints.size, 0);
  assert.equal(state.released, 1);
  assert.ok(state.executed.some((sql) => sql.includes("RELEASE_LOCK(")));
});

test("잠금을 못 얻으면 다른 연결의 잠금을 해제하지 않아", async (t) => {
  const state = fakeDatabase();
  state.timeout();
  t.mock.method(pool, "getConnection", async () => state.db);
  await assert.rejects(migrate(), /Migration lock timeout/);
  assert.equal(
    state.executed.some((sql) => sql.includes("RELEASE_LOCK(")),
    false,
  );
  assert.equal(state.released, 1);
});

test("잠금 해제에 오류가 나도 DB 연결은 반납해", async (t) => {
  const state = fakeDatabase();
  for (const [file, checksum] of checksums) state.applied.set(file, checksum);
  state.failUnlock();
  t.mock.method(pool, "getConnection", async () => state.db);
  await assert.rejects(migrate(), /test unlock failure/);
  assert.equal(state.released, 1);
});

test("DB의 예약 상태가 화면과 서버의 상태 목록과 같아", async () => {
  const sql = await readFile(
    "database/migrations/003_booking_payment_rules.sql",
    "utf8",
  );
  const check = sql.match(
    /ck_bookings_status\s+CHECK\s*\(BINARY status IN\s*\(([\s\S]*?)\)\)/,
  );
  assert.ok(check);
  const allowed = [...check[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(allowed, [...statuses]);
});

test("조회 결과의 이름만 바꾸고 입력값을 SQL과 분리해 전달해", async () => {
  const input = "O'Reilly; DROP TABLE users";
  const source = { host_id: "host-1", daily_price: 68000, analysis_json: null };
  const db = {
    async query(sql, values) {
      assert.equal(sql, "SELECT * FROM vehicles WHERE name=?");
      assert.deepEqual(values, [input]);
      return [source];
    },
  };
  assert.deepEqual(
    await rows(db, "SELECT * FROM vehicles WHERE name=?", [input]),
    [{ hostId: "host-1", dailyPrice: 68000, analysisJson: null }],
  );
  assert.equal(source.host_id, "host-1");
});

test("한 줄 조회의 빈 결과와 JSON 기본값을 처리해", async () => {
  const db = {
    async query() {
      return [];
    },
  };
  assert.equal(await one(db, "SELECT 1 WHERE FALSE"), undefined);
  assert.deepEqual(json(null, []), []);
  assert.deepEqual(json('["후방카메라"]', []), ["후방카메라"]);
  assert.deepEqual(json({ grade: "B" }, {}), { grade: "B" });
});

test("한국 시간으로 받은 예약 시간을 UTC로 저장하고 돌려줘", () => {
  const stored = dateSql("2026-12-01T10:00:00+09:00");
  assert.equal(stored, "2026-12-01 01:00:00.000");
  assert.equal(dateIso(stored), "2026-12-01T01:00:00.000Z");
  assert.equal(
    Date.parse(dateIso(stored)),
    Date.parse("2026-12-01T10:00:00+09:00"),
  );
});

test("묶음 저장은 성공하면 확정하고 실패하면 되돌려", async (t) => {
  const calls = [];
  const db = {
    async beginTransaction() {
      calls.push("begin");
    },
    async commit() {
      calls.push("commit");
    },
    async rollback() {
      calls.push("rollback");
    },
    release() {
      calls.push("release");
    },
  };
  t.mock.method(pool, "getConnection", async () => db);
  assert.equal(await transaction(async () => 7), 7);
  assert.deepEqual(calls, ["begin", "commit", "release"]);
  calls.length = 0;
  await assert.rejects(
    transaction(async () => {
      throw new Error("test save failure");
    }),
    /test save failure/,
  );
  assert.deepEqual(calls, ["begin", "rollback", "release"]);
});

test("기존 세 마이그레이션의 원본을 보존했어", async () => {
  const originals = new Map([
    [
      "001_initial.sql",
      "03200fef42779e6d3bc40aa568f79eade62032773fa1d6116122d64274dc9e69",
    ],
    [
      "002_chat_and_setup.sql",
      "d77b33235ff30a7a9bb281e5f50e976bd528932d3833124116a8c4e1a477ff43",
    ],
    [
      "002_ai_inspection_comparisons.sql",
      "7088e7ae7f7d91bc8a6f9819cc51f673e5d043fd6e07f3691b527da27bfeb1d5",
    ],
  ]);
  for (const [file, expected] of originals) {
    const actual = createHash("sha256")
      .update(await readFile(`database/migrations/${file}`))
      .digest("hex");
    assert.equal(actual, expected);
  }
});

test("읽기용 전체 SQL이 실제 변경 파일들과 같은 내용을 담고 있어", async () => {
  const normalize = (sql) => sql.replace(/^\s*--.*$/gm, "").replace(/\s/g, "");
  let original = "";
  for (const file of migrationFiles) {
    original += await readFile(`database/migrations/${file}`, "utf8");
  }
  const readable = await readFile("database/schema.sql", "utf8");
  assert.equal(normalize(readable), normalize(original));
});
