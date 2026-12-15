CREATE TABLE accounts (
 owner TEXT PRIMARY KEY NOT NULL,
 credential TEXT NOT NULL UNIQUE,
 public_key BLOB NOT NULL,
 counter INTEGER NOT NULL,
 session_hash TEXT UNIQUE,
 scope TEXT UNIQUE,
 expires INTEGER NOT NULL
);
CREATE TABLE challenges (
 token_hash TEXT PRIMARY KEY NOT NULL,
 purpose TEXT NOT NULL,
 challenge TEXT NOT NULL,
 owner TEXT NOT NULL,
 expires INTEGER NOT NULL
);
CREATE INDEX challenge_expiry ON challenges(expires);
CREATE TABLE terms (
 id TEXT PRIMARY KEY NOT NULL,
 version INTEGER NOT NULL,
 requestId TEXT,
 data TEXT NOT NULL
);
