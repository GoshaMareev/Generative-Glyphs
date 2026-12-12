# Generative Glyphs · Type Lab 1.2

A browser studio for exploring a letterform, breeding variants and exporting artwork or an entire alphabet. Start with a glyph, lock a few parameters, then save two variations and mix them. Rendering and file generation run locally.

[Studio](https://glyphs.mareevapps.com) · [Руководство](docs/guide.md) · [Архитектура](docs/technical-breakdown.md) · [Deployment](docs/deployment.md) · [Changelog](CHANGELOG.md)

![Lab with a dot field, contextual parameter controls and a two-parent lineage](docs/images/workspace.png)

## Try it

1. Choose Dots, Scanline, Ribbon, Contour or Hatch. Type up to six Unicode code points. Hover to warp the live preview. Double-click a slider to reset it.
2. Lock a value and open **Variations**. Choose a 3 × 3 or 4 × 4 grid. Select two entries and save. Adjust Mix and use **Breed**. The diamond on a node selects a different mate.
3. Star a node to keep it in Gallery. Change its name or color, zoom, pan or drag to re-parent. **Timeline** interpolates parameters between saved nodes sharing the current text, mode and typeface.
4. Use **Project → Open JSON** to try [a four-keyframe ampersand](docs/examples/ampersand.json) or [a bilingual specimen](docs/examples/serif-series.json). Confirming an import downloads the current project as a backup before replacement.
5. Open **Alphabet**, choose Noto Serif Variable for full Latin and Russian coverage, adjust individual characters and download the complete ZIP.

![Alphabet workspace with the Noto Serif example](docs/images/alphabet.png)

## My Projects

Open **My Projects** under the studio name. Guest projects stay in this browser. Sign in with Google or GitHub for a cloud library and select the copy checkbox to bring your current guest project along. To use both providers for one library, connect the second provider from **Account settings** before using it separately. The settings menu also downloads a ZIP containing your profile and project JSON files. Uploaded fonts remain local.

## Admin Panel

Administrators can open **Admin Panel** from the avatar menu or visit `/admin`. The panel shows aggregated activity, project and export counts, account moderation, error summaries and an audit log. It does not expose the contents of other users’ projects. Guests do not send analytics events. See [deployment](docs/deployment.md) for roles and migrations.

## Output

| Format | Details |
| --- | --- |
| PNG / JPG | 512, 1024 or 2048 px. PNG supports transparency. JPG always has a background. |
| SVG | Vector circles and polylines in a 1024-unit square, independent of fonts |
| GIF | 360 px, 20 fps, 32 colors, opaque, 1–8 s |
| Video | 512 px at a target 30 fps for 1–8 s. WebM, MP4 or GIF according to browser support |
| PNG ZIP | 24 fps at the selected resolution for 1–8 s |
| Embed | Standalone animated Canvas snippet with a glyph mask and the shared renderer |
| Share link | One frozen frame with editable settings on import. No history or font file. |
| Alphabet ZIP | One SVG and one 512 px PNG per glyph, two sheets and a JSON manifest |

The stage and downloads share geometry. Hover is transient. Raster antialiasing and font masks vary by browser. Use Freeze for a specific composition. Uploaded fonts stay in IndexedDB and must be reconnected by file on a new device. The six built-in choices include two on-demand Fontshare families.

## Development

Use Node 24 and npm. Run the following from a clean checkout.

```sh
npm ci
npx playwright install
npm run dev
```

The Vite server runs the local studio. Run `npm run dev:worker` for the built SPA and a local Worker with its own KV and D1. Run `npx wrangler d1 migrations apply DB --local -c wrangler.dev.jsonc` before using local sign-in. OAuth is optional.

```sh
npm test
npm run build
npm run test:e2e
npm run check
```

The last command includes lint, formatting, type checking, unit and browser tests, the production build and a Wrangler dry run. See [deployment](docs/deployment.md) before enabling automatic publishing.
