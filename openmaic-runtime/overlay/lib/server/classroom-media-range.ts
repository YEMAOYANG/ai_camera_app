/** One byte range only. Unsupported/malformed ranges fall back to the full representation. */
export type ClassroomMediaRange =
  | { kind: 'full' }
  | { kind: 'partial'; start: number; end: number }
  | { kind: 'unsatisfiable' };

export function parseClassroomMediaRange(header: string | null, size: number): ClassroomMediaRange {
  if (!Number.isSafeInteger(size) || size < 0) {
    throw new RangeError('Invalid media byte size');
  }
  if (header === null) return { kind: 'full' };
  // Multipart responses are deliberately unsupported. HTTP permits ignoring a
  // malformed or unsupported Range rather than serving an incorrect fragment.
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return { kind: 'full' };
  if (size === 0) return { kind: 'unsatisfiable' };

  const length = BigInt(size);
  if (!match[1]) {
    const suffix = BigInt(match[2]);
    if (suffix === BigInt(0)) return { kind: 'unsatisfiable' };
    return {
      kind: 'partial',
      start: suffix >= length ? 0 : Number(length - suffix),
      end: size - 1,
    };
  }
  const start = BigInt(match[1]);
  const end = match[2] ? BigInt(match[2]) : length - BigInt(1);
  if (start >= length || end < start) return { kind: 'unsatisfiable' };
  return {
    kind: 'partial',
    start: Number(start),
    end: Number(end >= length ? length - BigInt(1) : end),
  };
}
