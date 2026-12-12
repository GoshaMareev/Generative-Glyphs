// @vitest-environment node
import { it, expect } from "vitest";
import worker from "./index";
import { initialNodes } from "../src/glyph-core";
import { normalizeDocument } from "../src/lab-document";
it("migrates an old gallery and refuses an observed stale revision", async () => {
  const data = new Map([
    ["sess:sample", JSON.stringify({ id: 1, login: "sample" })],
    ["gallery:1", JSON.stringify({ schemaVersion: 1, nodes: initialNodes() })],
  ]);
  const env = {
    ASSETS: { fetch: async () => new Response("") },
    GG_KV: {
      get: async (k: string) => data.get(k) ?? null,
      put: async (k: string, v: string) => {
        data.set(k, v);
      },
      delete: async (k: string) => {
        data.delete(k);
      },
    },
  };
  const req = (revision?: string, body?: unknown) =>
    worker.fetch(
      new Request("https://example.test/api/gallery", {
        method: body ? "PUT" : "GET",
        headers: { cookie: "gg_sess=sample", ...(revision ? { "x-gallery-revision": revision } : {}) },
        body: JSON.stringify(body),
      }),
      env,
    );
  const { gallery, revision } = await (await req()).json();
  const doc = normalizeDocument(gallery)!;
  expect((await req(revision, { ...doc, char: "Q" })).status).toBe(200);
  expect((await req(revision, doc)).status).toBe(409);
  expect((await req(undefined, gallery)).status).toBe(409);
  expect((await (await req()).json()).gallery).toMatchObject({ schemaVersion: 2, char: "Q" });
});
