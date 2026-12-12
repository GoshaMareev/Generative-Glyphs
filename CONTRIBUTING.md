# Contributing

Use Node 24. Install with `npm ci` and `npx playwright install --with-deps`. Run `npm run dev` for guest editing. For authenticated flows use the isolated Worker and local migrations in [deployment](docs/deployment.md).

Keep guest editing and exports free. Keep private projects and font bytes out of public responses and logs. Extend the shared document validator for new settings and cover old documents with tests. For a new renderer check the canvas, SVG, embedded runtime and animated output.

Run `npm run check` before opening a pull request. Include reproduction steps and screen sizes for UI changes. Use disposable fixtures for account tests. Never commit credentials, session cookies, database exports or private artwork. Include attribution for third-party assets.

Original code contributions are under the [MIT license](LICENSE).
