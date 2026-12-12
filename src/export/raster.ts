export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
export function pixels(canvas: HTMLCanvasElement) {
  return new Promise<Uint8Array>((ok, fail) =>
    canvas.toBlob((blob) => {
      if (!blob) return fail(Error("Image encoding failed"));
      blob.arrayBuffer().then((b) => ok(new Uint8Array(b)), fail);
    }),
  );
}
