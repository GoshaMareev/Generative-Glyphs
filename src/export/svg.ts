import type { RenderFrame } from "../engine/geometry";
export function paths(frame: RenderFrame) {
  return (
    '<g stroke-linecap="round" stroke-linejoin="round">' +
    frame
      .map(({ points, size, alpha, color }) => {
        const style = ' opacity="' + alpha.toFixed(3) + '"';
        const p = points.map((n) => Number(n.toFixed(3)));
        return p.length === 2
          ? '<circle cx="' +
              p[0] +
              '" cy="' +
              p[1] +
              '" r="' +
              Number(size.toFixed(3)) +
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
              Number(size.toFixed(3)) +
              '" fill="none"' +
              style +
              "/>";
      })
      .join("") +
    "</g>"
  );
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
