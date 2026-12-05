CREATE TABLE santa_sessions (
  ticket_hash TEXT PRIMARY KEY NOT NULL,
  person_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX santa_sessions_expires_at ON santa_sessions (expires_at);
--> statement-breakpoint
CREATE TABLE santa_attempts (
  address_key TEXT PRIMARY KEY NOT NULL,
  time_window INTEGER NOT NULL,
  count INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX santa_attempts_time_window ON santa_attempts (time_window);
