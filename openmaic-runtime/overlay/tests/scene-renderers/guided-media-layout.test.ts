// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { isGuidedMediaActivity, installGuidedTouchLayout } from '@/lib/interactive/guided-media-layout';
import { coursewareGameCardControls } from '@/lib/ui/classroom-controls';

const activity = '<section data-guided-media-activity aria-labelledby="title">'
  + '<img alt="Flag"><h1 id="title">Listen</h1><div data-media-gesture></div>'
  + '<button data-media-trigger disabled>Start</button><audio data-guided-media></audio></section>';
const shell = '<!doctype html><html><head><meta charset="utf-8"></head><body><script>';
const trailer = ';for(const asset of assets){const binary=atob(asset.base64);const bytes=new Uint8Array(binary.length);'
  + 'for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);'
  + 'const url=URL.createObjectURL(new Blob([bytes],{type:asset.mimeType}));page=page.split(asset.path).join(url);}'
  + 'document.open();document.write(page);document.close();})();</script></body></html>';

function rect(x: number, y: number, width: number, height: number) {
  return { left: x, top: y, x, y, width, height, bottom: y + height, right: x + width, toJSON() {} };
}
function fixedGeometry() {
  document.body.innerHTML = activity;
  const root = document.querySelector<HTMLElement>('[data-guided-media-activity]')!;
  const rope = root.querySelector<HTMLElement>('[data-media-gesture]')!;
  const button = root.querySelector<HTMLButtonElement>('button')!;
  const flag = root.querySelector('img')!;
  const title = root.querySelector('h1')!;
  Object.defineProperties(root, {offsetWidth: {value:1280}, offsetHeight: {value:720}});
  vi.spyOn(root,'getBoundingClientRect').mockReturnValue(rect(0,0,640,360));
  vi.spyOn(flag,'getBoundingClientRect').mockReturnValue(rect(115,187.5,121.5,81));
  vi.spyOn(title,'getBoundingClientRect').mockReturnValue(rect(270,21,264,40));
  vi.spyOn(rope,'getBoundingClientRect').mockReturnValue(rect(80,197.5,52.5,56));
  vi.spyOn(button,'getBoundingClientRect').mockReturnValue(rect(167.5,269,138,48));
  for (const control of [rope,button]) vi.spyOn(control,'getClientRects')
    .mockReturnValue([control.getBoundingClientRect()] as unknown as DOMRectList);
  return { root, rope, button };
}

describe('guided media small-screen contract', () => {
  it('recognizes only a body activity or the exact opaque Gateway wrapper', () => {
    expect(isGuidedMediaActivity(activity)).toBe(true);
    const wrapped = shell + '(function(){const assets=[];let page='
      + JSON.stringify(activity).replace(/</g,'\\u003c') + trailer;
    expect(isGuidedMediaActivity(wrapped)).toBe(true);
    expect(isGuidedMediaActivity(wrapped.replace('document.close()', 'document.write(page)'))).toBe(false);
    expect(isGuidedMediaActivity('<template>'+activity+'</template>')).toBe(false);
    expect(isGuidedMediaActivity('<!--'+activity+'-->')).toBe(false);
    expect(isGuidedMediaActivity(activity+activity)).toBe(false);
    expect(isGuidedMediaActivity(activity.replace('data-media-trigger','data-another-trigger'))).toBe(false);
  });

  it('sizes original controls across both scale layers without touching the flag or activation state', () => {
    const { root, rope, button } = fixedGeometry();
    const listener = vi.fn();
    button.addEventListener('click', listener);
    const sync = installGuidedTouchLayout(48);
    sync(.4);
    expect(root.hasAttribute('data-mira-guided-touch-layout')).toBe(true);
    const size = parseInt(root.style.getPropertyValue('--mira-guided-touch-size'));
    expect(size * .5 * .4).toBeGreaterThanOrEqual(48);
    const read = (el: HTMLElement) => [parseInt(el.style.getPropertyValue('--mira-guided-touch-left')),
      parseInt(el.style.getPropertyValue('--mira-guided-touch-top'))];
    const [rx, ry] = read(rope), [bx, by] = read(button);
    expect(rx).toBe(20);
    expect(ry+size).toBeLessThanOrEqual(375);
    expect(bx).toBeGreaterThanOrEqual(473);
    expect(by+size).toBeLessThanOrEqual(720);
    expect(root.querySelector('button')).toBe(button);
    expect(button.disabled).toBe(true);
    expect(listener).not.toHaveBeenCalled();
    sync(.08);
    expect(root.hasAttribute('data-mira-guided-touch-layout')).toBe(false);
  });

  it('keeps the existing iframe message trust gate and applies the shared guided stylesheet', () => {
    expect(coursewareGameCardControls).toContain('event.source !== window.parent || !event.isTrusted');
    expect(coursewareGameCardControls).toContain('syncGuidedTouchLayout(data.scale)');
    expect(coursewareGameCardControls).toContain('[data-guided-media-activity][data-mira-guided-touch-layout]');
    expect(coursewareGameCardControls).toContain('button.btn.xl:is(#g-next, #g-retry)');
  });
});
