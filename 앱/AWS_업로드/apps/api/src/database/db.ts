import mariadb, { type PoolConnection } from "mariadb";
import { config } from "../config.js";

// Row는 DB에서 읽은 한 줄이야. users라면 회원 한 명의 정보가 들어 있어.
export type Row = Record<string, any>;
export interface Sql {
  query<T = Row[]>(sql: string, values?: any[]): Promise<T>;
}

// 매번 새로 연결하지 않고, 최대 8개의 DB 연결을 돌려 써.
export const pool = mariadb.createPool({
  host: config.DB_HOST,
  port: config.DB_PORT,
  database: config.DB_NAME,
  user: config.DB_USER,
  password: config.DB_PASSWORD,
  connectionLimit: 8,
  timezone: "Z",
  dateStrings: true,
  bigIntAsNumber: true,
  decimalAsNumber: true,
  insertIdAsNumber: true,
  charset: "utf8mb4",
  initSql: "SET time_zone = '+00:00'",
  acquireTimeout: 10000,
});

// DB의 이름(host_id)을 화면 코드에서 쓰는 이름(hostId)으로 바꿔.
export function camel(row: Row): Row {
  const result: Row = {};

  for (const key of Object.keys(row)) {
    const name = key.replace(/_([a-z])/g, (_, letter: string) => {
      return letter.toUpperCase();
    });
    result[name] = row[key];
  }

  return result;
}

// 여러 줄을 읽을 때 써. 입력값은 SQL에 붙이지 않고 values로 따로 전달해.
export async function rows(
  db: Sql,
  sql: string,
  values: any[] = [],
): Promise<Row[]> {
  const records = await db.query<Row[]>(sql, values);
  const result: Row[] = [];

  for (const record of records) {
    result.push(camel(record));
  }

  return result;
}

// 한 줄만 필요할 때 써. 결과가 없으면 undefined가 나와.
export async function one(
  db: Sql,
  sql: string,
  values: any[] = [],
): Promise<Row | undefined> {
  const records = await rows(db, sql, values);
  return records[0];
}

// 여러 저장 작업을 한 묶음으로 처리해. 하나라도 실패하면 전부 되돌려.
export async function transaction<T>(
  work: (db: PoolConnection) => Promise<T>,
): Promise<T> {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const value = await work(db);
    await db.commit();
    return value;
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}

// JSON 문자가 들어오면 배열이나 객체로 바꾸고, 값이 없으면 기본값을 써.
export function json<T>(value: string | T | null, fallback: T): T {
  if (value == null) {
    return fallback;
  }

  if (typeof value === "string") {
    return JSON.parse(value);
  }

  return value;
}

// 화면의 시간을 UTC로 바꾸고 DB 형식인 '2026-12-01 01:00:00.000'으로 맞춰.
export function dateSql(value: string | Date): string {
  const utcDate = new Date(value).toISOString();
  return utcDate.slice(0, 23).replace("T", " ");
}

// DB의 UTC 시간을 화면에 보낼 형식으로 바꿔. 끝의 Z는 UTC라는 뜻이야.
export function dateIso(value: string): string {
  if (value.includes("T")) {
    return value;
  }

  return value.replace(" ", "T") + "Z";
}
