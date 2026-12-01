import { randomBytes, randomUUID } from 'node:crypto';
import { config } from '../dist/api/apps/api/src/config.js';
import { pool, transaction, one, dateSql } from '../dist/api/apps/api/src/database/db.js';
import { hashPassword } from '../dist/api/apps/api/src/lib/crypto.js';

// 기존 계정을 건드리지 않고 시연 전용 계정과 차량 3대를 한 번에 만들어.
try {
  if (!config.DEMO_MODE) throw new Error('DEMO_MODE=true 환경에서만 실행해 줘.');
  const loginId = process.argv[2] || 'cartest1130';
  if (!/^[a-zA-Z0-9_]{4,30}$/.test(loginId)) throw new Error('아이디 형식을 확인해 줘.');
  const password = 'Gc!' + randomBytes(15).toString('base64url');
  const passwordHash = await hashPassword(password);
  const hostId = randomUUID();
  await transaction(async db => {
    if (await one(db, 'SELECT id FROM users WHERE login_id=?', [loginId]))
      throw new Error('이미 있는 아이디야. 다른 아이디를 인자로 넣어 줘.');
    await db.query('INSERT INTO users(id,login_id,nickname,phone,password_hash,active_role,neighborhood) VALUES (?,?,?,?,?,?,?)',
      [hostId, loginId, '차량 시연 계정', '010' + String(Date.now()).slice(-8), passwordHash, 'host', '서울시 관악구 신림동']);
    await db.query('INSERT INTO user_roles(user_id,role) VALUES (?,?)', [hostId, 'host']);
    for (const [index, name, fuel, bodyType, price] of [
      [0, '기아 EV6 시연 차량', '전기차', 'SUV', 68000],
      [1, '현대 아반떼 시연 차량', '가솔린', '세단', 45000],
      [2, '테슬라 모델 3 시연 차량', '전기차', '세단', 82000],
    ]) {
      const id = randomUUID();
      await db.query(`INSERT INTO vehicles
        (id,host_id,name,year,registration_plate,area,fuel,body_type,daily_price,efficiency,efficiency_unit,status,grade,verification_status,pickup_address,pickup_instructions,description,options_json,details_saved_at,latitude,longitude,analysis_json)
        VALUES (?,?,?,2023,?,?,?,?,?,?,?,'published','B','demo',?,?,?, ?,UTC_TIMESTAMP(3),?,?,?)`,
        [id, hostId, name, '시연' + id.slice(0, 8), '서울시 관악구', fuel, bodyType, price, fuel === '전기차' ? 5 : 15, fuel === '전기차' ? 'km/kWh' : 'km/L',
          '서울시 관악구 신림동', '시연용 인수 장소야.', '실제 대여용이 아닌 시연 차량이야.', JSON.stringify(['블루투스', '후방카메라']),
          37.484 + index * .004, 126.929 + index * .004, JSON.stringify({mode: 'demo', grade: 'B', message: '실제 사진을 분석하지 않은 시연 결과야.', analyzedAt: new Date().toISOString()})]);
      await db.query('INSERT INTO vehicle_availability(id,vehicle_id,starts_at,ends_at) VALUES (?,?,?,?)',
        [randomUUID(), id, dateSql(new Date()), dateSql(new Date(Date.now() + 365 * 86400000))]);
    }
  });
  console.log(JSON.stringify({loginId, password, vehicles: 3}, null, 2));
} finally {
  await pool.end();
}
