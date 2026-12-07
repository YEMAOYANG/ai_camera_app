// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { injectStudentActivityControls, planStudentActivityControls, STUDENT_ACTIVITY_CONTROLS_MESSAGE } from '@/lib/interactive/student-activity-controls';

const marker = '[data-mira-student-activity-card-action]';
const placeholder = '[data-mira-student-card-placeholder]';
const key = ['a'.repeat(64), 'b'.repeat(64), 'shutterScout', 1].join(':');
const slot = {left:8, top:56, width:623, height:143};
const plan = planStudentActivityControls(slot, slot, key)!;
const html = `<!doctype html><html><head><style>
  .gone {visibility:hidden} .hide {display:none}
</style></head><body><div id="cv" class="classic-arcade">
  <div id="ready"><div class="card"><p>先看整体</p><button class="btn xl" id="start-btn">开始 ▶</button></div></div>
  <div id="finish" class="gone"><div class="card"><p>观察完成</p><section class="shutter-observation"><img alt="top"><img alt="side"></section><button class="btn xl green" id="btn-again">再玩一次 ↺</button></div></div>
  <div class="arc-controls"><button type="button" class="arc-key arc-music" data-game-native-space></button><button type="button" class="arc-key arc-voice" data-game-native-space></button><div class="arc-pad">${['left','right','up','down','action'].map(name => '<button type="button" class="arc-key" data-arc-input="'+name+'"></button>').join('')}</div></div>
</div></body></html>`;

function fixture(input = html, doc = document.implementation.createHTMLDocument()) {
  const parsed = new DOMParser().parseFromString(injectStudentActivityControls(input, key), 'text/html');
  doc.head.innerHTML = parsed.head.innerHTML;
  doc.body.innerHTML = parsed.body.innerHTML;
  const canvas = doc.querySelector<HTMLDivElement>('#cv')!;
  let currentPlan = plan;
  canvas.getBoundingClientRect = () => DOMRect.fromRect({x:currentPlan.canvas.left,y:currentPlan.canvas.top,
    width:currentPlan.canvas.width,height:currentPlan.canvas.height});
  let pending: (() => void) | undefined;
  const parent = {};
  const callbacks = new Map<string, (event: unknown) => void>();
  const child = {parent, MutationObserver, getComputedStyle:window.getComputedStyle.bind(window),
    requestAnimationFrame(callback: () => void) {pending = callback; return 1;},
    cancelAnimationFrame() {pending = undefined;},
    addEventListener(name: string, callback: (event: unknown) => void) {callbacks.set(name, callback);}};
  new Function('window','document',doc.head.querySelector('script[data-mira-student-activity-controls]')!.textContent!)(child,doc);
  async function flush() {
    for (let i=0;i<8;i++) {
      await Promise.resolve();
      if (!pending) return;
      const callback=pending; pending=undefined; callback();
    }
    throw new Error('adapter did not settle');
  }
  return {doc, canvas, flush,
    async send(next: typeof plan | null) {
      if(next) currentPlan=next;
      callbacks.get('message')!({source:parent,isTrusted:true,data:{type:STUDENT_ACTIVITY_CONTROLS_MESSAGE,key,plan:next}});
      await flush();
    }};
}

describe('certified Classic ready and finish actions', () => {
  it('moves the original start button, preserves one click, and keeps its authored footprint', async () => {
    const {doc,send,flush}=fixture();
    const button=doc.querySelector<HTMLButtonElement>('#start-btn')!;
    const card=button.parentElement!, next=button.nextSibling;
    const begin=vi.fn(()=>doc.querySelector('#ready')!.classList.add('gone'));
    button.addEventListener('click',begin);
    await send(plan);
    expect(doc.querySelector(marker)).toBe(button);
    expect(button.parentElement).toBe(doc.body);
    expect(card.querySelector(placeholder)?.textContent).toBe(button.textContent);
    expect(card.querySelector(placeholder)?.className).toBe(button.className);
    expect(card.querySelector(placeholder)?.nextSibling).toBe(next);
    button.click(); await flush();
    expect(begin).toHaveBeenCalledOnce();
    expect(button.parentElement).toBe(card);
    expect(doc.querySelector(marker)).toBeNull();
    expect(card.querySelector(placeholder)).toBeNull();
    await send(null);
  });

  it('follows finish visibility, keeps both photo nodes, and restores the same replay listener', async () => {
    const {doc,send,flush}=fixture();
    doc.querySelector('#ready')!.classList.add('gone');
    const overlay=doc.querySelector('#finish')!;
    overlay.classList.remove('gone');
    const button=doc.querySelector<HTMLButtonElement>('#btn-again')!;
    const card=button.parentElement!, photos=[...card.querySelectorAll('img')];
    const replay=vi.fn(()=>overlay.classList.add('gone'));
    button.addEventListener('click',replay);
    await send(plan);
    expect(doc.querySelector(marker)).toBe(button);
    expect([...card.querySelectorAll('img')]).toEqual(photos);
    expect(card.lastElementChild?.matches(placeholder)).toBe(true);
    button.click(); await flush();
    expect(replay).toHaveBeenCalledOnce();
    expect(button.parentElement).toBe(card);
    expect([...card.querySelectorAll('img')]).toEqual(photos);
    overlay.classList.remove('gone'); await flush();
    expect(doc.querySelector(marker)).toBe(button);
    await send(null);
    expect(button.parentElement).toBe(card);
    expect(button.hasAttribute('style')).toBe(false);
    expect(button.hasAttribute('data-mira-activity-control')).toBe(false);
  });

  it('preserves late finish photos before the button footprint', async () => {
    const {doc,send,flush}=fixture();
    doc.querySelector('#ready')!.classList.add('gone');
    doc.querySelector('#finish')!.classList.remove('gone');
    await send(plan);
    const card=doc.querySelector('#finish > .card')!;
    const photos=doc.createElement('section'); photos.className='late-result';
    card.append(photos); await flush();
    expect(photos.nextElementSibling?.matches(placeholder)).toBe(true);
    await send(null);
    expect(photos.nextElementSibling?.id).toBe('btn-again');
  });

  it('drops destroyed old finish buttons and binds a newly authored button without duplication', async () => {
    const {doc,send,flush}=fixture();
    doc.querySelector('#ready')!.classList.add('gone');
    const overlay=doc.querySelector('#finish')!; overlay.classList.remove('gone');
    const old=doc.querySelector<HTMLButtonElement>('#btn-again')!;
    const oldClick=vi.fn(); old.addEventListener('click',oldClick);
    await send(plan);
    overlay.innerHTML='<div class="card"><button class="btn xl" id="btn-again">再玩一次 ↺</button></div>';
    const replacement=overlay.querySelector<HTMLButtonElement>('button')!;
    const newClick=vi.fn(); replacement.addEventListener('click',newClick);
    await flush();
    expect(old.isConnected).toBe(false);
    expect(doc.querySelectorAll('#btn-again')).toHaveLength(1);
    expect(doc.querySelector(marker)).toBe(replacement);
    replacement.click();
    expect(newClick).toHaveBeenCalledOnce(); expect(oldClick).not.toHaveBeenCalled();
    await send(null);
  });

  it.each(['hidden','gone','display','visibility','opacity','disabled-button-hidden'])('never lifts a %s card or action', async mode => {
    const {doc,send}=fixture();
    const overlay=doc.querySelector<HTMLElement>('#ready')!, button=doc.querySelector<HTMLButtonElement>('#start-btn')!;
    if(mode==='hidden') overlay.hidden=true;
    if(mode==='gone') overlay.classList.add('gone');
    if(mode==='display') overlay.style.display='none';
    if(mode==='visibility') overlay.style.visibility='hidden';
    if(mode==='opacity') overlay.style.opacity='0';
    if(mode==='disabled-button-hidden') {button.disabled=true; button.hidden=true;}
    await send(plan);
    expect(doc.querySelector(marker)).toBeNull();
    expect(button.parentElement).toBe(overlay.firstElementChild);
    await send(null);
  });

  it('retains disabled state and existing utility attributes and styles', async () => {
    const {doc,send}=fixture(); const button=doc.querySelector<HTMLButtonElement>('#start-btn')!;
    button.disabled=true; button.setAttribute('data-mira-activity-control','secondary');
    button.style.setProperty('--mira-student-card-left','1px','important');
    const original=button.getAttribute('style');
    await send(plan); expect(button.disabled).toBe(true);
    await send(null);
    expect(button.getAttribute('data-mira-activity-control')).toBe('secondary');
    expect(button.getAttribute('style')).toBe(original);
  });

  it('owns the exact dock width despite shared utility specificity, then restores authored inline width', async () => {
    const {doc,send}=fixture();
    const button=doc.querySelector<HTMLButtonElement>('#start-btn')!;
    button.style.setProperty('width','320px','important');
    await send(plan);
    expect(button.style.getPropertyValue('width')).toBe('104px');
    expect(button.style.getPropertyPriority('width')).toBe('important');
    await send(null);
    expect(button.style.getPropertyValue('width')).toBe('320px');
    expect(button.style.getPropertyPriority('width')).toBe('important');
    button.style.removeProperty('width'); button.removeAttribute('style');
    await send(plan);
    expect(button.style.getPropertyValue('width')).toBe('104px');
    await send(null);
    expect(button.hasAttribute('style')).toBe(false);
  });

  it('repositions with a new measured scale, restores on rotation, and preserves focus', async () => {
    const frame=document.createElement('iframe'); document.body.append(frame);
    try {
      const {doc,send}=fixture(html,frame.contentDocument!);
      const button=doc.querySelector<HTMLButtonElement>('#start-btn')!, card=button.parentElement;
      button.focus(); await send(plan);
      expect(doc.activeElement).toBe(button);
      const larger=planStudentActivityControls({left:8,top:56,width:983,height:191},
        {left:8,top:56,width:983,height:191},key)!;
      await send(larger);
      expect(button.style.getPropertyValue('--mira-student-card-left')).toBe(larger.buttons[0].left+'px');
      expect(doc.activeElement).toBe(button);
      await send(null);
      expect(button.parentElement).toBe(card); expect(doc.activeElement).toBe(button);
      await send(plan); expect(doc.querySelectorAll(marker)).toHaveLength(1);
      await send(null);
    } finally {frame.remove();}
  });

  it('ignores answer-like and duplicate-ID controls', async () => {
    for(const change of [(button:Element)=>button.setAttribute('data-mira-picture-choice',''),
      (button:Element)=>button.after(button.cloneNode(true))]) {
      const {doc,send}=fixture(); change(doc.querySelector('#start-btn')!);
      await send(plan); expect(doc.querySelector(marker)).toBeNull(); await send(null);
    }
  });
});
