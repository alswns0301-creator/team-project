CREATE TABLE IF NOT EXISTS ai_inspection_comparisons (
  booking_id CHAR(36) PRIMARY KEY,
  result_json JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (booking_id) REFERENCES bookings(id)
);
