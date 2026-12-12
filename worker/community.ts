import type { D1Database } from "@cloudflare/workers-types";
import { normalizeDocument, normalizeGlyph } from "../src/lab-document";
import { json, error, insertProject } from "./projects";
type Member = { id: string; avatar: string; moderator: number; role: string };
const visible = "p.visible=1 AND a.status='active' AND w.hidden=0";
const tables = " FROM works w JOIN profiles p ON p.owner=w.owner JOIN accounts a ON a.id=w.owner ";
const text = (value: unknown, limit: number) =>
  typeof value === "string" ? value.trim().slice(0, limit) : "";
export async function feed(db: D1Database, url: URL, user?: Member) {
  const q = url.searchParams,
    view = q.get("view"),
    owner = user?.id || "";
  const staff = user?.role === "admin" || user?.moderator;
  const review = view === "Reports" || view === "Hidden";
  if (review && !staff) return error(403, "forbidden");
  const filters = [view === "Mine" ? "w.owner=?" : visible];
  const args: (number | string)[] = view === "Mine" ? [owner] : [];
  if (review) {
    filters[0] =
      "p.visible=1 AND a.status='active' AND " +
      (view === "Hidden" ? "w.hidden=1" : "EXISTS(SELECT 1 FROM reports WHERE work=w.id AND resolved=0)");
  }
  if (view === "Animated") filters.push("w.animated=1");
  if (view === "Featured") filters.push("w.featured=1");
  if (view === "Collections") filters.push("c.name IS NOT NULL");
  if (q.get("collection")) {
    filters.push("c.name=?");
    args.push(text(q.get("collection"), 48));
  }
  if (q.get("mode")) {
    filters.push("json_extract(w.glyph,'$.mode')=?");
    args.push(text(q.get("mode"), 20));
  }
  if (q.get("by")) {
    filters.push("p.handle=?");
    args.push(text(q.get("by"), 24));
  }
  if (q.get("id")) {
    filters.push("w.id=?");
    args.push(text(q.get("id"), 36));
  }
  if (q.get("q")) {
    filters.push("instr(lower(w.title||' '||p.handle),lower(?))>0");
    args.push(text(q.get("q"), 80));
  }
  const sort =
    view === "Most liked"
      ? "hearts DESC,"
      : view === "Trending"
        ? "(SELECT count(*) FROM likes WHERE work=w.id AND created>(unixepoch()-604800)*1000) DESC,"
        : "";
  const sql = `SELECT w.id,w.title,w.created,w.glyph,w.remix,w.animated,w.featured,w.hidden,p.handle,p.bio,p.link,p.avatar,
 w.owner=? mine, c.name collection,
 (SELECT count(*) FROM likes WHERE work=w.id) hearts,
 EXISTS(SELECT 1 FROM likes WHERE owner=? AND work=w.id) liked,
 (SELECT source.handle FROM works prev JOIN profiles source ON prev.owner=source.owner JOIN accounts orig ON orig.id=source.owner WHERE prev.id=w.parent AND prev.hidden=0 AND source.visible=1 AND orig.status='active') credit,
 ${review ? "(SELECT group_concat(reason,' · ') FROM (SELECT reason FROM reports WHERE work=w.id AND resolved=0 LIMIT 10))" : "NULL"} reasons,
 w.parent
 ${tables} LEFT JOIN collections c ON c.work=w.id AND c.owner=?
 WHERE ${filters.join(" AND ")} ORDER BY ${sort}w.created DESC,w.id LIMIT 25 OFFSET ?`;
  const offset = Math.min(100000, Math.max(0, Number(q.get("offset")) | 0));
  const { results } = await db
    .prepare(sql)
    .bind(owner, owner, owner, ...args, offset)
    .all<{ glyph: string; credit: string | null; parent: string | null }>();
  return json({
    more: results.length > 24,
    items: results
      .slice(0, 24)
      .map((row) => ({ ...row, parent: row.credit ? row.parent : null, glyph: JSON.parse(row.glyph) })),
  });
}
export async function community(req: Request, db: D1Database, user: Member) {
  const owner = user.id,
    staff = user.role === "admin" || user.moderator;
  if (req.method === "GET") {
    const profile = await db
      .prepare("SELECT handle,bio,link,visible,avatar FROM profiles WHERE owner=?")
      .bind(owner)
      .first();
    const names = (
      await db
        .prepare("SELECT DISTINCT name FROM collections WHERE owner=? ORDER BY name")
        .bind(owner)
        .all<{ name: string }>()
    ).results;
    return json({ profile, names: names.map((r) => r.name) });
  }
  if (req.method !== "POST") return error(405, "method");
  const body = await (req.json() as Promise<Record<string, unknown>>).catch(() => null);
  if (!body) return error(400, "invalid");
  const action = text(body.action, 30),
    id = text(body.id, 36),
    now = Date.now();
  const allowed = await db
    .prepare(
      `INSERT INTO rate_limits VALUES(?,?,1) ON CONFLICT(owner) DO UPDATE SET minute=excluded.minute,actions=CASE WHEN minute=excluded.minute THEN actions+1 ELSE 1 END WHERE minute<>excluded.minute OR actions<30 RETURNING actions`,
    )
    .bind(owner, Math.floor(now / 60000))
    .first();
  if (!allowed) return error(429, "Slow down and try again in a minute.");
  const log = db.prepare("INSERT INTO changes(actor,action,target) VALUES(?,?,?)").bind(owner, action, id);
  if (action === "grant" || action === "revoke") {
    if (user.role !== "admin" || owner === id) return error(403, "forbidden");
    await db.batch([
      db
        .prepare("UPDATE accounts SET moderator=? WHERE id=? AND role='user'")
        .bind(Number(action === "grant"), id),
      log,
    ]);
    return json({ ok: true });
  }
  if (action === "profile") {
    const handle = text(body.handle, 25).toLowerCase(),
      bio = text(body.bio, 180),
      link = text(body.link, 240);
    if (!/^[a-z0-9_]{3,24}$/.test(handle)) return error(400, "Use 3–24 letters, numbers or underscores.");
    if (link && (!/^https:\/\//i.test(link) || !URL.canParse(link)))
      return error(400, "Use a valid HTTPS link.");
    const existing = await db
      .prepare("SELECT 1 FROM profiles WHERE handle=? AND owner<>?")
      .bind(handle, owner)
      .first();
    if (existing) return error(400, "Username taken.");
    await db
      .prepare(
        `INSERT INTO profiles(owner,handle,bio,link,visible,avatar) VALUES(?,?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET handle=excluded.handle,bio=excluded.bio,link=excluded.link,visible=excluded.visible,avatar=excluded.avatar`,
      )
      .bind(owner, handle, bio, link, Number(body.visible === true), body.avatar === true ? user.avatar : "")
      .run();
    return json({ ok: true });
  }
  if (action === "publish") {
    const title = text(body.title, 64);
    if (!title || body.consent !== true) return error(400, "Confirm publication and enter a title.");
    const project = await db
      .prepare("SELECT preview,source FROM projects WHERE owner=? AND id=? AND trashed=0 AND revision=?")
      .bind(owner, id, text(body.revision, 18))
      .first<{ preview: string; source: string | null }>();
    if (!project) return error(400, "Refresh your project before publishing.");
    const glyph = normalizeGlyph(JSON.parse(project.preview));
    if (!glyph || glyph.font.startsWith("local-"))
      return error(400, "Choose a built-in typeface before publishing.");
    const work = crypto.randomUUID();
    const inserted = await db
      .prepare(
        `INSERT INTO works(id,owner,title,glyph,created,remix,animated,parent) SELECT ?,owner,?,?,?,?,?,? FROM profiles WHERE owner=? AND visible=1 AND (SELECT count(*) FROM works WHERE owner=? AND created>?)<12 RETURNING id`,
      )
      .bind(
        work,
        title,
        JSON.stringify(glyph),
        now,
        Number(body.remix === true),
        Number(body.animated === true),
        project.source,
        owner,
        owner,
        now - 3600000,
      )
      .first();
    return inserted
      ? json({ id: work }, 201)
      : error(400, "Check profile visibility. Limit 12 posts per hour.");
  }
  if (action === "unpublish") {
    const row = await db
      .prepare("DELETE FROM works WHERE owner=? AND id=? RETURNING id")
      .bind(owner, id)
      .first();
    return row ? json({ ok: true }) : error(404, "missing");
  }
  if (["hide", "restore", "feature", "unfeature", "dismiss"].includes(action)) {
    if (!staff) return error(403, "forbidden");
    const ops = [log];
    if (action === "hide" || action === "restore")
      ops.push(
        db.prepare("UPDATE works SET hidden=?,featured=0 WHERE id=?").bind(Number(action === "hide"), id),
      );
    if (action === "feature" || action === "unfeature")
      ops.push(
        db
          .prepare("UPDATE works SET featured=? WHERE id=? AND hidden=0")
          .bind(Number(action === "feature"), id),
      );
    if (action === "hide" || action === "dismiss")
      ops.push(db.prepare("UPDATE reports SET resolved=1 WHERE work=?").bind(id));
    await db.batch(ops);
    return json({ ok: true });
  }
  const work = await db
    .prepare("SELECT w.title,w.glyph,w.remix,p.handle" + tables + "WHERE w.id=? AND " + visible)
    .bind(id)
    .first<{ title: string; glyph: string; remix: number; handle: string }>();
  if (!work) return error(404, "missing");
  if (action === "remix") {
    if (!work.remix) return error(403, "remix_disabled");
    const glyph = JSON.parse(work.glyph);
    const doc = normalizeDocument({ ...glyph, nodes: [{ ...glyph, id: "n1", kind: "remix" }] })!;
    const project = crypto.randomUUID(),
      name = ("Remix · @" + work.handle + " · " + work.title).slice(0, 64);
    await db.batch([
      insertProject(db, owner, project, name, doc),
      db.prepare("UPDATE projects SET source=? WHERE id=? AND owner=?").bind(id, project, owner),
    ]);
    return json({ id: project, name }, 201);
  }
  if (action === "like")
    await db.prepare("INSERT OR IGNORE INTO likes VALUES(?,?,?)").bind(owner, id, now).run();
  else if (action === "unlike")
    await db.prepare("DELETE FROM likes WHERE owner=? AND work=?").bind(owner, id).run();
  else if (action === "save" && text(body.name, 48))
    await db
      .prepare("INSERT OR REPLACE INTO collections VALUES(?,?,?)")
      .bind(owner, id, text(body.name, 48))
      .run();
  else if (action === "unsave")
    await db.prepare("DELETE FROM collections WHERE owner=? AND work=?").bind(owner, id).run();
  else if (action === "report" && text(body.reason, 200))
    await db
      .prepare("INSERT OR IGNORE INTO reports(owner,work,reason,created) VALUES(?,?,?,?)")
      .bind(owner, id, text(body.reason, 200), now)
      .run();
  else return error(400, "invalid");
  return json({ ok: true });
}
