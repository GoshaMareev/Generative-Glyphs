export const EXPORT_SIZES: Record<string, number> = { "512": 512, "1k": 1024, "2k": 2048, "4k": 4096 };

export function exportFilename(seed: string, format: string, resolution: string): string {
  const size = EXPORT_SIZES[resolution] || 2048;
  return `glyph-${seed}${format === "png" || format === "jpg" ? `-${size}px` : ""}.${format}`;
}
