ALTER TABLE accounts ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin'));
ALTER TABLE accounts ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','blocked'));
ALTER TABLE accounts ADD COLUMN created_at INTEGER;
ALTER TABLE accounts ADD COLUMN last_seen INTEGER;

-- Version 1.1 did not record signup dates. Leave those dates unknown.
UPDATE accounts SET last_seen=(SELECT MAX(expires)-2592000000 FROM sessions WHERE owner=accounts.id);
CREATE INDEX account_activity ON accounts(last_seen);
CREATE TABLE active_days (
  day TEXT NOT NULL,
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  PRIMARY KEY(day,owner)
);
CREATE INDEX activity_owner ON active_days(owner);

-- Aggregate counters only. No session, project or user IDs in export/error data.
CREATE TABLE daily_metrics (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  total INTEGER NOT NULL DEFAULT 1,
  latest INTEGER NOT NULL,
  PRIMARY KEY(day,kind,detail)
);
INSERT INTO daily_metrics(day,kind,total,latest) VALUES(date('now'),'start',0,unixepoch()*1000);
CREATE TRIGGER account_registered AFTER INSERT ON accounts BEGIN
  UPDATE accounts SET created_at=unixepoch()*1000 WHERE id=NEW.id;
  INSERT INTO daily_metrics(day,kind,latest) VALUES(date('now'),'registrations',unixepoch()*1000)
    ON CONFLICT(day,kind,detail) DO UPDATE SET total=total+1,latest=excluded.latest;
END;
CREATE TRIGGER project_created AFTER INSERT ON projects BEGIN
  INSERT INTO daily_metrics(day,kind,latest) VALUES(date('now'),'projects',unixepoch()*1000)
    ON CONFLICT(day,kind,detail) DO UPDATE SET total=total+1,latest=excluded.latest;
END;

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL DEFAULT (unixepoch()*1000),
  actor TEXT,
  target TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('admin','user','block','unblock','revoke'))
);
CREATE TRIGGER role_changed AFTER UPDATE OF role ON accounts WHEN NEW.role<>OLD.role BEGIN
  INSERT INTO audit_log(target,action) VALUES(NEW.id,NEW.role);
END;
-- The audit entry and its effects are one SQLite statement. A failed change
-- cannot leave unaudited session revocations or a spurious success entry.
CREATE TRIGGER apply_moderation AFTER INSERT ON audit_log WHEN NEW.actor IS NOT NULL BEGIN
  UPDATE accounts SET status=CASE NEW.action WHEN 'block' THEN 'blocked' ELSE 'active' END
    WHERE id=NEW.target AND NEW.action IN ('block','unblock');
  DELETE FROM sessions WHERE owner=NEW.target AND NEW.action IN ('block','revoke');
END;
CREATE TRIGGER require_active BEFORE INSERT ON sessions
  WHEN EXISTS(SELECT 1 FROM accounts WHERE id=NEW.owner AND status='blocked') BEGIN
  SELECT RAISE(ABORT,'Account blocked');
END;
