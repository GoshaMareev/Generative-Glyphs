CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
);
CREATE TABLE identities (
  provider TEXT NOT NULL CHECK(provider IN ('github','google')),
  subject TEXT NOT NULL,
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  login TEXT NOT NULL,
  avatar TEXT NOT NULL,
  PRIMARY KEY(provider, subject),
  UNIQUE(owner, provider)
);
CREATE TABLE sessions (
  digest TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX session_expiry ON sessions(expires);
CREATE INDEX account_sessions ON sessions(owner);
CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  updated INTEGER NOT NULL,
  preview TEXT NOT NULL,
  document TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX account_projects ON projects(owner, updated DESC);
