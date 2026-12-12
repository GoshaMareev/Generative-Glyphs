# Deployment and rollback

## Local verification

Use Node 24. Run `npm ci`, `npx playwright install --with-deps` and `npm run check`. Use `npm run dev:worker` to test the actual Worker router with a separate local KV. For local sign-in use a dedicated development GitHub OAuth app and provide GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in the ignored .dev.vars file. Set the callback to the local origin plus /auth/callback. Production credentials belong only in the production Worker.

## One publishing path

The historical integration is Cloudflare Workers Builds. The GitHub Actions workflow checks pull requests and main immediately. Its write jobs are gated by the repository variable GLYPHS_DEPLOY. Verify the following before turning them on.

1. Configure the production and preview GitHub environments. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN separately to each environment. Restrict production deployments to main. Use scoped credentials. Keep the production Worker secret GITHUB_CLIENT_SECRET in Cloudflare. Keep the production GG_KV binding and glyphs.mareevapps.com route.
2. Create a separate non-production KV namespace and set PREVIEW_KV_ID in the preview environment. The generator refuses the production ID. Internal PRs use a Worker named generative-glyphs-pr-N on workers.dev with no custom domain or GitHub OAuth. Preview Workers share this test namespace. Fork PRs run only checks. Closing a PR removes its Worker.
3. Check the existing production deployment and record its version. Disable the connected Workers Builds automatic deploy trigger before setting GLYPHS_DEPLOY to actions. Require the Lab check on main. Never leave two production publishers enabled.
4. Open an internal PR and verify the preview URL from the publish log. Check the mobile workspace, JSON round trip, share isolation, gallery, downloads and network errors. The production job runs after successful checks on main and uses the tested dist artifact.
5. Deploy the v2-compatible Worker and its assets together as one version. For separate rollout, update the Worker validator first. Avoid a v2 client on a v1-only backend.
6. Verify /api/me returns JSON, an unauthenticated /api/gallery returns 401, OAuth returns to the custom domain, and a test user's gallery survives reload. Monitor Worker exceptions, 409 conflicts and 5xx responses. A preview has no production sign-in.

## Recovery

Pause publication and inspect `npx wrangler deployments list`. Use `npx wrangler rollback VERSION_ID` for a known compatible v2 release. A deployment rollback does not restore KV records. After v2 writes begin, retain the v2 reader and avoid rolling clients back to builds that reject v2 documents. Prefer a forward fix with a tested v2 client and restore affected projects from JSON backups. Avoid pushing a rollback that would retrigger an unwanted deployment.
