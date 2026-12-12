import { describe, expect, it } from "vitest";
import { buildAuthorizeUrl, parseCookies, randomToken, sanitizeGallery, serializeCookie } from "./lib";

describe("parseCookies", () => {
  it("parses multiple cookies and decodes values", () => {
    const c = parseCookies("gg_sess=ab%20c; other=1");
    expect(c.gg_sess).toBe("ab c");
    expect(c.other).toBe("1");
  });
  it("handles null / empty", () => {
    expect(parseCookies(null)).toEqual({});
    expect(parseCookies("")).toEqual({});
  });
});

describe("serializeCookie", () => {
  it("sets flags and defaults Path + SameSite", () => {
    const s = serializeCookie("gg_sess", "xyz", { httpOnly: true, secure: true, maxAge: 100 });
    expect(s).toContain("gg_sess=xyz");
    expect(s).toContain("Path=/");
    expect(s).toContain("Max-Age=100");
    expect(s).toContain("HttpOnly");
    expect(s).toContain("Secure");
    expect(s).toContain("SameSite=Lax");
  });
});

describe("randomToken", () => {
  it("is hex of the requested byte length and unique", () => {
    const a = randomToken(16);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(randomToken(16));
  });
});

describe("buildAuthorizeUrl", () => {
  it("includes client_id, redirect_uri, scope and state", () => {
    const u = new URL(buildAuthorizeUrl("cid", "https://x/auth/callback", "st8"));
    expect(u.origin + u.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(u.searchParams.get("client_id")).toBe("cid");
    expect(u.searchParams.get("redirect_uri")).toBe("https://x/auth/callback");
    expect(u.searchParams.get("state")).toBe("st8");
    expect(u.searchParams.get("scope")).toBe("read:user");
  });
});

describe("sanitizeGallery", () => {
  const good = { nodes: [{ id: "n1", char: "&", params: { weight: 0.5 } }], activeId: "n1" };
  it("accepts a well-formed doc", () => {
    expect(sanitizeGallery(good)).toMatchObject({
      schemaVersion: 1,
      activeId: "n1",
      nodes: [{ id: "n1", char: "&", params: { weight: 0.5 } }],
    });
  });
  it("rejects duplicate ids and broken ancestry at the API boundary", () => {
    expect(sanitizeGallery({ nodes: [good.nodes[0], good.nodes[0]] })).toBeNull();
    expect(sanitizeGallery({ nodes: [{ ...good.nodes[0], parent: "missing" }] })).toBeNull();
  });
  it("rejects junk", () => {
    expect(sanitizeGallery(null)).toBeNull();
    expect(sanitizeGallery({ nodes: [] })).toBeNull();
    expect(sanitizeGallery({ nodes: [{ id: 1 }] })).toBeNull();
    expect(sanitizeGallery({ nodes: new Array(401).fill(good.nodes[0]) })).toBeNull();
  });
});
