import { readParentProjection } from './projected_browser_input.mjs';

export const studentMinimumViewport = [640, 360];
// .textbook-classroom-frame on an ordinary Student Web course at <=640px.
export const studentMinimumHeaderHeight = 60;
const classroomFrameClass = 'textbook-classroom-frame';

function readVisibleRect(element, options) {
  if (!element.isConnected || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
  const rect = element.getBoundingClientRect();
  const { left, top, width, height } = options?.box ?? rect;
  if (width <= 0 || height <= 0) return null;
  const [x, y, w, h] = options?.region ?? [0, 0, 1, 1];
  const bounds = { left: left + x * width, top: top + y * height, width: w * width, height: h * height };
  let visibleLeft = Math.max(0, bounds.left);
  let visibleTop = Math.max(0, bounds.top);
  let visibleRight = Math.min(innerWidth, bounds.left + bounds.width);
  let visibleBottom = Math.min(innerHeight, bounds.top + bounds.height);
  for (let node = element; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.rotate !== 'none' || style.perspective !== 'none' || style.clipPath !== 'none') return null;
    if (style.scale && style.scale !== 'none') {
      const factors = style.scale.split(/\s+/).map(Number);
      if (factors.length > 2 || factors.some(factor => !Number.isFinite(factor) || factor <= 0)) return null;
    }
    if (style.transform !== 'none') {
      const matrix = new DOMMatrixReadOnly(style.transform);
      if (!matrix.is2D || matrix.a <= 0 || matrix.d <= 0 ||
          Math.abs(matrix.b) > 1e-6 || Math.abs(matrix.c) > 1e-6) return null;
    }
    if (node === element || (style.overflowX === 'visible' && style.overflowY === 'visible')) continue;
    const parent = node.getBoundingClientRect();
    const scaleX = node.offsetWidth > 0 ? parent.width / node.offsetWidth : 1;
    const scaleY = node.offsetHeight > 0 ? parent.height / node.offsetHeight : 1;
    const parentLeft = parent.left + node.clientLeft * scaleX;
    const parentTop = parent.top + node.clientTop * scaleY;
    if (style.overflowX !== 'visible') {
      visibleLeft = Math.max(visibleLeft, parentLeft);
      visibleRight = Math.min(visibleRight, parentLeft + node.clientWidth * scaleX);
    }
    if (style.overflowY !== 'visible') {
      visibleTop = Math.max(visibleTop, parentTop);
      visibleBottom = Math.min(visibleBottom, parentTop + node.clientHeight * scaleY);
    }
  }
  return {
    bounds,
    visible: { left: visibleLeft, top: visibleTop, width: Math.max(0, visibleRight - visibleLeft),
      height: Math.max(0, visibleBottom - visibleTop) },
    ...(element instanceof HTMLCanvasElement ? { backingPixels: [element.width, element.height] } : {}),
  };
}

function intersect(rect, clip) {
  const left = Math.max(rect.left, clip.left);
  const top = Math.max(rect.top, clip.top);
  return { left, top, width: Math.max(0, Math.min(rect.left + rect.width, clip.left + clip.width) - left),
    height: Math.max(0, Math.min(rect.top + rect.height, clip.top + clip.height) - top) };
}

function toParent(rect, layer) {
  const { childViewport: [width, height], contentBox } = layer;
  const dx = contentBox.width / width;
  const dy = contentBox.height / height;
  return { left: contentBox.left + rect.left * dx, top: contentBox.top + rect.top * dy,
    width: rect.width * dx, height: rect.height * dy };
}

async function frameLayers(page, from) {
  const layers = [];
  let frame = from;
  let view = await frame.evaluate(() => [innerWidth, innerHeight]);
  while (frame !== page.mainFrame()) {
    const parent = frame.parentFrame();
    if (!parent) throw new Error('invalid_frame_chain');
    const owner = await frame.frameElement();
    try {
      const projection = await owner.evaluate(readParentProjection,
        { viewport: { width: view[0], height: view[1] }, measureOnly: true });
      if (!projection) throw new Error('unsupported_frame_projection');
      const rect = await owner.evaluate(readVisibleRect, { box: projection.contentBox });
      if (!rect) throw new Error('frame_not_visible');
      const classroomIframe = await owner.evaluate((node, name) => node.classList.contains(name), classroomFrameClass);
      layers.push({ childViewport: view, contentBox: projection.contentBox, visibleContentBox: rect.visible,
        classroomIframe });
      view = [projection.viewport.width, projection.viewport.height];
      frame = parent;
    } finally {
      await owner.dispose();
    }
  }
  return { outerViewport: view, frames: layers };
}

function projectLeaf(rect, frames) {
  let bounds = rect.bounds;
  let visible = rect.visible;
  for (const layer of frames) {
    bounds = toParent(bounds, layer);
    visible = intersect(toParent(visible, layer), layer.visibleContentBox);
  }
  return { bounds, visible, ...(rect.backingPixels ? { backingPixels: rect.backingPixels } : {}) };
}

export async function measureVisibleElement(locator, frames, region) {
  if (await locator.count() !== 1) throw new Error('visual_target_not_unique');
  const rect = await locator.evaluate(readVisibleRect, { region });
  if (!rect) throw new Error('visual_target_not_visible');
  return projectLeaf(rect, frames);
}

function samplePoints(rect) {
  if (rect.width <= 0 || rect.height <= 0) return [];
  const insetX = Math.min(1, rect.width / 4), insetY = Math.min(1, rect.height / 4);
  // Mid-edge samples catch outer overlays without rejecting the intentionally
  // rounded corners of ordinary mobile controls.
  return [[.5, .5], [.25, .25], [.75, .25], [.25, .75], [.75, .75]]
    .map(([x, y]) => ({ x: rect.left + x * rect.width, y: rect.top + y * rect.height }))
    .concat([{ x: rect.left + insetX, y: rect.top + rect.height / 2 },
      { x: rect.left + rect.width - insetX, y: rect.top + rect.height / 2 },
      { x: rect.left + rect.width / 2, y: rect.top + insetY },
      { x: rect.left + rect.width / 2, y: rect.top + rect.height - insetY }]);
}

function pointToLeaf(point, frames) {
  let result = { ...point };
  for (const layer of [...frames].reverse()) {
    result = {
      x: (result.x - layer.contentBox.left) * layer.childViewport[0] / layer.contentBox.width,
      y: (result.y - layer.contentBox.top) * layer.childViewport[1] / layer.contentBox.height,
    };
  }
  return result;
}

// A leaf-only hit cannot see a clip or overlay outside that iframe. Test the
// measured visible rectangle in every owning document, including the outer page.
export async function measureStudentTarget(page, frame, locator, frames, region, { hitLeaf = true } = {}) {
  const measured = await measureVisibleElement(locator, frames, region);
  const points = samplePoints(measured.visible);
  const leafPoints = points.map(point => pointToLeaf(point, frames));
  const hits = hitLeaf ? await locator.evaluate((element, points) => points.map(point =>
    !element.matches(':disabled, [aria-disabled="true"]')
      && element.contains(document.elementFromPoint(point.x, point.y))), leafPoints) : points.map(() => true);
  let current = frame;
  let projected = leafPoints;
  for (const layer of frames) {
    const owner = await current.frameElement();
    try {
      projected = projected.map(point => ({
        x: layer.contentBox.left + point.x * layer.contentBox.width / layer.childViewport[0],
        y: layer.contentBox.top + point.y * layer.contentBox.height / layer.childViewport[1],
      }));
      const parentHits = await owner.evaluate((element, points) => points.map(point =>
        document.elementFromPoint(point.x, point.y) === element), projected);
      parentHits.forEach((hit, index) => { hits[index] &&= hit; });
      current = current.parentFrame();
    } finally {
      await owner.dispose();
    }
  }
  if (current !== page.mainFrame()) throw new Error('invalid_target_frame_chain');
  return { ...measured, samplePoints: points, samplePointsHit: hits.length > 0 && hits.every(Boolean) };
}

export async function measureStudentMinimum(page, classroom, game) {
  const result = { mode: 'private-student-web-equivalent', passed: false };
  try {
    if (classroom === page.mainFrame() || game.parentFrame() !== classroom || classroom.parentFrame() !== page.mainFrame()) {
      throw new Error('profile_missing_nested');
    }
    const { outerViewport, frames } = await frameLayers(page, game);
    Object.assign(result, { outerViewport, frames });
    const expectedHeight = studentMinimumViewport[1] - studentMinimumHeaderHeight;
    const [width, height] = outerViewport;
    const native = frames[1];
    if (frames.length !== 2 || width !== studentMinimumViewport[0] || height !== studentMinimumViewport[1] ||
        !native.classroomIframe || native.childViewport[0] !== width || native.childViewport[1] !== expectedHeight ||
        Math.abs(native.contentBox.left) > .5 || Math.abs(native.contentBox.top - studentMinimumHeaderHeight) > .5 ||
        Math.abs(native.contentBox.width - width) > .5 || Math.abs(native.contentBox.height - expectedHeight) > .5 ||
        Math.abs(native.visibleContentBox.width - width) > .5 || Math.abs(native.visibleContentBox.height - expectedHeight) > .5) {
      throw new Error('profile_native_viewport_mismatch');
    }
    const chat = classroom.locator('[data-mira-short-game-chat]');
    if (await chat.count() !== 1) throw new Error('profile_chat_not_open');
    try {
      result.chat = await measureStudentTarget(page, classroom, chat, [native]);
    } catch {
      throw new Error('profile_chat_not_open');
    }
    const { bounds, visible, samplePointsHit } = result.chat;
    if (visible.width < 44 || visible.height < 44 || !samplePointsHit ||
        Math.abs(visible.width - bounds.width) > .5 || Math.abs(visible.height - bounds.height) > .5) {
      throw new Error('profile_chat_not_open');
    }
    result.gameFrame = projectLeaf({ bounds: frames[0].contentBox, visible: frames[0].visibleContentBox }, [native]);
    result.canvas = await measureVisibleElement(game.locator('#gm'), frames);
    if (result.canvas.visible.width <= 0 || result.canvas.visible.height <= 0) throw new Error('profile_board_not_visible');
    const board = await measureStudentTarget(page, game, game.locator('#gm'), frames, undefined, { hitLeaf: false });
    result.boardParentHit = { samplePoints: board.samplePoints, samplePointsHit: board.samplePointsHit };
    if (!board.samplePointsHit) throw new Error('profile_board_obscured');
    result.passed = true;
  } catch (error) {
    result.error = error.message.split('\n')[0];
  }
  return result;
}
