import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";

test("production requires a clean, attached main at the remote tip", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "glyphs-deploy-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd, stdio: "pipe" });
  const script = fileURLToPath(new URL("./check-production.mjs", import.meta.url));
  function check(status, message) {
    const result = spawnSync(process.execPath, [script], { cwd, encoding: "utf8" });
    assert.equal(result.status, status, result.stderr);
    if (message) assert.match(result.stderr, message);
  }
  git("init", "-b", "main");
  git("config", "user.email", "test@example.invalid");
  git("config", "user.name", "Test");
  git("config", "commit.gpgSign", "false");
  git("commit", "--allow-empty", "-m", "initial");
  check(1, /Could not verify/);
  // Use a local bare repository. No real deployment or remote credentials.
  const origin = join(cwd, ".git", "fixture.git");
  git("init", "--bare", origin);
  git("remote", "add", "origin", origin);
  git("push", "origin", "main");
  check(0);
  git("switch", "-c", "feature");
  check(1, /checkout of main/);
  git("switch", "--detach");
  check(1, /checkout of main/);
  git("switch", "main");
  writeFileSync(join(cwd, "change.txt"), "test");
  check(1, /clean working tree/);
  git("add", "change.txt");
  check(1, /clean working tree/);
  git("commit", "-m", "local change");
  check(1, /must match/);
  git("push", "origin", "main");
  check(0);
});
