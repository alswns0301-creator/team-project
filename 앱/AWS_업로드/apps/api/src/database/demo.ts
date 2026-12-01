import { config } from "../config.js";
import { pool } from "./db.js";

// 회원이나 기존 예약은 바꾸지 않고, 예약에 필요한 예시 상품만 준비해.
export async function prepareDemoData() {
  if (!config.DEMO_MODE) return;

  for (const [id, name, price, deductible] of [
    ["full", "테스트 완전자차", 18000, 0],
    ["standard", "테스트 일반자차", 9000, 300000],
  ] as const) {
    await pool.query(
      `INSERT IGNORE INTO insurance_products
       (id,name,daily_price,deductible,description,mode)
       VALUES (?,?,?,?,?,'demo')`,
      [
        id,
        name,
        price,
        deductible,
        "테스트 상품이야. 실제 보험 가입이나 보장은 제공하지 않아.",
      ],
    );
  }
}
