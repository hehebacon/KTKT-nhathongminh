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
