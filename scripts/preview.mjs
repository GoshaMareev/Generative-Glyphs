import { writeFileSync } from "node:fs";
const { PREVIEW_KV_ID: id, PR_NUMBER: pr } = process.env;
if (!id || !/^[a-f0-9]{32}$/.test(id) || !/^\d+$/.test(pr)) throw Error("Missing preview settings");
const config = {
  name: "generative-glyphs-pr-" + pr,
  main: "worker/index.ts",
  compatibility_date: "2025-06-01",
  workers_dev: true,
  assets: {
    directory: "./dist",
    binding: "ASSETS",
    not_found_handling: "single-page-application",
    run_worker_first: ["/auth/*", "/api/*"],
  },
  kv_namespaces: [{ binding: "GG_KV", id }],
};
writeFileSync("wrangler.preview.json", JSON.stringify(config));
