import { json, error, type Env } from "./projects";
import type { D1Database } from "@cloudflare/workers-types";
export async function service(db: D1Database) {
  return db
    ?.prepare("SELECT registration,maintenance,announcement FROM service WHERE id=1")
    .first<{ registration: number; maintenance: number; announcement: string }>();
}
export async function controls(req: Request, db: D1Database, owner: string) {
  if (req.method === "GET")
    return json({
      ...(await service(db)),
      ...(await db
        .prepare(
          "SELECT (SELECT coalesce(sum(bytes),0) FROM fonts) AS fonts, (SELECT coalesce(sum(length(CAST(document AS BLOB))),0) FROM versions) AS versions",
        )
        .first()),
    });
  if (req.method !== "PUT") return error(405, "method");
  const body = await (req.json() as Promise<Record<string, unknown>>).catch(() => null);
  if (
    typeof body?.announcement !== "string" ||
    body.announcement.length > 240 ||
    typeof body.maintenance !== "boolean" ||
    typeof body.registration !== "boolean"
  )
    return error(400, "invalid");
  await db.batch([
    db
      .prepare("UPDATE service SET registration=?,maintenance=?,announcement=? WHERE id=1")
      .bind(+body.registration, +body.maintenance, body.announcement.trim()),
    db
      .prepare("INSERT INTO changes(actor,action,target) VALUES(?,'settings',?)")
      .bind(owner, JSON.stringify([body.registration, body.maintenance])),
  ]);
  return json({ ok: true });
}
export async function versions(req: Request, db: D1Database, owner: string, id: string, revision?: string) {
  if (req.method === "GET") {
    const query =
      " FROM versions v JOIN projects p ON p.id=v.project WHERE p.owner=? AND p.id=? AND p.trashed=0";
    if (!revision)
      return json(
        (
          await db
            .prepare("SELECT v.created,v.revision" + query + " ORDER BY v.revision DESC")
            .bind(owner, id)
            .all()
        ).results,
      );
    const raw = await db
      .prepare("SELECT v.document" + query + " AND v.revision=?")
      .bind(owner, id, revision)
      .first<string>("document");
    return raw ? json(JSON.parse(raw)) : error(404, "missing");
  }
  if (req.method !== "POST" || revision) return error(405, "method");
  await db
    .prepare(
      "INSERT OR IGNORE INTO versions(project,created,revision,document) SELECT id,?,revision,document FROM projects WHERE owner=? AND id=? AND trashed=0",
    )
    .bind(Date.now(), owner, id)
    .run();
  return json({ ok: true });
}
export async function preferences(req: Request, db: D1Database, owner: string) {
  if (req.method === "GET")
    return json(
      JSON.parse(
        (await db.prepare("SELECT data FROM preferences WHERE owner=?").bind(owner).first<string>("data")) ||
          "{}",
      ),
    );
  if (req.method !== "PUT") return error(405, "method");
  const data = await req.text();
  if (data.length > 64000 || !/^\s*\{/.test(data)) return error(400, "invalid");
  try {
    JSON.parse(data);
  } catch {
    return error(400, "invalid");
  }
  await db.prepare("INSERT OR REPLACE INTO preferences(owner,data) VALUES(?,?)").bind(owner, data).run();
  return json({ ok: true });
}
export async function fonts(req: Request, env: Env, owner: string, id?: string) {
  const { DB: db, FONTS: bucket } = env;
  if (!bucket) return error(503, "unavailable");
  if (!id)
    return req.method === "GET"
      ? json((await db.prepare("SELECT id,name,bytes FROM fonts WHERE owner=?").bind(owner).all()).results)
      : error(405, "method");
  const key = owner + "/" + id;
  if (req.method === "DELETE") {
    await bucket.delete(key);
    await db.prepare("DELETE FROM fonts WHERE owner=? AND id=?").bind(owner, id).run();
    return json({ ok: true });
  }
  if (req.method === "GET") {
    const file = await bucket.get(key);
    return file
      ? new Response(file.body as unknown as ReadableStream, {
          headers: {
            "cache-control": "private, no-store",
            "content-type": "application/octet-stream",
            "x-content-type-options": "nosniff",
            "content-disposition": "attachment",
          },
        })
      : error(404, "missing");
  }
  if (req.method !== "PUT") return error(405, "method");
  const name = new URL(req.url).searchParams.get("name");
  const length = Number(req.headers.get("content-length"));
  if (
    !name ||
    name.length > 160 ||
    !/\.(ttf|otf|woff2?)$/i.test(name) ||
    req.headers.get("x-font-rights") !== "yes" ||
    !length ||
    length > 20 * 1024 * 1024
  )
    return error(400, "invalid");
  const bytes = await req.arrayBuffer();
  if (
    bytes.byteLength !== length ||
    !["\x00\x01\x00\x00", "OTTO", "wOFF", "wOF2"].includes(
      String.fromCharCode(...new Uint8Array(bytes, 0, Math.min(length, 4))),
    )
  )
    return error(400, "invalid");
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  if (id !== "local-" + hash) return error(400, "invalid");
  const row = await db
    .prepare(
      "INSERT OR IGNORE INTO fonts(owner,id,name,bytes) SELECT ?,?,?,? WHERE (SELECT coalesce(sum(bytes),0) FROM fonts WHERE owner=?) + ? <= 104857600 RETURNING id",
    )
    .bind(owner, id, name, length, owner, length)
    .first();
  if (!row) return error(409, "duplicate_or_full");
  try {
    await bucket.put(key, bytes);
  } catch (e) {
    await db.prepare("DELETE FROM fonts WHERE owner=? AND id=?").bind(owner, id).run();
    throw e;
  }
  return json({ ok: true });
}
