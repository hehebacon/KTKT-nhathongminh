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

CREATE TABLE IF NOT EXISTS schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device TEXT NOT NULL CHECK (device IN ('fan', 'light')),
  state INTEGER NOT NULL CHECK (state IN (0, 1)),
  run_at TEXT NOT NULL,
  repeat TEXT NOT NULL DEFAULT 'none' CHECK (repeat IN ('none', 'daily')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
  created_at TEXT NOT NULL,
  last_triggered_at TEXT,
  last_command_id INTEGER
);

CREATE INDEX IF NOT EXISTS idx_schedules_due ON schedules(status, run_at);
