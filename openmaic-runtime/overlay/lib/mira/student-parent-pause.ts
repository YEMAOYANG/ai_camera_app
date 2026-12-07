/** Same configured Student Web origin and fixed loopback aliases as the gateway CSP. */
function privateHttpOrigin(url: URL): boolean {
  if (url.protocol !== 'http:' || url.username || url.password) return false;
  const hostname = url.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname === '[::1]') return true;
  if (hostname.startsWith('[fc') || hostname.startsWith('[fd')) return true;
  const octets = hostname.split('.').map(Number);
  if (octets.length !== 4 || octets.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return octets[0] === 10 || octets[0] === 127 || octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31
    || octets[0] === 192 && octets[1] === 168;
}

export function studentParentOrigins(configured: string, localLan: boolean, runtimeOrigin = configured): string[] {
  try {
    const url = new URL(configured);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return [];
    const origins = new Set([url.origin]);
    if (localLan && privateHttpOrigin(url) && privateHttpOrigin(new URL(runtimeOrigin))) {
      for (const hostname of ['localhost', '127.0.0.1']) {
        const alias = new URL(url); alias.hostname = hostname; origins.add(alias.origin);
      }
    }
    return [...origins];
  } catch { return []; }
}

export function isStudentParentPause(event: MessageEvent, parent: Window, self: Window, origins: readonly string[]): boolean {
  return parent !== self && event.source === parent && origins.includes(event.origin)
    && event.data !== null && typeof event.data === 'object'
    && Object.keys(event.data).length === 1 && event.data.type === 'mira.textbook.pause';
}
