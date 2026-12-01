import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const migrations = path.join(root, "database/migrations");
const descriptions = {
  users: "회원 기본 정보야. 회원 한 명이 한 줄이야.",
  user_roles:
    "회원이 가진 역할이야. 한 사람이 이용자와 호스트 역할을 모두 가질 수 있어.",
  sessions: "로그인 유지 정보야. 로그인 토큰 원문 대신 해시를 저장해.",
  auth_challenges: "휴대폰 인증번호 확인을 위한 임시 기록이야.",
  consent_records: "약관 동의 내용과 버전을 남겨.",
  user_verifications: "본인, 동네, 면허 인증 결과와 만료 시간을 저장해.",
  uploads:
    "사진 파일의 주인과 저장 위치를 적어. 사진 내용 자체는 파일로 보관해.",
  vehicles: "차량의 주인, 사양, 요금, 위치를 저장해.",
  vehicle_photos:
    "차량과 사진을 연결해. 같은 차량에 같은 방향 사진은 한 장만 허용해.",
  vehicle_availability: "호스트가 차량을 빌려줄 수 있다고 정한 기간이야.",
  insurance_products:
    "예약에서 선택할 보험 상품 정보야. 개발 상품은 실제 보장을 제공하지 않아.",
  bookings: "누가 어떤 차량을 언제 빌리는지와 예약 당시 요금을 저장해.",
  payment_methods:
    "회원의 결제수단이야. 카드번호 전체 대신 업체 참조값과 끝 네 자리를 저장해.",
  payments: "예약 이용료, 추가 요금, 환불의 처리 기록이야.",
  chat_messages: "예약 당사자가 주고받은 채팅이야.",
  chat_reads: "예약별로 각 회원이 어디까지 읽었는지 저장해.",
  inspections: "차량 인수 또는 반납 때의 점검 기록이야.",
  inspection_photos: "점검 기록과 방향별 사진을 연결해.",
  comparison_acknowledgements:
    "인수와 반납 상태 비교를 양쪽이 확인했는지 저장해.",
  settlements: "반납 후 추가 거리 요금과 남은 결제 금액을 저장해.",
  reviews: "예약이 끝난 뒤 상대에게 남긴 후기야.",
  notification_settings: "회원이 종류별로 알림을 받을지 정한 값이야.",
  inquiries: "회원이 보낸 문의야.",
  inquiry_attachments: "문의와 첨부 사진을 연결해.",
  ai_inspection_comparisons: "예약별 AI 차량 상태 비교 결과야.",
  payment_setups: "결제수단 등록 절차에 쓰는 일회성 임시 기록이야.",
};

// 괄호나 따옴표 안에 있는 쉼표는 컬럼 구분자로 취급하지 않아.
function columnsOf(body) {
  const columns = [];
  let start = 0;
  let depth = 0;
  let quote = "";
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      if (ch === quote) {
        if (body[i + 1] === quote) i++;
        else quote = "";
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") quote = ch;
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      columns.push(body.slice(start, i).trim());
      start = i + 1;
    }
  }
  columns.push(body.slice(start).trim());
  return columns;
}

let output = `-- 데이터베이스 전체 구조를 읽기 쉽게 펼친 참고 파일이야.
-- 실제 설치와 변경 적용은 프로젝트 폴더에서 npm run db:migrate로 해.
-- 이 파일에는 적용 이력 기록 기능이 없어서 직접 실행하지 않는 게 좋아.
-- 원본은 database/migrations 안에 있고, 그 파일들의 실행 순서를 그대로 따랐어.
-- 설명서는 프롬프트_보관함/데이터베이스_설명서.txt에 있어.
\n`;

for (const file of readdirSync(migrations)
  .filter((file) => file.endsWith(".sql"))
  .sort()) {
  output += `-- 변경 파일: ${file}\n\n`;
  const source = readFileSync(path.join(migrations, file), "utf8");
  if (file.startsWith("003_")) {
    output += source.trim() + "\n\n";
    continue;
  }
  for (const statement of source.split(";")) {
    const sql = statement.trim();
    if (!sql) continue;
    const table = sql.match(
      /^CREATE TABLE IF NOT EXISTS (\w+)\s*\(([\s\S]*)\)$/,
    );
    if (table) {
      const name = table[1];
      output += `-- ${name}: ${descriptions[name]}\n`;
      output += `CREATE TABLE IF NOT EXISTS ${name} (\n`;
      const columns = columnsOf(table[2]);
      for (let i = 0; i < columns.length; i++) {
        const column = columns[i];
        if (name === "bookings" && column.startsWith("daily_price ")) {
          output +=
            "    -- 예약 당시 가격이야. 차량의 현재 요금이 바뀌어도 이 값은 유지해.\n";
        }
        if (name === "vehicles" && column.startsWith("version ")) {
          output +=
            "    -- 다른 사람이 먼저 수정했는지 확인하는 번호야. 저장할 때 1씩 올려.\n";
        }
        output += "    " + column + (i < columns.length - 1 ? "," : "") + "\n";
      }
      output += ");\n\n";
    } else {
      output += sql.replace(/ ADD COLUMN /g, "\n    ADD COLUMN ") + ";\n\n";
    }
  }
}
writeFileSync(path.join(root, "database/schema.sql"), output, "utf8");
console.log("database/schema.sql 생성 완료");
