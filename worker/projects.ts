import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { MAX_DOCUMENT_LENGTH, normalizeGlyph, type LabDocument } from "../src/lab-document";
import { sanitizeGallery } from "./lib";

export interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  GG_KV: { get(key: string): Promise<string | null>; delete(key: string): Promise<void> };
  DB: D1Database;
  FONTS?: R2Bucket;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });
export const error = (status: number, message: string) => json({ error: message }, status);

export function insertProject(db: D1Database, owner: string, id: string, name: string, doc: LabDocument) {
  return db
    .prepare("INSERT INTO projects(id,owner,name,updated,preview,document) VALUES (?,?,?,?,?,?)")
    .bind(id, owner, name, Date.now(), JSON.stringify(normalizeGlyph(doc)), JSON.stringify(doc));
}

export async function projects(req: Request, db: D1Database, owner: string, id?: string) {
  const method = req.method;
  if (method === "GET") {
    if (!id) {
      const { results } = await db
        .prepare(
          "SELECT id,name,updated,preview,revision,folder,tags,trashed FROM projects WHERE owner=? AND trashed=? ORDER BY updated DESC",
        )
        .bind(owner, Number(new URL(req.url).searchParams.get("trash") === "1"))
        .all<{ preview: string }>();
      return json(results.map((p) => ({ ...p, preview: JSON.parse(p.preview) })));
    }
    const row = await db
      .prepare("SELECT document,revision,name FROM projects WHERE owner=? AND id=? AND trashed=0")
      .bind(owner, id)
      .first<{ document: string; revision: number; name: string }>();
    return row
      ? json({ gallery: JSON.parse(row.document), revision: String(row.revision), name: row.name })
      : error(404, "missing");
  }
  if (id && method === "DELETE") {
    const row = await db
      .prepare(
        new URL(req.url).searchParams.get("purge") === "1"
          ? "DELETE FROM projects WHERE owner=? AND id=? AND trashed=1 AND revision=? RETURNING id"
          : "UPDATE projects SET trashed=1,revision=revision+1 WHERE owner=? AND id=? AND trashed=0 AND revision=? RETURNING id",
      )
      .bind(owner, id, req.headers.get("x-gallery-revision"))
      .first();
    return row ? json({ ok: true }) : error(409, "conflict");
  }
  const body = await (
    req.json() as Promise<{
      name?: unknown;
      document?: unknown;
      folder?: unknown;
      tags?: unknown;
      copyOf?: unknown;
      restore?: unknown;
    }>
  ).catch(() => null);
  if (id && method === "PATCH" && body?.restore === true) {
    const row = await db
      .prepare(
        "UPDATE projects SET trashed=0,revision=revision+1 WHERE owner=? AND id=? AND trashed=1 RETURNING id",
      )
      .bind(owner, id)
      .first();
    return row ? json({ ok: true }) : error(404, "missing");
  }
  if (id && method === "PATCH" && typeof body?.folder === "string" && typeof body.tags === "string") {
    const row = await db
      .prepare("UPDATE projects SET folder=?,tags=? WHERE owner=? AND id=? AND trashed=0 RETURNING id")
      .bind(body.folder.trim().slice(0, 48), body.tags.trim().slice(0, 120), owner, id)
      .first();
    return row ? json({ ok: true }) : error(404, "missing");
  }
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (method === "POST" || method === "PATCH") {
    if (!name || name.length > 64) return error(400, "invalid_name");
    if (id && method === "PATCH") {
      const row = await db
        .prepare("UPDATE projects SET name=? WHERE owner=? AND id=? AND trashed=0 RETURNING id")
        .bind(name, owner, id)
        .first();
      return row ? json({ ok: true }) : error(404, "missing");
    }
  }
  if ((!id && method === "POST") || (id && method === "PUT")) {
    const doc = sanitizeGallery(body?.document);
    if (!doc) return error(400, "invalid");
    const raw = JSON.stringify(doc);
    if (raw.length > MAX_DOCUMENT_LENGTH || new TextEncoder().encode(raw).length > 1900000)
      return error(413, "too_large");
    if (!id) {
      const newId = crypto.randomUUID();
      const create = insertProject(db, owner, newId, name, doc);
      if (typeof body?.copyOf === "string")
        await db.batch([
          create,
          db
            .prepare(
              "UPDATE projects SET source=(SELECT source FROM projects WHERE owner=? AND id=?) WHERE id=? AND owner=?",
            )
            .bind(owner, body.copyOf, newId, owner),
        ]);
      else await create.run();
      return json({ id: newId, revision: "1" }, 201);
    }
    const row = await db
      .prepare(
        "UPDATE projects SET document=?,preview=?,updated=?,revision=revision+1 WHERE owner=? AND id=? AND trashed=0 AND revision=? RETURNING revision",
      )
      .bind(
        raw,
        JSON.stringify(normalizeGlyph(doc)),
        Date.now(),
        owner,
        id,
        req.headers.get("x-gallery-revision"),
      )
      .first<{ revision: number }>();
    return row ? json({ revision: String(row.revision) }) : error(409, "conflict");
  }
  return error(405, "method_not_allowed");
}
