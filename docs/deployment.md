# Deployment and rollback

## Local verification

Use Node 24. Run `npm ci`, `npx playwright install --with-deps` and `npm run check`. Apply the local schema with `npx wrangler d1 migrations apply DB --local -c wrangler.dev.jsonc` and start `npm run dev:worker`. For local sign-in use separate development OAuth apps. Set the corresponding client IDs and secrets in the ignored .dev.vars file. Append the paths below to the local origin for development.

## Production accounts

- Google uses `https://glyphs.mareevapps.com/auth/google/callback` and scopes openid and profile. GitHub continues to use `https://glyphs.mareevapps.com/auth/callback`.
- Set the public GOOGLE_CLIENT_ID and GITHUB_CLIENT_ID in wrangler.toml. Store GOOGLE_CLIENT_SECRET and GITHUB_CLIENT_SECRET in Cloudflare Worker secrets. Never put OAuth secrets in Vite variables.
- Apply pending schema changes with `npx wrangler d1 migrations apply DB --remote` before releasing a Worker that needs them. Retain the GG_KV binding for the one-time import of existing GitHub galleries. Users upgrading from 1.0 must sign in again. Version 1.2 preserves 1.1 sessions.

## Admin access

Apply `0002_admin.sql` before publishing 1.2. Newly registered accounts have the user role. Verify the intended owner's internal account ID independently of the editable display name. Grant the first administrator once in the correct D1 database, substituting the verified account ID below. Never commit a real ID in the migration. Role changes through D1 are logged with Cloudflare D1 as the source.

```sql
UPDATE accounts SET role='admin'
WHERE id='<verified-account-id>' AND status='active'
AND NOT EXISTS (SELECT 1 FROM accounts WHERE role='admin')
RETURNING id, role;
```

Refresh the signed-in editor to see Admin Panel. Check the protected /admin route and API as a guest and test moderation on disposable local accounts. Administrators can grant or remove community moderation in Users. Administrator access is managed through D1. To transfer ownership, provision and verify the new administrator through D1 before demoting the original account. Keep 1.2 role checks in place when rolling forward.

## Library and community migrations

Apply 0003_library.sql and 0004_community.sql before deploying 1.5. Create a private R2 bucket with `npx wrangler r2 bucket create generative-glyphs-fonts` once and verify the FONTS binding. Keep public bucket access disabled. Local development uses a separate simulated bucket. Test font sync only with a file you have permission to store. Monitor object and database usage in System and actual charges in the Cloudflare dashboard.

Before migration, record the current D1 Time Travel bookmark with `npx wrangler d1 time-travel info DB`. Both migrations are additive. Avoid reverting to an older Worker that ignores trash, moderation or private font deletion. Restore a database only after considering newer writes and separately stored R2 objects.

## One publishing path

Cloudflare Workers Builds publishes the production Worker from `main`. Keep **Production branch** set to `main` and **Builds for Preview branches** off. In the legacy interface, disable **Builds for non-production branches**. Never use `wrangler deploy` as the non-production version command.

For a manual recovery deploy, use `npm run deploy`. It checks the branch, working tree and remote main commit before and after building. Direct Wrangler commands and dashboard edits are outside this check. Limit production write access to trusted release operators.

## Optional GitHub Actions deployment

The GitHub Actions workflow checks pull requests and main immediately. Its write jobs are gated by the repository variable GLYPHS_DEPLOY. Verify the following before turning them on.

1. Configure the production and preview GitHub environments. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN separately to each environment. Restrict production deployments to main. Use scoped credentials. Keep the production Worker secret GITHUB_CLIENT_SECRET in Cloudflare. Keep the production GG_KV binding and glyphs.mareevapps.com route.
2. Create a separate non-production KV namespace and set PREVIEW_KV_ID in the preview environment. The generator refuses the production ID. Internal PRs use a Worker named generative-glyphs-pr-N on workers.dev with no custom domain, production D1 or OAuth. Preview Workers share this test namespace. Fork PRs run only checks. Closing a PR removes its Worker.
3. Check the existing production deployment and record its version. Disable the connected Workers Builds automatic deploy trigger before setting GLYPHS_DEPLOY to actions. Require the Lab check on main. Never leave two production publishers enabled.
4. Open an internal PR and verify the preview URL from the publish log. Check the mobile workspace, JSON round trip, share isolation, gallery, downloads and network errors. The production job runs after successful checks on main and uses the tested dist artifact.
5. Deploy the v2-compatible Worker and its assets together as one version. For separate rollout, update the Worker validator first. Avoid a v2 client on a v1-only backend.
6. Verify /api/me returns JSON, an unauthenticated /api/projects returns 401, OAuth returns to the custom domain, and a test user’s projects survive reload. Monitor Worker exceptions, 409 conflicts and 5xx responses. A preview has no production sign-in.

## Recovery

Pause publication and inspect `npx wrangler deployments list`. Use `npx wrangler rollback VERSION_ID` for a compatible release. Worker rollback does not restore D1 or KV data. A pre-1.1 Worker cannot read new D1 projects. Prefer a forward fix once users have begun editing projects in D1.
