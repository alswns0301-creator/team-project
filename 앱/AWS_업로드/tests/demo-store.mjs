// API 흐름을 검사하는 메모리 저장소야. 실제 MariaDB 구문 검사를 대체하지 않아.
import { randomUUID } from "node:crypto";

export function createDemoStore() {
  let tables = Object.fromEntries(
    [
      "users",
      "user_roles",
      "sessions",
      "auth_challenges",
      "consent_records",
      "user_verifications",
      "uploads",
      "vehicles",
      "vehicle_photos",
      "vehicle_availability",
      "insurance_products",
      "bookings",
      "payment_methods",
      "payments",
      "chat_messages",
      "chat_reads",
      "inspections",
      "inspection_photos",
      "comparison_acknowledgements",
      "settlements",
      "reviews",
      "notification_settings",
      "inquiries",
      "inquiry_attachments",
      "payment_setups",
    ].map((name) => [name, []]),
  );
  const now = () => new Date().toISOString().slice(0, 23).replace("T", " ");
  const keys = {
    user_roles: ["user_id", "role"],
    sessions: ["token_hash"],
    user_verifications: ["user_id", "kind"],
    bookings: ["guest_id", "idempotency_key"],
    payments: ["idempotency_key"],
    chat_messages: ["sender_id", "client_message_id"],
    chat_reads: ["booking_id", "user_id"],
    inspections: ["booking_id", "phase"],
    inspection_photos: ["inspection_id", "angle"],
    comparison_acknowledgements: ["booking_id", "user_id"],
    settlements: ["booking_id"],
    notification_settings: ["user_id", "category"],
    inquiry_attachments: ["inquiry_id", "upload_id"],
  };
  function split(text) {
    const result = [];
    let start = 0,
      depth = 0,
      quote = false;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === "'") quote = !quote;
      if (quote) continue;
      if (text[i] === "(") depth++;
      if (text[i] === ")") depth--;
      if (text[i] === "," && depth === 0) {
        result.push(text.slice(start, i).trim());
        start = i + 1;
      }
    }
    result.push(text.slice(start).trim());
    return result;
  }
  function defaults(table) {
    const common = { created_at: now() };
    const values = {
      users: {
        email: null,
        status: "active",
        manner_temperature: 36.5,
        neighborhood: null,
        avatar_id: null,
      },
      vehicles: {
        year: 2023,
        size: "중형",
        body_type: "SUV",
        fuel: "전기차",
        seats: 5,
        transmission: "자동",
        efficiency: 5,
        efficiency_unit: "km/kWh",
        daily_price: 68000,
        status: "draft",
        grade: null,
        verification_status: "pending",
        pickup_address: "",
        pickup_instructions: "",
        description: "",
        latitude: 37.484,
        longitude: 126.929,
        options_json: "[]",
        details_saved_at: null,
        analysis_json: null,
        recommendation_json: null,
        version: 1,
        deleted_at: null,
      },
      insurance_products: { active: 1 },
      auth_challenges: { attempts: 0, verified: 0, consumed: 0 },
      consent_records: { user_id: null },
      payment_setups: { consumed: 0 },
      payment_methods: { status: "active", is_default: 0 },
      chat_messages: { sent_at: now(), seq: tables.chat_messages.length + 1 },
      inquiries: { status: "received" },
      settlements: { toll: 0 },
    };
    return { ...common, ...values[table] };
  }
  function filter(records, where, values) {
    let result = records;
    if (where.includes("v.id IN (SELECT p.vehicle_id FROM vehicle_photos p)")) {
      result = result.filter((vehicle) =>
        tables.vehicle_photos.some((photo) => photo.vehicle_id === vehicle.id),
      );
    }
    let valueIndex = 0;
    const originalWhere = where;
    values = [...values];
    where = where.replace(
      /(?:\w+\.)?(guest_id|host_id)=\? OR (?:\w+\.)?(guest_id|host_id)=\?/g,
      (_, a, b, offset) => {
        const index = (originalWhere.slice(0, offset).match(/\?/g) ?? [])
          .length;
        const [first, second] = values.splice(index, 2);
        result = result.filter((row) => row[a] === first || row[b] === second);
        return "";
      },
    );
    for (const match of where.matchAll(
      /(?:\w+\.)?(\w+)\s*(<>|<=|>=|=|<|>)\s*\?/g,
    )) {
      const [, column, op] = match;
      const value = values[valueIndex++];
      result = result.filter((row) => {
        if (!(column in row)) return true;
        if (op === "=") return row[column] == value;
        if (op === "<>") return row[column] != value;
        if (op === "<") return row[column] < value;
        if (op === ">") return row[column] > value;
        if (op === "<=") return row[column] <= value;
        return row[column] >= value;
      });
    }
    if (where.includes("'CONFIRMED','IN_USE'")) {
      result = result.filter(
        (row) =>
          ["CONFIRMED", "IN_USE"].includes(row.status) ||
          (["REQUESTED", "APPROVED"].includes(row.status) &&
            row.expires_at > now()),
      );
    } else {
      for (const match of where.matchAll(
        /(?:\w+\.)?(\w+)\s+(NOT )?IN\s*\(([^)]+)\)/g,
      )) {
        const allowed = [...match[3].matchAll(/'([^']+)'/g)].map(
          (value) => value[1],
        );
        if (!allowed.length) continue;
        result = result.filter(
          (row) =>
            !(match[1] in row) ||
            (match[2]
              ? !allowed.includes(row[match[1]])
              : allowed.includes(row[match[1]])),
        );
      }
    }
    for (const match of where.matchAll(
      /(?:\w+\.)?(\w+)\s*=\s*('([^']*)'|TRUE|FALSE)/g,
    )) {
      const value = match[3] ?? (match[2] === "TRUE" ? 1 : 0);
      result = result.filter(
        (row) => !(match[1] in row) || row[match[1]] == value,
      );
    }
    for (const match of where.matchAll(/(?:\w+\.)?(\w+) IS NULL/g))
      result = result.filter((row) => row[match[1]] == null);
    if (where.includes("expires_at>UTC_TIMESTAMP"))
      result = result.filter(
        (row) => !row.expires_at || row.expires_at > now(),
      );
    if (where.includes("expires_at<=UTC_TIMESTAMP"))
      result = result.filter(
        (row) => row.expires_at && row.expires_at <= now(),
      );
    if (where.includes("ends_at>UTC_TIMESTAMP"))
      result = result.filter((row) => row.ends_at > now());
    return result;
  }
  function getWhere(sql) {
    const pos = sql.lastIndexOf(" WHERE ");
    return pos < 0
      ? ""
      : sql.slice(pos + 7).split(/ ORDER BY | LIMIT | GROUP BY /)[0];
  }
  function joinBooking(booking) {
    const vehicle = tables.vehicles.find(
      (row) => row.id === booking.vehicle_id,
    );
    return {
      ...booking,
      vehicle_name: vehicle?.name,
      pickup_address: vehicle?.pickup_address,
      pickup_instructions: vehicle?.pickup_instructions,
      pickup_latitude: vehicle?.latitude,
      pickup_longitude: vehicle?.longitude,
      host_nickname: tables.users.find((row) => row.id === booking.host_id)
        ?.nickname,
      guest_nickname: tables.users.find((row) => row.id === booking.guest_id)
        ?.nickname,
      refund_status:
        tables.payments.find(
          (row) => row.booking_id === booking.id && row.kind === "refund",
        )?.status ?? null,
    };
  }
  async function runQuery(source, values = []) {
    const sql = source.replace(/\s+/g, " ").trim();
    if (sql === "SELECT 1") return [{ value: 1 }];
    if (sql.startsWith("INSERT")) {
      const match = sql.match(
        /^INSERT(?: IGNORE)? INTO (\w+)\s*\(([^)]+)\) VALUES\s*\((.*?)\)(?: ON |$)/,
      );
      if (!match) throw new Error("Unsupported test insert: " + sql);
      const [, table, fields, literals] = match;
      let i = 0;
      const row = defaults(table);
      split(fields).forEach((field, index) => {
        const item = split(literals)[index];
        row[field] =
          item === "?"
            ? values[i++]
            : item === "TRUE"
              ? 1
              : item === "FALSE"
                ? 0
                : item.startsWith("'")
                  ? item.slice(1, -1)
                  : item.includes("UTC_TIMESTAMP")
                    ? now()
                    : Number(item);
      });
      const key = keys[table] ?? ["id"];
      const existing = tables[table].find((old) =>
        key.every((name) => old[name] === row[name]),
      );
      if (existing) {
        if (sql.includes("ON DUPLICATE")) {
          for (const change of sql.matchAll(/(\w+)=VALUES\((\w+)\)/g))
            existing[change[1]] = row[change[2]];
          if (sql.includes("GREATEST"))
            existing.last_seq = Math.max(existing.last_seq ?? 0, row.last_seq);
        } else if (!sql.startsWith("INSERT IGNORE"))
          throw Object.assign(new Error("duplicate test row"), {
            code: "ER_DUP_ENTRY",
          });
      } else tables[table].push(row);
      return { affectedRows: 1 };
    }
    if (sql.startsWith("UPDATE")) {
      const [, table, set, where] = sql.match(
        /^UPDATE (\w+) SET (.*?) WHERE (.*)$/,
      );
      const count = [...set.matchAll(/\?/g)].length;
      const found = filter(tables[table], where, values.slice(count));
      for (const row of found) {
        let i = 0;
        for (const part of split(set)) {
          const [field, expression] = part.split(/=(.*)/s);
          if (expression === "?") row[field] = values[i++];
          else if (expression.startsWith("COALESCE"))
            row[field] = values[i++] ?? row[field];
          else if (expression === field + "+1") row[field]++;
          else if (expression.startsWith("'"))
            row[field] = expression.slice(1, -1);
          else if (expression === "NULL") row[field] = null;
          else if (expression === "TRUE" || expression === "FALSE")
            row[field] = expression === "TRUE" ? 1 : 0;
          else if (/^-?\d+$/.test(expression)) row[field] = Number(expression);
          else if (expression.includes("UTC_TIMESTAMP")) row[field] = now();
          else throw new Error("Unsupported test update: " + part);
        }
      }
      return { affectedRows: found.length };
    }
    if (sql.startsWith("DELETE FROM")) {
      const [, table, where] = sql.match(/^DELETE FROM (\w+) WHERE (.*)$/);
      const found = filter(tables[table], where, values);
      tables[table] = tables[table].filter((row) => !found.includes(row));
      return { affectedRows: found.length };
    }
    if (sql.startsWith("SELECT")) {
      if (sql.includes("COUNT(DISTINCT kind)")) {
        return [
          {
            total: new Set(
              tables.user_verifications
                .filter(
                  (row) =>
                    row.user_id === values[0] &&
                    row.status === "success" &&
                    row.expires_at > now() &&
                    (values[1] || !["demo", "development"].includes(row.mode)),
                )
                .map((row) => row.kind),
            ).size,
          },
        ];
      }
      if (sql.startsWith("SELECT b.*"))
        return filter(tables.bookings, getWhere(sql), values).map(joinBooking);
      if (sql.startsWith("SELECT v.*"))
        return filter(tables.vehicles, getWhere(sql), values).map((row) => ({
          ...row,
          host_nickname: tables.users.find((user) => user.id === row.host_id)
            ?.nickname,
          rating: 0,
          review_count: 0,
        }));
      if (sql.includes("AS estimated"))
        return [{ estimated: 0, earned: 0, commission: 0 }];
      if (sql.includes("AS samples")) return [{ samples: 0, average: null }];
      if (sql.includes("AS average") && sql.includes("FROM reviews")) {
        const reviews = filter(tables.reviews, getWhere(sql), values);
        const sum = reviews.reduce((total, review) => total + review.rating, 0);
        return [
          {
            count: reviews.length,
            average: reviews.length ? sum / reviews.length : 0,
          },
        ];
      }
      if (sql.includes("AS partner"))
        return tables.bookings
          .filter(
            (row) => row.guest_id === values[0] || row.host_id === values[0],
          )
          .map((row) => ({
            ...joinBooking(row),
            partner: "테스트 상대",
            last_message: null,
            last_sent_at: null,
            unread: 0,
          }));
      if (sql.includes("SELECT b.id,v.name AS vehicle_name")) return [];
      if (sql.includes("FROM reviews r JOIN")) {
        const limit = Number(sql.match(/LIMIT (\d+)/)[1]);
        return tables.reviews
          .filter((review) => review.target_id === values[0])
          .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id.localeCompare(a.id))
          .slice(values[1], values[1] + limit)
          .map((review) => ({
            ...review,
            author: tables.users.find((user) => user.id === review.author_id)?.nickname,
            ...(sql.includes("AS vehicle_name") && {
              vehicle_name: joinBooking(tables.bookings.find((booking) => booking.id === review.booking_id)).vehicle_name,
            }),
          }));
      }
      if (sql.startsWith("SELECT p.id FROM vehicle_photos"))
        return tables.vehicle_photos.filter(
          (row) => row.upload_id === values[0],
        );
      if (sql.startsWith("SELECT i.id FROM inspection_photos"))
        return tables.inspection_photos
          .filter((row) => row.upload_id === values[0])
          .map((row) => ({ id: row.inspection_id }));
      const match = sql.match(/ FROM (\w+)/);
      if (!match || !tables[match[1]])
        throw new Error("Unsupported test select: " + sql);
      const table = match[1];
      const found = filter(tables[table], getWhere(sql), values);
      if (sql.includes("COUNT(*)")) return [{ total: found.length }];
      if (table === "users" && sql.startsWith("SELECT id,login_id"))
        return found.map(({ password_hash, ...row }) => row);
      if (sql.startsWith("SELECT p.upload_id AS id"))
        return found.map((row) => ({ ...row, id: row.upload_id }));
      return found.map((row) => ({ ...row }));
    }
    throw new Error("Unsupported test SQL: " + sql);
  }
  async function query(source, values) {
    try {
      return await runQuery(source, values);
    } catch (error) {
      console.error("TEST_STORE_QUERY", error.message);
      throw error;
    }
  }
  return {
    get tables() {
      return tables;
    },
    query,
    async getConnection() {
      let snapshot;
      return {
        query,
        async beginTransaction() {
          snapshot = structuredClone(tables);
        },
        async commit() {
          snapshot = null;
        },
        async rollback() {
          if (snapshot) tables = snapshot;
        },
        release() {},
      };
    },
    add(table, row) {
      const record = { ...defaults(table), ...row };
      tables[table].push(record);
      return record;
    },
  };
}
