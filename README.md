# Generative Glyphs — Hybrid Type Lab

A browser typography lab for exploring letterforms, preserving experiments as
branches, and taking the result into another project. A font mask and an animated
value-noise field drive five Canvas 2D renderers: Dots, Scanline, Ribbon, Contour
and Hatch.

[Live demo](https://glyphs.mareevapps.com) ·
[Technical breakdown: state, lineage and export (RU)](docs/technical-breakdown.md)

![Export panel showing actual pixel dimensions and the matching filename](docs/images/export-panel.png)

## What to explore

- **Edit a working draft** with 11 genes, four fonts, custom ink/accent and hover
  distortion. Freeze a frame, switch renderers with `1`–`5`, or enter focus mode.
- **Preserve alternatives** with Fork, named/random Mutation and two-parent
  Breed. Revisit committed nodes, compare them, rename them, re-parent them or
  remove descendants. Undo/Redo keeps up to 60 snapshots.
- **Resume an experiment** from local autosave. The versioned document preserves
  the graph and current draft; the same validator protects local and cloud
  restores. GitHub sign-in enables an optional per-user cloud gallery.
- **Export a still or animation**, copy an animated embed, or share the current
  glyph and its animation phase. Share links open a frozen draft and omit lineage.

## Export contract

| Output | Size / duration | Background and behavior |
| --- | --- | --- |
| PNG | 512, 1024 or 2048 px square | Transparent by default; optional theme background |
| JPG | Same sizes | Always opaque, using the theme background |
| GIF | 360 px square, 18 frames, 1.08 seconds | Opaque, 32-color palette derived from the selected colors |
| Video | 512 px square, 3 seconds, 30 fps capture target | WebM when supported; MP4 or GIF fallback is reported |
| Embed | Self-contained Canvas script | Simplified renderer with Instrument Serif; external font CSS |
| Share link | Settings and animation phase in the URL hash | Opens in this lab; no server-side public document |

Still exports use the selected font and palette, exclude transient hover warp,
and name files with their actual pixel size. Rendering is sampled at the output
resolution, so a larger export is not a pixel-for-pixel upscale of the preview.

## Engineering evidence

The [technical breakdown](docs/technical-breakdown.md) follows an experiment
through the draft, lineage graph, saved document and exported file. It explains
the tradeoffs and regression fixes, including a GIF LZW code-width bug caught
by an independent decoder.

- [Pure glyph model](src/glyph-core.ts): bounded genes, mutation, blending and ancestry traversal.
- [Document boundary](src/lab-document.ts): schema compatibility, normalization and graph validation.
- [Application](src/App.tsx): canvas lifecycle, history, persistence, cloud write queue and export.
- [Worker](worker/index.ts): static assets, GitHub OAuth and per-user KV storage.
- [Regression tests](src/App.test.tsx): lifecycle persistence, immediate Undo, draft ancestry, cloud races and export contracts.

The visual starting point was the imported “Generative Glyphs · Hybrid” design.
This repository implements its interactions, rendering, persistence and export
in React and TypeScript. Known limits and follow-up decisions are documented
in the breakdown.

## Run and verify

```bash
npm ci
npm run dev

npm test
npm run build
npx wrangler deploy --dry-run
```

Stack: React 19, TypeScript, Vite, Canvas 2D and Vitest; Cloudflare Worker + KV
for optional authentication and sync. No runtime UI component library is used.
`npm run dev` runs the local lab without the Worker; cloud features require the
Worker environment.

## Deploy

`wrangler.toml` serves `dist` and routes `/auth/*` and `/api/*` to the Worker.
GitHub OAuth requires the configured client ID and a `GITHUB_CLIENT_SECRET`
secret; gallery documents and sessions use the `GG_KV` binding.

```bash
npm run deploy
```

For Cloudflare Workers Builds, use `npm run build` as the build command and
`npx wrangler deploy` as the deploy command.
