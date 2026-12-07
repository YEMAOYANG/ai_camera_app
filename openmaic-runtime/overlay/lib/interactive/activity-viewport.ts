import { parse, type DefaultTreeAdapterTypes } from 'parse5';

export type ActivityViewportMode = 'fixed' | 'responsive';

export const RESPONSIVE_ACTIVITY_META = 'mira-responsive-activity';
export const LOW_READING_ACTIVITY_PROFILE = 'low-reading-v1';

function isElement(
  node: DefaultTreeAdapterTypes.ChildNode,
): node is DefaultTreeAdapterTypes.Element {
  return !node.nodeName.startsWith('#');
}

/**
 * Only an explicit, unambiguous head meta opts inline HTML into real CSS pixels.
 * Parse inertly: comments, script strings, templates and body markup cannot opt
 * in. This profile selects layout only; it does not certify content or targets.
 * URL-backed and historical activities retain their fixed authoring viewport.
 */
export function activityViewportMode(html?: string): ActivityViewportMode {
  if (!html || !/mira-responsive-activity/i.test(html)) return 'fixed';
  const document = parse(html, { scriptingEnabled: true });
  const htmlElement = document.childNodes.find(
    (node): node is DefaultTreeAdapterTypes.Element => isElement(node) && node.tagName === 'html',
  );
  const head = htmlElement?.childNodes.find(
    (node): node is DefaultTreeAdapterTypes.Element => isElement(node) && node.tagName === 'head',
  );
  const markers = head?.childNodes.filter(
    (node): node is DefaultTreeAdapterTypes.Element =>
      isElement(node) &&
      node.tagName === 'meta' &&
      node.attrs.some(
        (attr) =>
          attr.name === 'name' && attr.value.trim().toLowerCase() === RESPONSIVE_ACTIVITY_META,
      ),
  );
  return markers?.length === 1 &&
    markers[0].attrs.find((attr) => attr.name === 'content')?.value.trim() ===
      LOW_READING_ACTIVITY_PROFILE
    ? 'responsive'
    : 'fixed';
}
