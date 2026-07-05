# Generative Glyphs — Hybrid Type Lab

A live typography lab where letterforms grow from an animated noise field, branch
like git (mutate · fork · breed), re-render across five styles, and export as a
still, an animation, an embed snippet, or a share link.

The UI is a faithful implementation of the
["Generative Glyphs · Hybrid"](https://claude.ai/design) design, ported to a real
React + TypeScript + Vite app driven entirely by a `<canvas>` engine.

## Features

- **Live stage** — the active glyph is grown from a value-noise flow field over a
  font mask; hover the stage to warp it in real time.
- **Five renderers** — Dots, Scanline, Ribbon, Contour, Hatch (keys `1`–`5`).
- **Genome** — 11 genes across Genome / Noise / Shape / Motion / Palette sections,
  editable live.
- **Lineage tree** — Mutate / Fork / Breed commit new nodes; drag to re-parent,
  double-click to rename, delete branches, undo/redo, and diff two nodes.
- **Gallery** — preset library filtered by render mode.
- **Export** — PNG / JPG (up to 2K), animated GIF (hand-rolled LZW encoder) and
  WebM/MP4 (`MediaRecorder`), a zero-dependency live embed snippet, and a share
  link that reopens the exact glyph.
- **Light / dark theme**, custom Ink/Accent palette, focus mode, onboarding.
- **Local persistence** via `localStorage` (`generative-glyphs.hybrid.v1`).

## Stack

- React 19 + TypeScript, bundled with Vite 7.
- Zero runtime UI dependencies — one Canvas 2D engine, inline-styled from the
  design's own tokens.
- Pure, DOM-free core (`src/glyph-core.ts`) unit-tested with Vitest.

## Run

```bash
npm install
npm run dev
```

## Verify

```bash
npm test        # pure-core unit tests
npm run build   # tsc + vite production build
```

## Deploy (Cloudflare)

Deployed as an assets-only Cloudflare Worker (config in `wrangler.toml`) bound to
the custom domain **https://glyphs.mareevapps.com**.

```bash
npm run deploy  # npm run build && wrangler deploy
```

For continuous deploys, connect this GitHub repo in the Cloudflare dashboard
(**Workers & Pages → Workers Builds**); the build command is `npm run build` and
the deploy command is `npx wrangler deploy`.
