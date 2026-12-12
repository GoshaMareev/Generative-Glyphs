import { strToU8, zipSync } from "fflate";
import { letter, sheetLayout } from "../engine/alphabet";
import { paint, type Mask } from "../engine/geometry";
import { input } from "../engine/renderer";
import { paths, svg } from "../export/svg";
import type { LabDocument } from "../lab-document";
import { THEMES } from "../glyph-core";
export type Job = { doc: LabDocument; format: "png" | "svg" | "zip"; time: number; missing: string[] };
const files: Record<string, Uint8Array> = {};
const tile = new OffscreenCanvas(512, 512);
let sheet: OffscreenCanvas;
const groups: string[] = [];
let job: Job;
const png = async (canvas: OffscreenCanvas) =>
  new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
self.onmessage = async ({ data }: { data: { job?: Job; index: number; mask: Mask } }) => {
  try {
    const { mask, index } = data;
    if (data.job) job = data.job;
    const { doc, format, time, missing } = job;
    const a = doc.alphabet,
      chars = [...a.chars],
      char = chars[index];
    const { width, height, columns, tile: size, gap, side } = sheetLayout(a);
    const bg = a.background ? THEMES[doc.theme].bg : null;
    const x = (index % columns) * side + gap / 2,
      y = Math.floor(index / columns) * side + gap / 2;
    const frame = letter(input(doc), mask, time, a.overrides[char]);
    const name = "U+" + char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0");
    if (format !== "png") {
      const body = paths(frame);
      if (format === "zip") files["svg/" + name + ".svg"] = strToU8(svg(body, bg));
      groups.push(
        '<svg x="' +
          x +
          '" y="' +
          y +
          '" width="' +
          size +
          '" height="' +
          size +
          '" viewBox="0 0 1024 1024" overflow="hidden">' +
          body +
          "</svg>",
      );
    }
    if (format !== "svg") {
      if (!index) {
        sheet = new OffscreenCanvas(width, height);
        if (bg) {
          const ctx = sheet.getContext("2d")!;
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, width, height);
        }
      }
      paint(tile.getContext("2d")!, frame, 512, bg);
      sheet.getContext("2d")!.drawImage(tile, x, y, size, size);
      if (format === "zip") files["png/" + name + ".png"] = await png(tile);
    }
    if (index + 1 < chars.length) {
      postMessage({ next: index + 1 });
      return;
    }
    if (format !== "svg") files["sheet.png"] = await png(sheet);
    if (format !== "png") files["sheet.svg"] = strToU8(svg(groups.join(""), bg, width, height));
    files["manifest.json"] = strToU8(
      JSON.stringify(
        {
          version: 1,
          settings: a,
          style: input(doc),
          font: doc.font,
          time,
          missing,
          characters: chars.map((char) => ({
            char,
            code: "U+" + char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0"),
          })),
        },
        null,
        2,
      ),
    );
    const bytes = format === "zip" ? zipSync(files, { level: 1 }) : files["sheet." + format];
    postMessage({ bytes }, { transfer: [bytes.buffer] });
  } catch {
    postMessage({ error: true });
  }
};
