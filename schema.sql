CREATE TABLE IF NOT EXISTS telemetry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  gas INTEGER,
  light INTEGER,
  motion INTEGER,
  humidity REAL,
  identity INTEGER,
  temperature REAL,
  raw_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_telemetry_created_at ON telemetry(created_at);

CREATE TABLE IF NOT EXISTS commands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device TEXT NOT NULL,
  state INTEGER NOT NULL CHECK (state IN (0, 1)),
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
);

CREATE INDEX IF NOT EXISTS idx_commands_status ON commands(status, id);