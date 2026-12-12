# Contributing

Use Node 24. Install with `npm ci` and `npx playwright install --with-deps`. Run `npm run dev` for guest editing. For authenticated flows use the isolated Worker and local migrations in [deployment](docs/deployment.md).

Keep guest editing and exports free. Keep private projects and font bytes out of public responses and logs. Extend the shared document validator for new settings and cover old documents with tests. For a new renderer check the canvas, SVG, embedded runtime and animated output.

Run `npm run check` before opening a pull request. Include reproduction steps and screen sizes for UI changes. Use disposable fixtures for account tests. Never commit credentials, session cookies, database exports or private artwork. Include attribution for third-party assets.

## Dependency and secret checks

Dependabot checks npm and GitHub Actions every Monday at 10:00 Moscow time. Routine minor and patch updates are grouped by ecosystem. GitHub security updates run separately. Review the changes and CI results before merging.

The required `check` job runs Gitleaks before installing dependencies on pull requests and pushes to main. To run the same check locally with Gitleaks 8.30.1 and a full clone, use

```sh
gitleaks git --config .gitleaks.toml --redact=100 --no-banner --ignore-gitleaks-allow --log-opts="--full-history -m HEAD" .
```

For local diagnostics add `--verbose` and keep output private. CI runs after the push. If a real secret reaches GitHub, revoke or rotate it immediately, then remove it from the branch history before retrying. Keep allowlist entries narrow. When updating the CLI, verify the Linux x64 SHA-256 against the official release and update both values in the workflow.

Original code contributions are under the [MIT license](LICENSE).
