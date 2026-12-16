CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, discord_id TEXT NOT NULL UNIQUE, username TEXT NOT NULL,
 global_name TEXT, avatar TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_connections (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 encrypted_access_token TEXT NOT NULL, encrypted_refresh_token TEXT,
 expires_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS administrators (
 id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
 password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'master',
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
 id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
 administrator_id TEXT REFERENCES administrators(id) ON DELETE CASCADE,
 csrf_token TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
 CHECK ((user_id IS NOT NULL AND administrator_id IS NULL) OR
        (user_id IS NULL AND administrator_id IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS user_preferences (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 selected_theme TEXT NOT NULL DEFAULT 'dark',
 presence_preference TEXT NOT NULL DEFAULT 'online'
 CHECK (presence_preference IN ('online','idle','dnd','invisible')),
 notification_preferences TEXT NOT NULL DEFAULT '{"productUpdates":false}',
 updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS scheduler_settings (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL DEFAULT 0, start_time TEXT NOT NULL DEFAULT '22:00',
 end_time TEXT NOT NULL DEFAULT '07:00', timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
 initial_duration INTEGER NOT NULL DEFAULT 30, increment_duration INTEGER NOT NULL DEFAULT 5,
 maximum_duration INTEGER NOT NULL DEFAULT 60, reset_duration INTEGER NOT NULL DEFAULT 30,
 current_cycle_position INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS application_logs (
 id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 event_type TEXT NOT NULL, description TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_audit_logs (
 id TEXT PRIMARY KEY, administrator_id TEXT REFERENCES administrators(id) ON DELETE SET NULL,
 action TEXT NOT NULL, description TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_states (
 state_hash TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS app_settings (
 key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_logs_created ON application_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_user ON application_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit ON admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_oauth_expiry ON oauth_states(expires_at);
