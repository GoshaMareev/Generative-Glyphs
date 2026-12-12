import { initialNodes } from "../glyph-core";
import {
  normalizeDocument,
  parseDocument,
  parseSharedGlyph,
  SAVE_KEY,
  type LabDocument,
} from "../lab-document";
export function documentOf(s: LabDocument): LabDocument {
  const {
    nodes,
    activeId,
    mateId,
    char,
    mode,
    params,
    mut,
    theme,
    palette,
    font,
    seed,
    duration,
    loop,
    locks,
    timeline,
    timings,
    pingPong,
    fixed,
    alphabet,
  } = s;
  return {
    schemaVersion: 2,
    nodes,
    activeId,
    mateId,
    char,
    mode,
    params,
    mut,
    theme,
    palette,
    font,
    seed,
    duration,
    loop,
    locks,
    timeline,
    timings,
    pingPong,
    fixed,
    alphabet,
  };
}
export const serialized = (d: LabDocument) => JSON.stringify(documentOf(d));
export function readLocal(key = SAVE_KEY) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function start(key = SAVE_KEY) {
  const raw = readLocal(key),
    saved = parseDocument(raw);
  const initial = saved || normalizeDocument({ nodes: initialNodes() })!;
  const hash = window.location.hash.match(/[#&]g=([^&]+)/);
  const share = hash ? parseSharedGlyph(hash[1]) : null;
  return { raw, initial, share, invalid: !!raw && !saved };
}
export function shareUrl(d: LabDocument, t: number) {
  const { char: c, params: p, mode: m, theme: th, palette: pal, font: f, seed, duration, loop, locks } = d;
  return (
    location.origin +
    location.pathname +
    "#g=" +
    encodeURIComponent(JSON.stringify({ c, p, m, th, pal, f, t, seed, duration, loop, locks }))
  );
}
