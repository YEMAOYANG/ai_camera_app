import { execFileSync } from 'node:child_process';
import { assertCriticalVisualPixelCapacity, colorCoreComponent, largeEnough, loadCriticalVisualChecks } from './critical_visual_checks.mjs';

// Decode the approved crop locally. Live target geometry and compositor pixels
// are still checked by the student browser gate.
const decodePng = `
import io, struct, sys
from PIL import Image

with Image.open(io.BytesIO(sys.stdin.buffer.read()), formats=["PNG"]) as image:
    rgba = image.convert("RGBA")
    sys.stdout.buffer.write(struct.pack(">II", *rgba.size))
    sys.stdout.buffer.write(rgba.tobytes())
`;

try {
  const [source, python] = process.argv.slice(2);
  for (const check of await loadCriticalVisualChecks(source)) {
    assertCriticalVisualPixelCapacity(check, { width: 640, height: 360 }, { unknownOrigin: true });
    let decoded;
    try {
      decoded = execFileSync(python, ['-B', '-c', decodePng], {
        input: Buffer.from(check.baselineDataUrl.split(',')[1], 'base64'),
        maxBuffer: 64 * 1024 * 1024,
        timeout: 15000,
        stdio: ['pipe', 'pipe', 'ignore'],
      });
    } catch {
      throw new Error(`critical_visual_baseline_decode_failed: ${check.id}`);
    }
    const feature = colorCoreComponent({
      width: decoded.readUInt32BE(0), height: decoded.readUInt32BE(4), pixels: decoded.subarray(8),
    }, check.colorCore);
    if (!largeEnough(feature, check.minimum)) {
      throw new Error(`critical_visual_baseline_feature_too_small: ${check.id}`);
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
