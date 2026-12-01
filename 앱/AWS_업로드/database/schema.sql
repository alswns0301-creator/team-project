-- 데이터베이스 전체 구조를 읽기 쉽게 펼친 참고 파일이야.
-- 실제 설치와 변경 적용은 프로젝트 폴더에서 npm run db:migrate로 해.
-- 이 파일에는 적용 이력 기록 기능이 없어서 직접 실행하지 않는 게 좋아.
-- 원본은 database/migrations 안에 있고, 그 파일들의 실행 순서를 그대로 따랐어.
-- 설명서는 프롬프트_보관함/데이터베이스_설명서.txt에 있어.

-- 변경 파일: 001_initial.sql

-- users: 회원 기본 정보야. 회원 한 명이 한 줄이야.
CREATE TABLE IF NOT EXISTS users (
    id CHAR(36) PRIMARY KEY,
    login_id VARCHAR(20) NOT NULL UNIQUE,
    nickname VARCHAR(40) NOT NULL,
    phone VARCHAR(30) NOT NULL UNIQUE,
    email VARCHAR(255) NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    active_role VARCHAR(10) NOT NULL DEFAULT 'guest',
    manner_temperature DECIMAL(4,1) NOT NULL DEFAULT 36.5,
    neighborhood VARCHAR(100),
    avatar_id CHAR(36),
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CHECK (manner_temperature BETWEEN 0 AND 99.9),
    CHECK (active_role IN ('guest','host'))
);

-- user_roles: 회원이 가진 역할이야. 한 사람이 이용자와 호스트 역할을 모두 가질 수 있어.
CREATE TABLE IF NOT EXISTS user_roles (
    user_id CHAR(36) NOT NULL,
    role VARCHAR(10) NOT NULL,
    PRIMARY KEY(user_id,role),
    FOREIGN KEY(user_id) REFERENCES users(id),
    CHECK(role IN ('guest','host'))
);

-- sessions: 로그인 유지 정보야. 로그인 토큰 원문 대신 해시를 저장해.
CREATE TABLE IF NOT EXISTS sessions (
    token_hash CHAR(64) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id),
    INDEX(expires_at)
);

-- auth_challenges: 휴대폰 인증번호 확인을 위한 임시 기록이야.
CREATE TABLE IF NOT EXISTS auth_challenges (
    id CHAR(36) PRIMARY KEY,
    phone VARCHAR(30) NOT NULL,
    code_hash CHAR(64) NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    consumed BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at DATETIME(3) NOT NULL
);

-- consent_records: 약관 동의 내용과 버전을 남겨.
CREATE TABLE IF NOT EXISTS consent_records (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36),
    version VARCHAR(30) NOT NULL,
    choices_json JSON NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY(user_id) REFERENCES users(id)
);

-- user_verifications: 본인, 동네, 면허 인증 결과와 만료 시간을 저장해.
CREATE TABLE IF NOT EXISTS user_verifications (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    kind VARCHAR(20) NOT NULL,
    status VARCHAR(20) NOT NULL,
    mode VARCHAR(20) NOT NULL,
    metadata_json JSON NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE(user_id,kind),
    FOREIGN KEY(user_id) REFERENCES users(id)
);

-- uploads: 사진 파일의 주인과 저장 위치를 적어. 사진 내용 자체는 파일로 보관해.
CREATE TABLE IF NOT EXISTS uploads (
    id CHAR(36) PRIMARY KEY,
    owner_id CHAR(36) NOT NULL,
    purpose VARCHAR(30) NOT NULL,
    storage_key VARCHAR(100) NOT NULL,
    mime VARCHAR(50) NOT NULL,
    size INT NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY(owner_id) REFERENCES users(id)
);

-- vehicles: 차량의 주인, 사양, 요금, 위치를 저장해.
CREATE TABLE IF NOT EXISTS vehicles (
    id CHAR(36) PRIMARY KEY,
    host_id CHAR(36) NOT NULL,
    name VARCHAR(100) NOT NULL,
    year SMALLINT NOT NULL,
    registration_plate VARCHAR(20) NOT NULL UNIQUE,
    area VARCHAR(100) NOT NULL,
    size VARCHAR(20) NOT NULL DEFAULT '중형',
    body_type VARCHAR(20) NOT NULL DEFAULT 'SUV',
    fuel VARCHAR(20) NOT NULL DEFAULT '전기차',
    seats SMALLINT NOT NULL DEFAULT 5,
    transmission VARCHAR(10) NOT NULL DEFAULT '자동',
    efficiency DECIMAL(8,2) NOT NULL DEFAULT 5,
    efficiency_unit VARCHAR(10) NOT NULL DEFAULT 'km/kWh',
    daily_price INT NOT NULL DEFAULT 68000,
    status VARCHAR(20) NOT NULL DEFAULT 'draft',
    grade CHAR(1),
    verification_status VARCHAR(20) NOT NULL DEFAULT 'pending',
    pickup_address VARCHAR(300) NOT NULL DEFAULT '',
    pickup_instructions TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    latitude DECIMAL(10,7) NOT NULL DEFAULT 37.484,
    longitude DECIMAL(10,7) NOT NULL DEFAULT 126.929,
    options_json JSON NOT NULL DEFAULT '[]',
    details_saved_at DATETIME(3),
    analysis_json JSON,
    recommendation_json JSON,
    -- 다른 사람이 먼저 수정했는지 확인하는 번호야. 저장할 때 1씩 올려.
    version INT NOT NULL DEFAULT 1,
    deleted_at DATETIME(3),
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY(host_id) REFERENCES users(id),
    CHECK(daily_price>0),
    CHECK(seats BETWEEN 2 AND 12),
    INDEX(host_id),
    INDEX(status,area)
);

-- vehicle_photos: 차량과 사진을 연결해. 같은 차량에 같은 방향 사진은 한 장만 허용해.
CREATE TABLE IF NOT EXISTS vehicle_photos (
    id CHAR(36) PRIMARY KEY,
    vehicle_id CHAR(36) NOT NULL,
    upload_id CHAR(36) NOT NULL,
    angle VARCHAR(20) NOT NULL,
    sort_order INT NOT NULL,
    UNIQUE(vehicle_id,angle),
    FOREIGN KEY(vehicle_id) REFERENCES vehicles(id),
    FOREIGN KEY(upload_id) REFERENCES uploads(id)
);

-- vehicle_availability: 호스트가 차량을 빌려줄 수 있다고 정한 기간이야.
CREATE TABLE IF NOT EXISTS vehicle_availability (
    id CHAR(36) PRIMARY KEY,
    vehicle_id CHAR(36) NOT NULL,
    starts_at DATETIME(3) NOT NULL,
    ends_at DATETIME(3) NOT NULL,
    FOREIGN KEY(vehicle_id) REFERENCES vehicles(id),
    CHECK(ends_at>starts_at),
    INDEX(vehicle_id,starts_at,ends_at)
);

-- insurance_products: 예약에서 선택할 보험 상품 정보야. 개발 상품은 실제 보장을 제공하지 않아.
CREATE TABLE IF NOT EXISTS insurance_products (
    id VARCHAR(20) PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    daily_price INT NOT NULL,
    deductible INT NOT NULL,
    description TEXT NOT NULL,
    mode VARCHAR(20) NOT NULL DEFAULT 'development',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    CHECK(daily_price>=0)
);

-- bookings: 누가 어떤 차량을 언제 빌리는지와 예약 당시 요금을 저장해.
CREATE TABLE IF NOT EXISTS bookings (
    id CHAR(36) PRIMARY KEY,
    vehicle_id CHAR(36) NOT NULL,
    guest_id CHAR(36) NOT NULL,
    host_id CHAR(36) NOT NULL,
    starts_at DATETIME(3) NOT NULL,
    ends_at DATETIME(3) NOT NULL,
    status VARCHAR(30) NOT NULL,
    -- 예약 당시 가격이야. 차량의 현재 요금이 바뀌어도 이 값은 유지해.
    daily_price INT NOT NULL,
    days INT NOT NULL,
    rental INT NOT NULL,
    insurance INT NOT NULL,
    guest_fee INT NOT NULL,
    host_commission INT NOT NULL,
    total INT NOT NULL,
    host_net INT NOT NULL,
    insurance_id VARCHAR(20) NOT NULL,
    included_km INT NOT NULL,
    extra_km_price INT NOT NULL,
    payment_method_id CHAR(36) NOT NULL,
    expires_at DATETIME(3),
    idempotency_key VARCHAR(100) NOT NULL,
    request_hash CHAR(64) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE(guest_id,idempotency_key),
    FOREIGN KEY(vehicle_id) REFERENCES vehicles(id),
    FOREIGN KEY(guest_id) REFERENCES users(id),
    FOREIGN KEY(host_id) REFERENCES users(id),
    FOREIGN KEY(insurance_id) REFERENCES insurance_products(id),
    INDEX(vehicle_id,starts_at,ends_at,status),
    INDEX(guest_id),
    INDEX(host_id),
    CHECK(ends_at>starts_at),
    CHECK(guest_id<>host_id),
    CHECK(total>0)
);

-- payment_methods: 회원의 결제수단이야. 카드번호 전체 대신 업체 참조값과 끝 네 자리를 저장해.
CREATE TABLE IF NOT EXISTS payment_methods (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    provider VARCHAR(30) NOT NULL,
    vault_ref VARCHAR(100) NOT NULL UNIQUE,
    brand VARCHAR(30) NOT NULL,
    last_four CHAR(4) NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY(user_id) REFERENCES users(id)
);

-- payments: 예약 이용료, 추가 요금, 환불의 처리 기록이야.
CREATE TABLE IF NOT EXISTS payments (
    id CHAR(36) PRIMARY KEY,
    booking_id CHAR(36) NOT NULL,
    kind VARCHAR(20) NOT NULL,
    status VARCHAR(30) NOT NULL,
    amount INT NOT NULL,
    provider_ref VARCHAR(100) UNIQUE,
    idempotency_key VARCHAR(150) NOT NULL UNIQUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY(booking_id) REFERENCES bookings(id),
    CHECK(amount>0)
);

-- chat_messages: 예약 당사자가 주고받은 채팅이야.
CREATE TABLE IF NOT EXISTS chat_messages (
    id CHAR(36) PRIMARY KEY,
    booking_id CHAR(36) NOT NULL,
    sender_id CHAR(36) NOT NULL,
    client_message_id CHAR(36) NOT NULL,
    content TEXT NOT NULL,
    sent_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE(sender_id,client_message_id),
    FOREIGN KEY(booking_id) REFERENCES bookings(id),
    FOREIGN KEY(sender_id) REFERENCES users(id),
    INDEX(booking_id,sent_at,id)
);

-- chat_reads: 예약별로 각 회원이 어디까지 읽었는지 저장해.
CREATE TABLE IF NOT EXISTS chat_reads (
    booking_id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    last_read_at DATETIME(3) NOT NULL,
    PRIMARY KEY(booking_id,user_id),
    FOREIGN KEY(booking_id) REFERENCES bookings(id),
    FOREIGN KEY(user_id) REFERENCES users(id)
);

-- inspections: 차량 인수 또는 반납 때의 점검 기록이야.
CREATE TABLE IF NOT EXISTS inspections (
    id CHAR(36) PRIMARY KEY,
    booking_id CHAR(36) NOT NULL,
    inspector_id CHAR(36) NOT NULL,
    phase VARCHAR(10) NOT NULL,
    odometer_km INT NOT NULL,
    status VARCHAR(20) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE(booking_id,phase),
    FOREIGN KEY(booking_id) REFERENCES bookings(id),
    FOREIGN KEY(inspector_id) REFERENCES users(id),
    CHECK(odometer_km>=0)
);

-- inspection_photos: 점검 기록과 방향별 사진을 연결해.
CREATE TABLE IF NOT EXISTS inspection_photos (
    inspection_id CHAR(36) NOT NULL,
    upload_id CHAR(36) NOT NULL,
    angle VARCHAR(20) NOT NULL,
    PRIMARY KEY(inspection_id,angle),
    FOREIGN KEY(inspection_id) REFERENCES inspections(id),
    FOREIGN KEY(upload_id) REFERENCES uploads(id)
);

-- comparison_acknowledgements: 인수와 반납 상태 비교를 양쪽이 확인했는지 저장해.
CREATE TABLE IF NOT EXISTS comparison_acknowledgements (
    booking_id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    decision VARCHAR(20) NOT NULL,
    note VARCHAR(500) NOT NULL,
    PRIMARY KEY(booking_id,user_id),
    FOREIGN KEY(booking_id) REFERENCES bookings(id),
    FOREIGN KEY(user_id) REFERENCES users(id)
);

-- settlements: 반납 후 추가 거리 요금과 남은 결제 금액을 저장해.
CREATE TABLE IF NOT EXISTS settlements (
    booking_id CHAR(36) PRIMARY KEY,
    distance_km INT NOT NULL,
    extra_distance INT NOT NULL,
    toll INT NOT NULL DEFAULT 0,
    total INT NOT NULL,
    balance INT NOT NULL,
    status VARCHAR(30) NOT NULL,
    FOREIGN KEY(booking_id) REFERENCES bookings(id),
    CHECK(distance_km>=0),
    CHECK(extra_distance>=0),
    CHECK(toll>=0),
    CHECK(balance>=0)
);

-- reviews: 예약이 끝난 뒤 상대에게 남긴 후기야.
CREATE TABLE IF NOT EXISTS reviews (
    id CHAR(36) PRIMARY KEY,
    booking_id CHAR(36) NOT NULL,
    author_id CHAR(36) NOT NULL,
    target_id CHAR(36) NOT NULL,
    rating INT NOT NULL,
    manner_rating INT NOT NULL,
    tags_json JSON NOT NULL,
    content TEXT NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE(booking_id,author_id),
    FOREIGN KEY(booking_id) REFERENCES bookings(id),
    FOREIGN KEY(author_id) REFERENCES users(id),
    FOREIGN KEY(target_id) REFERENCES users(id),
    CHECK(rating BETWEEN 1 AND 5),
    CHECK(manner_rating BETWEEN 1 AND 5),
    CHECK(author_id<>target_id)
);

-- notification_settings: 회원이 종류별로 알림을 받을지 정한 값이야.
CREATE TABLE IF NOT EXISTS notification_settings (
    user_id CHAR(36) NOT NULL,
    category VARCHAR(20) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY(user_id,category),
    FOREIGN KEY(user_id) REFERENCES users(id)
);

-- inquiries: 회원이 보낸 문의야.
CREATE TABLE IF NOT EXISTS inquiries (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    category VARCHAR(20) NOT NULL,
    title VARCHAR(100) NOT NULL,
    content TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'received',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY(user_id) REFERENCES users(id)
);

-- inquiry_attachments: 문의와 첨부 사진을 연결해.
CREATE TABLE IF NOT EXISTS inquiry_attachments (
    inquiry_id CHAR(36) NOT NULL,
    upload_id CHAR(36) NOT NULL,
    PRIMARY KEY(inquiry_id,upload_id),
    FOREIGN KEY(inquiry_id) REFERENCES inquiries(id),
    FOREIGN KEY(upload_id) REFERENCES uploads(id)
);

-- 변경 파일: 002_ai_inspection_comparisons.sql

-- ai_inspection_comparisons: 예약별 AI 차량 상태 비교 결과야.
CREATE TABLE IF NOT EXISTS ai_inspection_comparisons (
    booking_id CHAR(36) PRIMARY KEY,
    result_json JSON NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY (booking_id) REFERENCES bookings(id)
);

-- 변경 파일: 002_chat_and_setup.sql

ALTER TABLE chat_messages
    ADD COLUMN IF NOT EXISTS seq BIGINT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE;

ALTER TABLE chat_reads
    ADD COLUMN IF NOT EXISTS last_seq BIGINT UNSIGNED NOT NULL DEFAULT 0;

-- payment_setups: 결제수단 등록 절차에 쓰는 일회성 임시 기록이야.
CREATE TABLE IF NOT EXISTS payment_setups (
    id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    consumed BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at DATETIME(3) NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id)
);

-- 변경 파일: 003_booking_payment_rules.sql

-- 예약에 적힌 결제수단이 실제로 존재해야 해.
-- 결제수단을 지울 때도 예약 기록이 참조하는 행은 남겨 둬.
ALTER TABLE bookings
    ADD CONSTRAINT fk_bookings_payment_method
    FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id);

-- 예약 상태는 화면과 서버에서 사용하는 열 가지 중 하나로 제한해.
-- BINARY는 대소문자까지 구분하도록 해 줘.
ALTER TABLE bookings
    ADD CONSTRAINT ck_bookings_status
    CHECK (BINARY status IN (
        'REQUESTED',
        'APPROVED',
        'CONFIRMED',
        'IN_USE',
        'RETURNED',
        'SETTLEMENT_PENDING',
        'COMPLETED',
        'REJECTED',
        'CANCELLED',
        'EXPIRED'
    ));

-- 결제는 처리 중, 성공, 실패 중 하나야.
ALTER TABLE payments
    ADD CONSTRAINT ck_payments_status
    CHECK (BINARY status IN ('PENDING', 'SUCCEEDED', 'FAILED'));

-- 기본 이용료, 추가 요금, 환불 기록을 구분해.
ALTER TABLE payments
    ADD CONSTRAINT ck_payments_kind
    CHECK (BINARY kind IN ('booking', 'extra', 'refund'));
