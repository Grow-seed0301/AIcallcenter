require('dotenv').config();
const pool = require('./pool');
const logger = require('../utils/logger');

const schema = `
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(100) NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('operator', 'admin', 'supervisor')),
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS calls (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  operator_id UUID REFERENCES users(id),
  customer_phone VARCHAR(20),
  started_at TIMESTAMPTZ DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'completed', 'transferred')),
  outcome VARCHAR(50),
  closing_probability INTEGER DEFAULT 0,
  sentiment VARCHAR(20) DEFAULT 'neutral',
  complaint_level VARCHAR(10) DEFAULT 'none' CHECK (complaint_level IN ('none', 'low', 'medium', 'high')),
  ng_word_count INTEGER DEFAULT 0,
  recording_url TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transcripts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  call_id UUID REFERENCES calls(id) ON DELETE CASCADE,
  speaker VARCHAR(20) NOT NULL CHECK (speaker IN ('operator', 'customer')),
  content TEXT NOT NULL,
  timestamp_ms INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ng_word_alerts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  call_id UUID REFERENCES calls(id) ON DELETE CASCADE,
  word VARCHAR(100) NOT NULL,
  category VARCHAR(50),
  severity VARCHAR(10) DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high')),
  detected_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaint_alerts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  call_id UUID REFERENCES calls(id) ON DELETE CASCADE,
  level VARCHAR(10) NOT NULL CHECK (level IN ('low', 'medium', 'high')),
  trigger_phrase TEXT,
  acknowledged_by UUID REFERENCES users(id),
  acknowledged_at TIMESTAMPTZ,
  detected_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ng_words (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  word VARCHAR(200) NOT NULL,
  category VARCHAR(50) NOT NULL,
  severity VARCHAR(10) DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high')),
  is_active BOOLEAN DEFAULT true,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_calls_operator_id ON calls(operator_id);
CREATE INDEX IF NOT EXISTS idx_calls_started_at ON calls(started_at);
CREATE INDEX IF NOT EXISTS idx_transcripts_call_id ON transcripts(call_id);
CREATE INDEX IF NOT EXISTS idx_ng_word_alerts_call_id ON ng_word_alerts(call_id);
CREATE INDEX IF NOT EXISTS idx_complaint_alerts_call_id ON complaint_alerts(call_id);

INSERT INTO ng_words (word, category, severity) VALUES
  ('絶対に儲かる', '虚偽表現', 'high'),
  ('必ず利益が出る', '虚偽表現', 'high'),
  ('今すぐ申し込まないと', '強引営業', 'high'),
  ('他の人にはこの値段では', '虚偽表現', 'medium'),
  ('クーリングオフできません', '法令違反', 'high'),
  ('返金は一切しません', '法令違反', 'high'),
  ('断れないはずです', '強引営業', 'high'),
  ('バカ', '不適切表現', 'high'),
  ('アホ', '不適切表現', 'high')
ON CONFLICT DO NOTHING;
`;

async function migrate() {
  try {
    await pool.query(schema);
    logger.info('Database migration completed successfully');
    process.exit(0);
  } catch (err) {
    logger.error('Migration failed:', err);
    process.exit(1);
  }
}

migrate();
