CREATE TABLE IF NOT EXISTS tasks (
 id TEXT PRIMARY KEY,
 revision INTEGER NOT NULL DEFAULT 0,
 body TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runtime_control (
 id INTEGER PRIMARY KEY CHECK(id=1),
 stopped INTEGER NOT NULL CHECK(stopped IN (0,1))
);
INSERT OR IGNORE INTO runtime_control(id,stopped) VALUES (1,1);
CREATE TABLE IF NOT EXISTS quota (
 provider TEXT NOT NULL,
 period TEXT NOT NULL,
 remaining INTEGER NOT NULL CHECK(remaining>=0),
 PRIMARY KEY(provider,period)
);
