import { formats, type AccountRow, type AuditRow, type Metric, type Overview } from "../src/admin-data";
import { error, json, type Env } from "./projects";

type DB = Env["DB"];
type Issue = "auth" | "migration" | "conflict" | "sync" | "server" | "export" | "network";
async function count(db: DB, kind: "issues" | "exports", detail: string) {
  await db
    .prepare(
      `INSERT INTO daily_metrics(day,kind,detail,latest) VALUES(date('now'),?,?,?)
 ON CONFLICT(day,kind,detail) DO UPDATE SET total=total+1,latest=excluded.latest`,
    )
    .bind(kind, detail, Date.now())
    .run();
}
export async function issue(db: DB, detail: Issue) {
  try {
    await count(db, "issues", detail);
  } catch {
    console.error("Metric unavailable", detail);
  }
}
export async function recordActivity(db: DB, owner: string) {
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        "UPDATE accounts SET last_seen=? WHERE id=? AND (last_seen IS NULL OR last_seen<? OR last_seen/86400000<>?/86400000)",
      )
      .bind(now, owner, now - 60000, now),
    db.prepare("INSERT OR IGNORE INTO active_days(day,owner) VALUES(date('now'),?)").bind(owner),
    db.prepare("DELETE FROM active_days WHERE day<date('now','-29 days')"),
  ]);
}
export async function track(req: Request, db: DB) {
  if (req.method !== "POST") return error(405, "method_not_allowed");
  const body = await req.json().catch(() => null);
  if (body?.kind === "export" && formats.includes(body.format)) await count(db, "exports", body.format);
  else if (body?.kind === "error" && (body.detail === "export" || body.detail === "network"))
    await issue(db, body.detail);
  else return error(400, "invalid_event");
  return json({ ok: true });
}

async function overview(db: DB) {
  const now = Date.now();
  const accounts = await db
    .prepare(
      `SELECT COUNT(*) total,COUNT(*) FILTER(WHERE status='blocked') blocked,
  (SELECT count(*) FROM active_days WHERE day=date('now')) today,
  (SELECT count(DISTINCT owner) FROM active_days WHERE day>=date('now','-6 days')) week,
  (SELECT count(DISTINCT owner) FROM active_days WHERE day>=date('now','-29 days')) month
  FROM accounts`,
    )
    .first<Overview["accounts"]>();
  if (!accounts) throw Error();
  const projects = await db
    .prepare(
      `SELECT json_extract(preview,'$.mode') mode,count(*) total,
 sum(length(CAST(document AS BLOB))) bytes,sum(json_array_length(document,'$.nodes')) nodes,
 max(updated) updated FROM projects GROUP BY mode ORDER BY total DESC`,
    )
    .all<Overview["projects"][number]>();
  const metrics = await db
    .prepare(
      `SELECT day,kind,detail,total,latest FROM daily_metrics WHERE day>=date('now','-29 days') OR kind='start'
 UNION ALL SELECT day,'active','',count(*),0 FROM active_days WHERE day>=date('now','-29 days') GROUP BY day`,
    )
    .all<Metric>();
  const sessions = await db
    .prepare("SELECT count(*) n FROM sessions WHERE expires>?")
    .bind(now)
    .first<number>("n");
  return json({
    now,
    accounts,
    projects: projects.results,
    metrics: metrics.results,
    sessions: sessions || 0,
    version: "1.5.0",
  } satisfies Overview);
}

const pageSize = 20;
async function users(db: DB, url: URL, offset: number) {
  const query = (url.searchParams.get("q") || "").trim().slice(0, 80);
  const status = url.searchParams.get("status") || "";
  const role = url.searchParams.get("role") || "";
  const provider = url.searchParams.get("provider") || "";
  const where = `FROM accounts a WHERE (?='' OR instr(lower(a.name),lower(?))>0 OR instr(a.id,?)>0
  OR EXISTS(SELECT 1 FROM identities WHERE owner=a.id AND instr(lower(login),lower(?))>0))
  AND (?='' OR a.status=?) AND (?='' OR a.role=?)
  AND (?='' OR EXISTS(SELECT 1 FROM identities WHERE owner=a.id AND provider=?))`;
  const args = [query, query, query, query, status, status, role, role, provider, provider];
  const total = await db
    .prepare("SELECT COUNT(*) n " + where)
    .bind(...args)
    .first<number>("n");
  const { results } = await db
    .prepare(
      `SELECT a.id,a.name,a.role,a.moderator,a.status,a.created_at created,a.last_seen lastSeen,
 (SELECT avatar FROM identities WHERE owner=a.id ORDER BY provider LIMIT 1) avatar,
 (SELECT group_concat(provider) FROM identities WHERE owner=a.id) providers,
 (SELECT count(*) FROM projects WHERE owner=a.id) projects,
 (SELECT count(*) FROM sessions WHERE owner=a.id AND expires>?) sessions
 ${where} ORDER BY a.last_seen DESC,a.id LIMIT ? OFFSET ?`,
    )
    .bind(Date.now(), ...args, pageSize, offset)
    .all<AccountRow>();
  return json({ rows: results, total });
}

async function moderate(req: Request, db: DB, actor: string, target: string) {
  const action = (await req.json().catch(() => null))?.action;
  if (!["block", "unblock", "revoke"].includes(action)) return error(400, "invalid_action");
  if (target === actor) return error(403, "cannot_target_self");
  const row = await db
    .prepare(
      `INSERT INTO audit_log(actor,target,action)
 SELECT ?,id,? FROM accounts WHERE id=? AND role='user' AND status=?
 AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND role='admin' AND status='active')
 AND (?<>'revoke' OR EXISTS(SELECT 1 FROM sessions WHERE owner=? AND expires>?))
 RETURNING id`,
    )
    .bind(
      actor,
      action,
      target,
      action === "unblock" ? "blocked" : "active",
      actor,
      action,
      target,
      Date.now(),
    )
    .first();
  return row ? json({ ok: true }) : error(409, "unavailable");
}

export async function admin(req: Request, db: DB, url: URL, actor: string) {
  const path = url.pathname;
  const offset = Math.max(0, Math.min(1000000, parseInt(url.searchParams.get("offset") || "0", 10) || 0));
  if (req.method === "GET") {
    if (path === "/api/admin/overview") return overview(db);
    if (path === "/api/admin/users") return users(db, url, offset);
    if (path === "/api/admin/audit") {
      const total = await db.prepare("SELECT count(*) n FROM audit_log").first<number>("n");
      const { results } = await db
        .prepare(
          `SELECT l.*, a.name actorName, t.name targetName FROM audit_log l
    LEFT JOIN accounts a ON a.id=l.actor LEFT JOIN accounts t ON t.id=l.target
    ORDER BY l.id DESC LIMIT ? OFFSET ?`,
        )
        .bind(pageSize, offset)
        .all<AuditRow>();
      return json({ rows: results, total });
    }
  }
  const match = path.match(/^\/api\/admin\/users\/([a-f0-9-]{36})$/);
  if (match && req.method === "POST") return moderate(req, db, actor, match[1]);
  return error(404, "not_found");
}
