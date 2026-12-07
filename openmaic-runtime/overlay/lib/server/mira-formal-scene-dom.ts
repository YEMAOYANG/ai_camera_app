import type { FormalInspectionMetrics } from '@/lib/types/formal-scene-inspection';

/** Executed in the isolated browser, including inside its sandboxed iframe. */
export function observeFormalSceneDom(): {
  metrics: FormalInspectionMetrics;
  visibleText: string;
  state: string;
} {
  const root = document.querySelector<HTMLElement>('#formal-scene-root') ?? document.body;
  const bounds = root.getBoundingClientRect();
  const visible = (element: Element) => {
    const r = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  };
  const selector = (element: Element): string => {
    if (element.id) return `#${CSS.escape(element.id)}`;
    const parts: string[] = [];
    let current: Element | null = element;
    while (current && current !== root) {
      const parent: Element | null = current.parentElement;
      if (!parent) break;
      parts.unshift(
        `${current.tagName.toLowerCase()}:nth-child(${Array.from(parent.children).indexOf(current) + 1})`,
      );
      current = parent;
    }
    return `${root.id ? `#${CSS.escape(root.id)}` : 'body'} > ${parts.join(' > ')}`;
  };
  const textOverflow: string[] = [];
  const outsideCanvas: string[] = [];
  const slideLayoutIssues: string[] = [];
  const within = (inner: DOMRect, outer: DOMRect) =>
    inner.left >= outer.left - 2 && inner.top >= outer.top - 2 &&
    inner.right <= outer.right + 2 && inner.bottom <= outer.bottom + 2;
  // Read glyph geometry from the actual renderer, not the auto-height text box.
  // Restrict this to slide siblings: quizzes and interactive HTML have their own
  // layout semantics and may deliberately place labels beside their controls.
  const texts = Array.from(root.querySelectorAll<HTMLElement>(
    '.slide-element .base-element-text, .slide-element .base-element-latex',
  )).filter(visible).map((base) => {
    const wrapper = base.closest<HTMLElement>('.slide-element')!;
    const rects: DOMRect[] = [];
    if (base.matches('.base-element-latex')) {
      const formula = base.querySelector('.katex-html, svg g');
      if (formula && visible(formula)) rects.push(formula.getBoundingClientRect());
    } else {
      const walker = document.createTreeWalker(base, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        if (!node.textContent?.trim() || !node.parentElement || !visible(node.parentElement)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        rects.push(...Array.from(range.getClientRects()).filter(r => r.width > 1 && r.height > 1));
      }
    }
    return { id: wrapper.id, parent: wrapper.parentElement, z: Number(getComputedStyle(wrapper).zIndex),
      box: base.getBoundingClientRect(), rects };
  }).filter(text => text.rects.length);
  const panels = Array.from(root.querySelectorAll<SVGPathElement>(
    '.slide-element .base-element-shape > .rotate-wrapper > .element-content > svg > g > path',
  )).flatMap(shape => {
    const wrapper = shape.closest<HTMLElement>('.slide-element')!;
    const box = shape.getBoundingClientRect();
    const style = getComputedStyle(shape);
    const matrix = shape.getScreenCTM();
    // Only substantial, axis-aligned, opaque solid fills. Thin separators,
    // outlines, translucent highlights and non-rectangular diagrams are not panels.
    if (!visible(shape) || box.width < 60 || box.height < 32 || !matrix ||
      Math.abs(matrix.b) > 0.001 || Math.abs(matrix.c) > 0.001 ||
      !/^rgb\(/.test(style.fill) || Number(style.fillOpacity) < 0.98) return [];
    let opacity = 1;
    for (let element: Element | null = shape; element && element !== root; element = element.parentElement)
      opacity *= Number(getComputedStyle(element).opacity);
    if (opacity < 0.98) return [];
    const inverse = matrix.inverse();
    if (![0.05, 0.5, 0.95].every(x => [0.05, 0.5, 0.95].every(y =>
      shape.isPointInFill(new DOMPoint(box.left + box.width * x, box.top + box.height * y)
        .matrixTransform(inverse))))) return [];
    return [{ id: wrapper.id, parent: wrapper.parentElement,
      z: Number(getComputedStyle(wrapper).zIndex), box }];
  });
  for (const panel of panels) {
    const siblings = texts.filter(text => text.parent === panel.parent);
    // Infer containment only when another complete text/formula already anchors
    // this panel and the suspect box starts inside it. Unattached captions or
    // deliberate overlapping decorative shapes are not assigned to a panel.
    const anchored = siblings.filter(text => text.z > panel.z &&
      text.rects.every(rect => within(rect, panel.box)));
    for (const text of siblings) {
      if (panel.z > text.z && text.rects.some(rect => {
        const w = Math.min(rect.right, panel.box.right) - Math.max(rect.left, panel.box.left);
        const h = Math.min(rect.bottom, panel.box.bottom) - Math.max(rect.top, panel.box.top);
        return w > 4 && h > 4 && w * h > rect.width * rect.height * 0.15;
      })) slideLayoutIssues.push(`text_occluded_by_panel:${text.id}:${panel.id}`);
      if (text.z > panel.z && anchored.some(anchor => anchor !== text) &&
        text.box.left >= panel.box.left - 2 && text.box.left < panel.box.right - 2 &&
        text.box.top >= panel.box.top - 2 && text.box.top < panel.box.bottom - 2 &&
        text.box.width <= panel.box.width + 4 &&
        !text.rects.every(rect => within(rect, panel.box)))
        slideLayoutIssues.push(`text_outside_panel:${text.id}:${panel.id}`);
    }
  }
  for (const element of Array.from(root.querySelectorAll<HTMLElement>('.element-content'))) {
    if (!visible(element)) continue;
    const r = element.getBoundingClientRect();
    // Slide element wrappers share the same native canvas parent. Compare to
    // its clipped viewport, not a letterboxed outer screen.
    const canvas = element.closest('.slide-element')?.parentElement?.parentElement;
    const clip = canvas?.getBoundingClientRect() ?? bounds;
    if (
      r.left < clip.left - 2 ||
      r.top < clip.top - 2 ||
      r.right > clip.right + 2 ||
      r.bottom > clip.bottom + 2
    )
      outsideCanvas.push(element.closest('.slide-element')?.id ?? selector(element));
    if (
      element.innerText?.trim() &&
      (element.scrollWidth > element.clientWidth + 2 ||
        element.scrollHeight > element.clientHeight + 2)
    )
      textOverflow.push(element.closest('.slide-element')?.id ?? selector(element));
  }
  // Interactive layout and non-slide cards may scroll vertically by design.
  // Hidden overflow with unreadable text is different from accessible scrolling.
  for (const element of Array.from(root.querySelectorAll<HTMLElement>('p,h1,h2,h3,label,button'))) {
    if (!visible(element) || element.closest('[data-qa-local-nav]')) continue;
    const style = getComputedStyle(element);
    if (
      element.innerText?.trim() &&
      ((style.overflowX === 'hidden' && element.scrollWidth > element.clientWidth + 2) ||
        (style.overflowY === 'hidden' && element.scrollHeight > element.clientHeight + 2))
    )
      textOverflow.push(selector(element));
  }
  const controls = Array.from(
    root.querySelectorAll<HTMLElement>('button,input,select,textarea,[role="button"]'),
  )
    .filter(
      (element) =>
        visible(element) &&
        !element.matches(':disabled') &&
        !element.closest('[data-qa-local-nav]'),
    )
    .slice(0, 60)
    .map((element) => ({
      selector: selector(element),
      tag: element.tagName.toLowerCase(),
      type: element.getAttribute('type') ?? '',
      text: (element.innerText || element.getAttribute('aria-label') || '').slice(0, 120),
    }));
  const failedImages = Array.from(root.querySelectorAll('img'))
    .filter((image) => !image.complete || image.naturalWidth === 0)
    .map((image) => image.getAttribute('src')?.slice(0, 200) ?? '(missing src)');
  const scrollRoot = root === document.body ? document.documentElement : root;
  const visibleText = root.innerText.slice(0, 24000);
  const formState = Array.from(
    root.querySelectorAll<HTMLInputElement>('input,textarea,select'),
  ).map((element) => [element.value, element.checked ?? null]);
  const canvases = Array.from(root.querySelectorAll('canvas'))
    .slice(0, 6)
    .map((canvas) => {
      try {
        return canvas.toDataURL();
      } catch {
        return 'opaque-canvas';
      }
    });
  return {
    metrics: {
      width: bounds.width,
      height: bounds.height,
      horizontalOverflow: Math.max(0, scrollRoot.scrollWidth - scrollRoot.clientWidth),
      verticalOverflow: Math.max(0, scrollRoot.scrollHeight - scrollRoot.clientHeight),
      textOverflow: [...new Set(textOverflow)].slice(0, 60),
      slideLayoutIssues: [...new Set(slideLayoutIssues)].slice(0, 60),
      outsideCanvas: [...new Set(outsideCanvas)].slice(0, 60),
      failedImages: failedImages.slice(0, 60),
      controls,
    },
    visibleText,
    state: JSON.stringify({
      visibleText,
      formState,
      canvases,
      html: root.innerHTML.slice(0, 100000),
    }),
  };
}
