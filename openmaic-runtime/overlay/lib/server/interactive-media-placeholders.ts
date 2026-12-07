/** Replace only real media attributes, preserving authored scripts and document bytes. */
export function replaceInteractiveMediaPlaceholders(
  html: string,
  mediaMap: Record<string, string>,
): string {
  const tokens = /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>|<(img|video|source)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
  return html.replace(tokens, (tag: string) => {
    if (!/^<(?:img|video|source)\b/i.test(tag)) return tag;
    return tag.replace(/(\s(?:src|poster)\s*=\s*)(?:(["'])(.*?)\2|([^\s>]+))/gi,
      (attribute: string, prefix: string, quote: string, quoted: string, bare: string) => {
        const key = quote ? quoted : bare;
        if (!/^gen_(?:img|vid)_[\w-]+$/.test(key) || !Object.hasOwn(mediaMap, key)) return attribute;
        const url = mediaMap[key];
        if (typeof url !== 'string' || !/^(?:https?:\/\/|\/api\/classroom-media\/)/i.test(url)) return attribute;
        const safe = url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return prefix + (quote || '"') + safe + (quote || '"');
      });
  });
}
