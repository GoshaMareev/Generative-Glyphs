import console from "node:console";
import { execFileSync } from "node:child_process";

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function checkProduction() {
  if (git("branch", "--show-current") !== "main") {
    throw Error("Production deploys require a checkout of main.");
  }
  if (git("status", "--porcelain", "--untracked-files=normal")) {
    throw Error("Production deploys require a clean working tree.");
  }
  const [published] = git("ls-remote", "--exit-code", "origin", "refs/heads/main").split(/\s/);
  if (git("rev-parse", "HEAD") !== published) {
    throw Error("Local main must match the current origin/main commit.");
  }
}

try {
  checkProduction();
} catch (e) {
  console.error(e.status === undefined ? e.message : "Could not verify Git state and origin/main.");
  process.exitCode = 1;
}
