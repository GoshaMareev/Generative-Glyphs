import type { RenderFrame } from "../engine/geometry";
export function paths(frame: RenderFrame) {
  return frame
    .map(({ points, size, alpha, color }) => {
      const style = ' opacity="' + alpha.toFixed(3) + '"';
      const p = points.map((n) => Number(n.toFixed(3)));
      return p.length === 2
        ? '<circle cx="' +
            p[0] +
            '" cy="' +
            p[1] +
            '" r="' +
            size.toFixed(3) +
            '" fill="' +
            color +
            '"' +
            style +
            "/>"
        : '<polyline points="' +
            p.join(" ") +
            '" stroke="' +
            color +
            '" stroke-width="' +
            size.toFixed(3) +
            '" stroke-linecap="round" stroke-linejoin="round" fill="none"' +
            style +
            "/>";
    })
    .join("");
}
export function svg(body: string, bg: string | null, w = 1024, h = w) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    w +
    " " +
    h +
    '" width="' +
    w +
    '" height="' +
    h +
    '">' +
    (bg ? '<rect width="100%" height="100%" fill="' + bg + '"/>' : "") +
    body +
    "</svg>"
  );
}
