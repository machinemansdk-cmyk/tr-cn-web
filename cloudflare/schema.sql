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

-- Additive receipt schema; receipt insertion must be atomic with the corresponding task update.
CREATE TABLE IF NOT EXISTS execution_receipts (
 execution_id TEXT PRIMARY KEY NOT NULL CHECK(length(execution_id) BETWEEN 1 AND 128),
 task_id TEXT NOT NULL CHECK(length(task_id)>0),
 revision_before INTEGER NOT NULL CHECK(typeof(revision_before)='integer' AND revision_before>=0 AND revision_before<9007199254740991),
 revision_after INTEGER NOT NULL CHECK(typeof(revision_after)='integer' AND revision_after=revision_before+1),
 UNIQUE(task_id,revision_after)
);
