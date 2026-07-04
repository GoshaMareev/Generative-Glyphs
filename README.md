# Generative Glyphs

A live typography lab where letterforms grow, mutate, fork, and breed from
deterministic noise fields. Each glyph is stored as a small reproducible genome:
character, seed, noise, shape, motion, palette, constraints, and lineage.

## Run

```bash
npm install
npm run dev
```

## Verify

```bash
npm test
npm run build
```

## Prototype Scope

- React + TypeScript UI with a central live glyph stage.
- Canvas mask + WebGL2 shader renderer with Canvas fallback.
- Seeded genome mutation, forking, breeding, freeze, PNG export.
- Local persistence via `localStorage` under `generative-glyphs.lab.v1`.
- Toolcraft-inspired output model from `Pixel-point`: setup controls, semantic
  control sections, background include/color, image format/resolution export,
  and product acceptance/performance metadata.

SVG export, a backend, and full font editing are intentionally out of scope for
this first prototype.
