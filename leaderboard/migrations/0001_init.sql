-- Ultimate Falling Sevens global leaderboard (Cloudflare D1)
CREATE TABLE IF NOT EXISTS scores (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id     TEXT    NOT NULL UNIQUE,              -- nonce from the signed run token: one score per game
  mode       TEXT    NOT NULL CHECK (mode IN ('easy','normal','hard')),
  initials   TEXT    NOT NULL,
  score      INTEGER NOT NULL CHECK (score > 0),
  rounds     INTEGER NOT NULL CHECK (rounds > 0),
  edition    TEXT    NOT NULL DEFAULT 'unknown',   -- 'msstore' | 'android' | 'steam' | 'web' (client-reported)
  client_ver TEXT,
  ip_hash    TEXT    NOT NULL,                     -- keyed HMAC of the IP; raw IPs are never stored
  hidden     INTEGER NOT NULL DEFAULT 0,           -- set to 1 to remove an entry from the board
  created_at INTEGER NOT NULL                      -- ms since epoch
);
CREATE INDEX IF NOT EXISTS idx_scores_board ON scores (mode, hidden, score DESC, created_at);
CREATE INDEX IF NOT EXISTS idx_scores_ip    ON scores (ip_hash, created_at);

-- run tokens issued, for per-IP rate limiting (pruned daily by the cron trigger)
CREATE TABLE IF NOT EXISTS runs_issued (
  ip_hash    TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_runs_ip ON runs_issued (ip_hash, created_at);
