import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { pool } from "./db.js";

export async function migrate() {
  const db = await pool.getConnection();
  let locked = false;

  try {
    // 서버 두 개가 동시에 테이블을 바꾸지 못하도록 순서를 기다려.
    const lock = await db.query(
      "SELECT GET_LOCK('geuncha_migrations',30) AS acquired",
    );
    if (lock[0].acquired !== 1) {
      throw new Error("Migration lock timeout");
    }
    locked = true;

    // 어떤 SQL 파일까지 실행했는지 적는 기록장이야.
    await db.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(100) PRIMARY KEY,
        checksum CHAR(64) NOT NULL,
        applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
      )`,
    );

    const files = await readdir("database/migrations");
    const sqlFiles = files.filter((file) => file.endsWith(".sql"));
    sqlFiles.sort();

    for (const file of sqlFiles) {
      const sourceRaw = await readFile(
        path.join("database/migrations", file),
        "utf8",
      );
      const source = sourceRaw.replace(/\r\n/g, "\n");
      // 내용의 지문을 비교해서, 이미 적용한 파일이 바뀌었는지 확인해.
      const checksum = createHash("sha256").update(source).digest("hex");
      const applied = await db.query(
        "SELECT checksum FROM schema_migrations WHERE version=?",
        [file],
      );
      if (applied.length > 0) {
        if (applied[0].checksum !== checksum) {
          throw new Error(`Migration checksum mismatch: ${file}`);
        }
        continue;
      }

      // 이 프로젝트의 변경 파일은 세미콜론으로 구분한 일반 SQL문만 사용해.
      // 문자열이나 주석 안에 세미콜론을 넣는 문법과 프로시저는 지원하지 않아.
      const statements = source.split(";");
      for (const statement of statements) {
        const sql = statement.replace(/^\s*--.*$/gm, "").trim();
        if (sql === "") {
          continue;
        }

        // 중간에 서버가 꺼져 다시 실행할 때, 이미 추가된 제약은 건너뛰어.
        // 003 파일처럼 'ALTER TABLE 이름 ADD CONSTRAINT 이름'인 문장을 확인해.
        const constraint = sql.match(
          /^ALTER TABLE\s+(\w+)\s+ADD CONSTRAINT\s+(\w+)\s/i,
        );
        if (constraint) {
          const existing = await db.query(
            `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
             WHERE CONSTRAINT_SCHEMA=DATABASE()
               AND TABLE_NAME=? AND CONSTRAINT_NAME=?`,
            [constraint[1], constraint[2]],
          );
          if (existing.length > 0) {
            continue;
          }
        }

        try {
          await db.query(sql);
        } catch (error) {
          throw new Error(`Migration failed: ${file}`, { cause: error });
        }
      }

      // 모든 문장이 끝난 파일만 완료했다고 기록해.
      await db.query(
        "INSERT INTO schema_migrations(version,checksum) VALUES (?,?)",
        [file, checksum],
      );
      console.log(`Applied ${file}`);
    }
  } finally {
    try {
      if (locked) {
        await db.query("SELECT RELEASE_LOCK('geuncha_migrations')");
      }
    } finally {
      // 잠금 해제에 실패해도 연결은 반납해야 다음 요청이 쓸 수 있어.
      await db.release();
    }
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  try {
    await migrate();
  } finally {
    await pool.end();
  }
}
