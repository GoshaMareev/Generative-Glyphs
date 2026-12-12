export interface FontReference {
  id: string;
  name: string;
}
type StoredFont = FontReference & { bytes: ArrayBuffer };
const registered = new Map<string, FontFace>();
function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("glyph-fonts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("faces", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function install(row: StoredFont) {
  if (!registered.has(row.id)) {
    const face = await new FontFace(row.id, row.bytes).load();
    document.fonts.add(face);
    registered.set(row.id, face);
  }
  return { id: row.id, name: row.name };
}
export async function savedFonts() {
  const db = await database();
  const rows = await new Promise<StoredFont[]>((resolve, reject) => {
    const get = db.transaction("faces").objectStore("faces").getAll();
    get.onsuccess = () => resolve(get.result);
    get.onerror = () => reject(get.error);
    db.close();
  });
  const result = await Promise.allSettled(rows.map(install));
  return result.flatMap((item) => (item.status === "fulfilled" ? [item.value] : []));
}
export async function upload(file: File) {
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name) || file.size > 20 * 1024 * 1024)
    throw Error("Use a TTF, OTF, WOFF or WOFF2 up to 20 MB.");
  const bytes = await file.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const id = "local-" + Array.from(digest, (n) => n.toString(16).padStart(2, "0")).join("");
  const row = { bytes, id, name: file.name };
  const ref = await install(row);
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("faces", "readwrite");
    tx.objectStore("faces").put(row);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    db.close();
  });
  return ref;
}
export async function syncFont(owner: string, id: string) {
  const db = await database();
  const row = await new Promise<StoredFont>((resolve, reject) => {
    const get = db.transaction("faces").objectStore("faces").get(id);
    get.onsuccess = () => resolve(get.result);
    get.onerror = () => reject(get.error);
    db.close();
  });
  const response = await fetch("/api/fonts/" + id + "?name=" + encodeURIComponent(row.name), {
    method: "PUT",
    body: row.bytes,
    headers: { "x-font-rights": "yes", "x-account": owner },
  });
  if (!response.ok) throw Error("Cannot sync. Check your 100 MB library limit and file format.");
}
export async function cloudFace(owner: string, font: FontReference) {
  if (registered.has(font.id)) return font;
  const response = await fetch("/api/fonts/" + font.id, { headers: { "x-account": owner } });
  if (!response.ok) throw Error("Font unavailable");
  return install({ ...font, bytes: await response.arrayBuffer() });
}
export async function removeLocalFont(id: string) {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("faces", "readwrite");
    tx.objectStore("faces").delete(id);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    db.close();
  });
}
