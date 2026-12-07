import { describe, expect, it, vi } from 'vitest';
import type { Page } from 'playwright-core';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { prepareFormalQuizScreenshot } from '@/lib/server/mira-formal-quiz-screenshot';

const url = `http://127.0.0.1:3100/internal/formal-scene-preview/${'a'.repeat(64)}`;
function fakePage(current=url) {
  const ready=vi.fn(async()=>undefined), evaluate=vi.fn<(callback:()=>Promise<void>)=>Promise<void>>(async()=>undefined);
  const page={url:()=>current,reload:vi.fn(async()=>undefined),mouse:{move:vi.fn(async()=>undefined)},locator:vi.fn(()=>({waitFor:ready})),evaluate};
  return {page:page as unknown as Page,raw:page,ready,evaluate};
}
describe('private quiz visual capture',()=>{
  it('reloads only the same private quiz and waits for the ready entry before stable capture',async()=>{
    const f=fakePage();await prepareFormalQuizScreenshot(f.page,url);
    expect(f.raw.reload).toHaveBeenCalledExactlyOnceWith({waitUntil:'domcontentloaded',timeout:20000});
    expect(f.raw.mouse.move).toHaveBeenCalledExactlyOnceWith(0,0);
    expect(f.raw.mouse.move).toHaveBeenCalledBefore(f.evaluate);
    expect(f.raw.locator).toHaveBeenCalledWith('#formal-scene-root[data-qa-ready="true"][data-scene-type="quiz"]');
    expect(f.ready).toHaveBeenCalledBefore(f.evaluate);expect(f.evaluate).toHaveBeenCalledTimes(1);
  });
  it.each(['http://example.com/internal/formal-scene-preview/'+ 'a'.repeat(64),
    'http://127.0.0.1:3100/classroom/stage-one',url+'?student=one',url+'#question'])('never reloads a student/external or altered URL %s',async target=>{
    const f=fakePage(target);await expect(prepareFormalQuizScreenshot(f.page,target)).rejects.toThrow('PREVIEW_REQUIRED');expect(f.raw.reload).not.toHaveBeenCalled();
  });
  it('refuses a different page instead of navigating a student browser',async()=>{
    const f=fakePage('http://127.0.0.1:3100/classroom/stage-one');await expect(prepareFormalQuizScreenshot(f.page,url)).rejects.toThrow('PREVIEW_REQUIRED');expect(f.raw.reload).not.toHaveBeenCalled();
  });
  it('preserves reload and render failures instead of manufacturing a fresh screenshot',async()=>{
    const f=fakePage();f.raw.reload.mockRejectedValueOnce(new Error('preview expired'));await expect(prepareFormalQuizScreenshot(f.page,url)).rejects.toThrow('preview expired');expect(f.evaluate).not.toHaveBeenCalled();
  });
  it('executes the serialized browser callback after the actual tsx esbuild keepNames transform',async()=>{
    const require=createRequire(import.meta.url);
    const {transform}=createRequire(require.resolve('tsx'))('esbuild');
    const source=await readFile(new URL('../../lib/server/mira-formal-quiz-screenshot.ts',import.meta.url),'utf8');
    const compiled=await transform(source,{loader:'ts',format:'cjs',target:'es2022',keepNames:true});
    expect(compiled.code).toContain('__name');
    const mod={exports:{} as {prepareFormalQuizScreenshot:typeof prepareFormalQuizScreenshot}};
    new Function('module','exports',compiled.code)(mod,mod.exports);
    let frames=0,clock=0;
    const root={dataset:{sceneType:'quiz'},scrollTop:51,scrollLeft:15,
      querySelector:(selector:string)=>selector==='[data-quiz-option],textarea'?{}:null,
      querySelectorAll:()=>[],getAnimations:()=>[],getBoundingClientRect:()=>({x:0,y:0,width:1280,height:720})};
    const scrollTo=vi.fn();
    const f=fakePage();
    f.evaluate.mockImplementation(async(callback:()=>Promise<void>)=>{
      // Deliberately provide no transpiler helpers in the isolated browser-like
      // realm. Any captured __name dependency therefore throws as Chrome did.
      const execute=runInNewContext(`(${callback.toString()})`,{
        document:{querySelector:()=>root,fonts:{ready:Promise.resolve()}},
        window:{scrollTo},getComputedStyle:()=>({opacity:'1',transform:'none'}),
        performance:{now:()=>clock},requestAnimationFrame:(cb:()=>void)=>{frames++;clock+=16;queueMicrotask(cb);},
      });
      await execute();
    });
    await mod.exports.prepareFormalQuizScreenshot(f.page,url);
    expect(f.evaluate).toHaveBeenCalledTimes(1);expect(frames).toBeGreaterThanOrEqual(6);
    expect(root.scrollTop).toBe(0);expect(root.scrollLeft).toBe(0);expect(scrollTo).toHaveBeenCalledWith(0,0);
  });
});
