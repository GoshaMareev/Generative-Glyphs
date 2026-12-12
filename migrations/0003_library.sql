ALTER TABLE projects ADD COLUMN folder TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN tags TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN trashed INTEGER NOT NULL DEFAULT 0;
CREATE TABLE versions (
 id INTEGER PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 created INTEGER NOT NULL, revision INTEGER NOT NULL, document TEXT NOT NULL,
 UNIQUE(project, revision)
);
CREATE TRIGGER checkpoint BEFORE UPDATE OF document ON projects
 WHEN NOT EXISTS(SELECT 1 FROM versions WHERE project=OLD.id AND created>unixepoch()*1000-300000)
 BEGIN
 INSERT OR IGNORE INTO versions(project,created,revision,document) VALUES(OLD.id,unixepoch()*1000,OLD.revision,OLD.document);
END;
CREATE TRIGGER trim_versions AFTER INSERT ON versions BEGIN
 DELETE FROM versions WHERE project=NEW.project AND revision NOT IN
 (SELECT revision FROM versions WHERE project=NEW.project ORDER BY revision DESC LIMIT 20);
END;
CREATE TABLE fonts(owner TEXT REFERENCES accounts(id) ON DELETE CASCADE, id TEXT, name TEXT NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY(owner,id));
CREATE TABLE service(id INTEGER PRIMARY KEY CHECK(id=1), registration INTEGER DEFAULT 1, maintenance INTEGER DEFAULT 0, announcement TEXT DEFAULT '');
INSERT INTO service(id) VALUES (1);
CREATE TABLE changes(id INTEGER PRIMARY KEY,actor TEXT,action TEXT,target TEXT,at INTEGER DEFAULT (unixepoch()*1000));
CREATE TABLE preferences(owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, data TEXT NOT NULL);
