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
