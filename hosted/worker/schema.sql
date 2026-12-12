CREATE TABLE IF NOT EXISTS days (
 day TEXT PRIMARY KEY,
 salt TEXT NOT NULL DEFAULT (hex(randomblob(32)))
);
CREATE TABLE IF NOT EXISTS claims (
 id INTEGER PRIMARY KEY,
 day TEXT NOT NULL,
 network TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS claims_by_network ON claims(day, network);
