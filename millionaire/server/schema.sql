-- قاعدة بيانات المليونير – تحدي المعرفة (SQLite)
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT DEFAULT '', secret_hash TEXT NOT NULL,
  blocked INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS difficulties (level INTEGER PRIMARY KEY CHECK (level BETWEEN 1 AND 5), name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, icon TEXT DEFAULT '', sort INTEGER DEFAULT 999);
CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY, category_id TEXT NOT NULL REFERENCES categories(id), level INTEGER NOT NULL REFERENCES difficulties(level),
  text TEXT NOT NULL, explanation TEXT DEFAULT '', source TEXT DEFAULT '', status TEXT DEFAULT 'review', tags TEXT DEFAULT '[]',
  image TEXT DEFAULT '', kind TEXT DEFAULT '', fact TEXT DEFAULT '', fingerprint TEXT NOT NULL UNIQUE, origin TEXT NOT NULL DEFAULT 'bank'
);
CREATE INDEX IF NOT EXISTS q_cat ON questions(category_id, level);
CREATE TABLE IF NOT EXISTS answers (
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE, position INTEGER NOT NULL, text TEXT NOT NULL, correct INTEGER NOT NULL,
  PRIMARY KEY (question_id, position)
) WITHOUT ROWID;
CREATE UNIQUE INDEX IF NOT EXISTS one_correct ON answers(question_id) WHERE correct = 1;
CREATE TABLE IF NOT EXISTS rounds (id TEXT PRIMARY KEY, mode TEXT NOT NULL, day TEXT NOT NULL, month TEXT NOT NULL, ended_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS results (
  id TEXT PRIMARY KEY, round_id TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  prize INTEGER NOT NULL, points INTEGER NOT NULL, correct INTEGER NOT NULL, status TEXT NOT NULL, secs INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS r_user ON results(user_id);
CREATE TABLE IF NOT EXISTS result_answers (
  result_id TEXT NOT NULL REFERENCES results(id) ON DELETE CASCADE, n INTEGER NOT NULL, question_id TEXT NOT NULL, answer TEXT, correct INTEGER NOT NULL,
  PRIMARY KEY (result_id, n)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ra_q ON result_answers(question_id);
CREATE TABLE IF NOT EXISTS lifeline_uses (result_id TEXT NOT NULL REFERENCES results(id) ON DELETE CASCADE, kind TEXT NOT NULL, question_id TEXT NOT NULL, PRIMARY KEY (result_id, kind)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tournaments (month TEXT PRIMARY KEY, champion_id TEXT, standings TEXT NOT NULL, closed_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS admin_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
