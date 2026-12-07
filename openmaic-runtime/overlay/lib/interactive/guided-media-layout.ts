import { parse, type DefaultTreeAdapterTypes } from 'parse5';

import { mapEmbeddedActivityDocument } from '@/lib/mira/activity-checkpoint-adapters';

type Element = DefaultTreeAdapterTypes.Element;

/** Identify the actual guided activity even when assets use the exact Gateway wrapper. */
export function isGuidedMediaActivity(html?: string): boolean {
  if (!html?.includes('data-guided-media-activity')) return false;
  let page = html;
  for (let depth = 0; depth < 4; depth++) {
    let inner: string | undefined;
    mapEmbeddedActivityDocument(page, value => { inner = value; return value; });
    if (inner === undefined) break;
    page = inner;
  }
  const has = (node: Element, attribute: string) => node.attrs.some(attr => attr.name === attribute);
  const children = (node: DefaultTreeAdapterTypes.ParentNode) => node.childNodes.filter(
    (child): child is Element => 'tagName' in child && child.tagName !== 'template',
  );
  const element = children(parse(page, { scriptingEnabled: true })).find(node => node.tagName === 'html');
  const body = element && children(element).find(node => node.tagName === 'body');
  if (!body) return false;
  const roots: Element[] = [];
  const visit = (node: Element) => {
    if (has(node, 'data-guided-media-activity')) roots.push(node);
    children(node).forEach(visit);
  };
  visit(body);
  if (roots.length !== 1) return false;
  const controls = children(roots[0]);
  return controls.filter(node => node.tagName === 'button' && has(node, 'data-media-trigger')).length === 1
    && controls.filter(node => (node.tagName === 'audio' || node.tagName === 'video')
      && has(node, 'data-guided-media')).length === 1
    && controls.filter(node => has(node, 'data-media-gesture')).length <= 1;
}

/** Serialized into the widget using the existing trusted classroom scale listener. */
export function installGuidedTouchLayout(controlSize: number) {
  let outerScale = 0;
  type Box = { x: number; y: number; w: number; h: number };
  const overlap = (a: Box, b: Box) =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const update = () => {
    if (outerScale <= 0) return;
    const roots = document.querySelectorAll<HTMLElement>('[data-guided-media-activity]');
    if (roots.length !== 1) return;
    const root = roots[0];
    root.removeAttribute('data-mira-guided-touch-layout');
    const triggers = root.querySelectorAll<HTMLButtonElement>(':scope > button[data-media-trigger]');
    const gestures = root.querySelectorAll<HTMLElement>(':scope > [data-media-gesture]');
    const media = root.querySelectorAll(':scope > audio[data-guided-media], :scope > video[data-guided-media]');
    if (triggers.length !== 1 || gestures.length > 1 || media.length !== 1) return;
    const controls = gestures[0] ? [gestures[0], triggers[0]] : [triggers[0]];
    if (controls.some(node => !node.getClientRects().length)) return;
    const box = root.getBoundingClientRect(), width = root.offsetWidth, height = root.offsetHeight;
    const inner = Math.min(box.width / width, box.height / height);
    const scale = inner * outerScale;
    if (!Number.isFinite(scale) || scale <= 0) return;
    if (controls.every(node => {
      const original = node.getBoundingClientRect();
      return Math.min(original.width, original.height) * outerScale >= controlSize;
    })) return;
    const target = Math.ceil(controlSize / scale), edge = Math.ceil(4 / scale);
    if (width < target + 2 * edge || height < target + 2 * edge) return;
    const label = document.getElementById(root.getAttribute('aria-labelledby') ?? '');
    const protectedNodes = [...root.querySelectorAll<HTMLElement>('img[alt]:not([alt=""])')];
    if (label && root.contains(label)) protectedNodes.push(label);
    const occupied = protectedNodes.map(node => {
      const rect = node.getBoundingClientRect();
      return { x: (rect.left - box.left) / inner, y: (rect.top - box.top) / inner,
        w: rect.width / inner, h: rect.height / inner };
    }).filter(rect => rect.w > 0 && rect.h > 0);
    const placements: Box[] = [];
    for (const side of gestures[0] ? [-1, 1] : [1]) {
      const xs = [edge, width - edge - target, Math.round((width - target) / 2)];
      if (side > 0) [xs[0], xs[1]] = [xs[1], xs[0]];
      const ys = [height - edge - target, Math.round((height - target) / 2), edge];
      const candidate = xs.flatMap(x => ys.map(y => ({ x, y, w: target, h: target })))
        .find(rect => occupied.every(other => !overlap(rect, other)));
      if (!candidate) return;
      placements.push(candidate);
      occupied.push({ x: candidate.x - edge, y: candidate.y - edge, w: target + 2 * edge, h: target + 2 * edge });
    }
    controls.forEach((node, index) => {
      node.style.setProperty('--mira-guided-touch-left', placements[index].x + 'px');
      node.style.setProperty('--mira-guided-touch-top', placements[index].y + 'px');
    });
    root.style.setProperty('--mira-guided-touch-size', target + 'px');
    root.setAttribute('data-mira-guided-touch-layout', '');
  };
  window.addEventListener('resize', update);
  document.addEventListener('DOMContentLoaded', update, { once: true });
  return (scale: number) => { outerScale = scale; update(); };
}
