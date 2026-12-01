-- Seed default host settings, working hours (Mon-Fri 09:00-18:00), and sample event types

INSERT OR IGNORE INTO host_settings (id, name, brand_name, bio, email, timezone)
VALUES (
  1,
  'Lunacal Host',
  'Lunacal',
  'オンラインミーティングやご相談の予約はこちらからどうぞ。ご都合の良い日時をお選びください。',
  'host@example.com',
  'Asia/Tokyo'
);

INSERT OR IGNORE INTO event_types (
  id, slug, title, description,
  duration_minutes, slot_interval_minutes,
  buffer_before_minutes, buffer_after_minutes,
  min_notice_minutes, max_days_ahead,
  location, color, is_active
) VALUES
  (
    'evt_15min',
    '15min',
    '15分 クイック相談',
    'ちょっとしたご質問や事前確認に最適な短時間ミーティングです。',
    15, 15, 0, 5, 60, 60,
    'オンライン（予約確定後にURLをご案内）',
    '#2563eb',
    1
  ),
  (
    'evt_30min',
    '30min',
    '30分 オンラインミーティング',
    '一般的な打ち合わせ・プロダクト紹介・個別相談向けの標準枠です。',
    30, 15, 5, 10, 120, 60,
    'オンライン（予約確定後にURLをご案内）',
    '#18181b',
    1
  ),
  (
    'evt_60min',
    '60min',
    '60分 ディープダイブ / 技術相談',
    '要件整理やアーキテクチャ相談など、じっくり議論したい方向けの枠です。',
    60, 30, 10, 10, 240, 60,
    'オンライン（予約確定後にURLをご案内）',
    '#059669',
    1
  );

INSERT OR IGNORE INTO availability_rules (id, day_of_week, start_time, end_time) VALUES
  ('avail_mon', 1, '09:00', '18:00'),
  ('avail_tue', 2, '09:00', '18:00'),
  ('avail_wed', 3, '09:00', '18:00'),
  ('avail_thu', 4, '09:00', '18:00'),
  ('avail_fri', 5, '09:00', '18:00');
