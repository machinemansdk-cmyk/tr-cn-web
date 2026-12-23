-- Local isolated acceptance only; apply after schema.sql, never to remote D1.
INSERT OR IGNORE INTO tasks(id,revision,body) VALUES ('rc11-scheduled-fixture',0,'{"state":"ready_for_synthesis","prompt":"Synthetic offline acceptance fixture","records":[{"provider":"fixture-cn","region":"china","answer":"Synthetic answer A"},{"provider":"fixture-int","region":"international","answer":"Synthetic answer B"}]}');
UPDATE runtime_control SET stopped=0 WHERE id=1;
