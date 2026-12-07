import sharp from 'sharp';

export type NumericResetCapture = {
  png: Buffer;
  svg: string | null;
  rect: { x: number; y: number; width: number; height: number };
  feedback: string;
  numeric: unknown;
};

/** Only an independently verified numeric reset may use this bounded AA check. */
export async function sameNumericResetVisual(a: NumericResetCapture, b: NumericResetCapture): Promise<boolean> {
  if (!a.svg || a.svg !== b.svg || a.feedback !== b.feedback ||
      JSON.stringify(a.rect) !== JSON.stringify(b.rect) ||
      !a.numeric || JSON.stringify(a.numeric) !== JSON.stringify(b.numeric)) return false;
  try {
    const [left, right] = await Promise.all([a.png, b.png].map(png =>
      sharp(png, { limitInputPixels: 4_000_000 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
    const { width, height, channels } = left.info;
    if (channels !== 4 || right.info.channels !== 4 || width !== right.info.width || height !== right.info.height) return false;
    const limit = Math.min(64, Math.floor(width * height * 0.0005));
    let changed = 0;
    for (let pixel = 0; pixel < width * height; pixel++) {
      const offset = pixel * 4;
      if (left.data[offset + 3] !== right.data[offset + 3]) return false;
      const delta = [0, 1, 2].map(channel => Math.abs(left.data[offset + channel] - right.data[offset + channel]));
      if (delta.some(value => value > 1)) return false;
      if (delta.every(value => value === 0)) continue;
      if (++changed > limit) return false;
      const x = pixel % width, y = Math.floor(pixel / width);
      const neighbors = [x > 0 ? pixel - 1 : -1, x + 1 < width ? pixel + 1 : -1,
        y > 0 ? pixel - width : -1, y + 1 < height ? pixel + width : -1];
      const edge = neighbors.some(neighbor => neighbor >= 0 && [0, 1, 2].some(channel =>
        Math.abs(left.data[offset + channel] - left.data[neighbor * 4 + channel]) >= 8));
      if (!edge) return false;
    }
    return true;
  } catch { return false; }
}
