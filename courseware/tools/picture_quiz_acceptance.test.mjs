import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile, statfs } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bindPrivateQuizFixture, installQuizMediaCapture, observePrivatePictureQuiz,
  summarizeQuizAudioTrace } from './picture_quiz_acceptance.mjs';

const source = '/api/classroom-media/fixture/audio/q.wav';
const event = (type, ms, time, overrides = {}) => ({ type, ms, time, duration: 1,
  trusted: true, rate: 1, muted: false, ...overrides });
const trace = events => ({ source, initialTime: 0, interrupted: true, events });

test('natural end accepts one startup zero seek without rewriting raw interrupted', () => {
  const raw = trace([event('seeking', 1, 0), event('playing', 10, 0), event('seeked', 12, 0),
    event('timeupdate', 450, .4), event('pause', 1008, 1), event('ended', 1010, 1)]);
  const bytes = JSON.stringify(raw), result = summarizeQuizAudioTrace(raw, source);
  assert.equal(result.passed, true); assert.equal(result.rawInterrupted, true);
  assert.equal(result.startupSeeks.length, 2); assert.equal(JSON.stringify(raw), bytes);
});
test('zero seek after real progress and repeated startup seeks fail', () => {
  for (const events of [
    [event('playing', 10, 0), event('timeupdate', 30, .1), event('seeking', 40, 0), event('seeked', 50, 0), event('ended', 1010, 1)],
    [event('seeking', 1, 0), event('seeked', 2, 0), event('playing', 10, 0), event('seeking', 20, 0), event('ended', 1010, 1)],
    [event('playing', 10, 0), event('seeking', 400, .8), event('seeked', 410, .8), event('ended', 1010, 1)],
  ]) assert.equal(summarizeQuizAudioTrace(trace(events), source).passed, false);
});
test('a new zero seek after playing is never classified as startup, even after 20ms progress', () => {
  for (const progress of [[], [event('timeupdate', 30, .02)]]) {
    const result = summarizeQuizAudioTrace(trace([event('playing', 10, 0), ...progress,
      event('seeking', 40, 0), event('seeked', 50, 0), event('ended', 1010, 1)]), source);
    assert.equal(result.passed, false); assert.equal(result.startupSeeks.length, 0);
    assert.equal(result.unexpectedSeeks.length, 2);
  }
});
test('missing/forged end, truncated pause, changed source, mute and rate fail', () => {
  for (const events of [
    [event('playing', 10, 0)],
    [event('playing', 10, 0), event('ended', 1010, 1, { trusted: false })],
    [event('playing', 10, 0), event('pause', 400, .4), event('ended', 1010, 1)],
    [event('playing', 10, 0), event('ended', 300, 1)],
    [event('playing', 10, 0, { muted: true }), event('ended', 1010, 1)],
    [event('playing', 10, 0), event('ratechange', 200, .2, { rate: 2 }), event('ended', 1010, 1)],
  ]) assert.equal(summarizeQuizAudioTrace(trace(events), source).passed, false);
  assert.equal(summarizeQuizAudioTrace(trace([event('playing', 10, 0), event('ended', 1010, 1)]), source + '?other').passed, false);
});

const classroomId = 'tbpub_' + '1'.repeat(24), releaseSha = '2'.repeat(64), token = 'fixture-token';
const internal = '/internal/learning/textbooks/runtime/';
const listen = server => new Promise(done => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${server.address().port}`)));
const close = server => new Promise(done => { server.close(done); server.closeAllConnections(); });
function questions(count, optionCount = 2) {
  return Array.from({ length: count }, (_, i) => ({ id: `question-${i + 1}`, type: 'single', question: `Picture ${i + 1}`,
    points: 1, answer: ['A'], analysis: `Feedback ${i + 1}`,
    options: ['A', 'B', 'C'].slice(0, optionCount).map((value, index) => ({ value, label: ['One', 'Many', 'Another'][index] })),
    questionAudioUrl: `/api/classroom-media/${classroomId}/audio/q${i + 1}.wav` }));
}
function releaseFor(items) {
  return { classroomId, sha256: releaseSha, classroom: { scenes: [{ id: 'picture-quiz', type: 'quiz',
    content: { type: 'quiz', questions: items } }] },
  media: items.map(q => ({ path: q.questionAudioUrl, mimeType: 'audio/wav', sha256: '3'.repeat(64) })) };
}
async function memoryServer(items, html = () => '') {
  const graded = new Map(), counters = { backendPosts: 0, frontPosts: 0 };
  let wav = Buffer.alloc(44 + 24000 * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  const reply = (response, value) => { response.setHeader('content-type', 'application/json'); response.end(JSON.stringify(value)); };
  const server = createServer(async (request, response) => {
    if (request.url === internal + 'events') return reply(response, { runtimeSessionId: 'prepublish-preview',
      learningSessionId: 'prepublish-preview-learning', classroomId, releaseId: releaseSha });
    if (request.url === internal + 'quiz' || request.url === '/mira/textbook-quiz') {
      if (request.method === 'POST') {
        if (request.url === '/mira/textbook-quiz') { counters.frontPosts++; response.statusCode = 500; return reply(response, { ok: false }); }
        counters.backendPosts++; const chunks = []; for await (const chunk of request) chunks.push(chunk);
        const body = JSON.parse(Buffer.concat(chunks));
        for (const [id, answer] of Object.entries(body.answers)) {
          const q = items.find(q => q.id === id);
          graded.set(id, { questionId: id, response: answer, correct: q.answer.includes(answer), correctAnswer: q.answer[0], explanation: q.analysis });
        }
      }
      return reply(response, { ok: true, partial: { results: [...graded.values()] } });
    }
    if (request.url?.includes('/audio/')) { response.setHeader('content-type', 'audio/wav'); return response.end(wav); }
    response.setHeader('content-type', 'text/html'); response.end(html(request.url));
  });
  return { server, graded, counters, origin: await listen(server) };
}
function fakeSurface(origin) {
  const top = {}, routes = [], context = { pages: () => [page], serviceWorkers: () => [], once() {},
    request: { get: async url => { const r = await fetch(url); return { status: () => r.status, json: () => r.json() }; } } };
  const page = { context: () => context, mainFrame: () => top, url: () => origin + '/shell', route: async (_pattern, fn) => routes.push(fn) };
  const native = { page: () => page, parentFrame: () => top,
    url: () => `${origin}/classroom/${classroomId}?mira=1&textbook=1` };
  return { page, native, routes };
}
test('a caller flag cannot authorize any quiz input', async () => {
  let input = 0;
  await assert.rejects(observePrivatePictureQuiz({ binding: { privateFixture: true }, navigate: () => input++ }), /private_fixture_binding_missing/);
  assert.equal(input, 0);
});
test('an unbound Map or an ordinary classroom is rejected before routes or input', async () => {
  const q = questions(2), backend = await memoryServer(q), surface = fakeSurface(backend.origin);
  try {
    const wrong = new Map();
    await assert.rejects(bindPrivateQuizFixture({ ...surface, backend: { server: backend.server, graded: wrong },
      backendOrigin: backend.origin, gatewayOrigin: backend.origin, runtimeToken: token, release: releaseFor(q) }), /private_fixture_grader_not_bound/);
    assert.equal(wrong.size, 0); assert.equal(backend.graded.size, 0); assert.equal(surface.routes.length, 0);
    await assert.rejects(bindPrivateQuizFixture({ ...surface, native: { ...surface.native, url: () => backend.origin + '/student/lesson' },
      backend, backendOrigin: backend.origin, gatewayOrigin: backend.origin, runtimeToken: token, release: releaseFor(q) }), /private_fixture_classroom_mismatch/);
    assert.equal(surface.routes.length, 0); assert.equal(backend.counters.backendPosts, 0);
  } finally { await close(backend.server); }
});
test('verified interceptor blocks student mutations and routes a wrong answer only to memory', async () => {
  const q = questions(2), backend = await memoryServer(q), surface = fakeSurface(backend.origin);
  try {
    await bindPrivateQuizFixture({ ...surface, backend, backendOrigin: backend.origin,
      gatewayOrigin: backend.origin, runtimeToken: token, release: releaseFor(q) });
    assert.equal(backend.graded.size, 0, 'The temporary proof must be removed');
    const route = (path, body) => ({ request: () => ({ url: () => backend.origin + path, method: () => 'POST',
      postDataJSON: () => body, postData: () => JSON.stringify(body) }), abort: async () => 'blocked', fulfill: async value => value });
    assert.equal(await surface.routes[0](route('/real-student-progress', {})), 'blocked');
    assert.equal(await surface.routes[0](route('/mira/textbook-quiz', { answers: { unknown: 'A' } })), 'blocked');
    assert.equal(backend.counters.backendPosts, 0);
    const response = await surface.routes[0](route('/mira/textbook-quiz', { answers: { 'question-1': 'B' } }));
    assert.equal(response.status, 200); assert.equal(backend.counters.frontPosts, 0); assert.equal(backend.counters.backendPosts, 1);
    assert.equal(backend.graded.get('question-1').correct, false); assert.equal(backend.graded.get('question-1').response, 'B');
  } finally { await close(backend.server); }
});
test('a real backend handle cannot authorize an ordinary front classroom', async () => {
  const q = questions(2), backend = await memoryServer(q);
  let ordinaryPosts = 0;
  const ordinary = createServer((request, response) => {
    if (request.method === 'POST') ordinaryPosts++;
    response.setHeader('content-type', 'application/json'); response.end('{"ok":true,"partial":{"results":[]}}');
  });
  const origin = await listen(ordinary), surface = fakeSurface(origin);
  try {
    await assert.rejects(bindPrivateQuizFixture({ ...surface, backend, backendOrigin: backend.origin,
      gatewayOrigin: origin, runtimeToken: token, release: releaseFor(q) }), /private_fixture_grader_not_bound/);
    assert.equal(surface.routes.length, 0); assert.equal(ordinaryPosts, 0); assert.equal(backend.graded.size, 0);
  } finally { await close(backend.server); await close(ordinary); }
});
test('a closed fixture server cannot send a quiz POST to a reused ordinary port', async () => {
  const q = questions(2), backend = await memoryServer(q), surface = fakeSurface(backend.origin);
  await bindPrivateQuizFixture({ ...surface, backend, backendOrigin: backend.origin,
    gatewayOrigin: backend.origin, runtimeToken: token, release: releaseFor(q) });
  const port = backend.server.address().port; await close(backend.server);
  let ordinaryPosts = 0;
  const ordinary = createServer((_request, response) => { ordinaryPosts++; response.end('{}'); });
  await new Promise(done => ordinary.listen(port, '127.0.0.1', done));
  try {
    const body = { answers: { 'question-1': 'A' } };
    const result = await surface.routes[0]({ request: () => ({ url: () => backend.origin + '/mira/textbook-quiz', method: () => 'POST',
      postDataJSON: () => body, postData: () => JSON.stringify(body) }), abort: async () => 'blocked', fulfill: async () => 'forwarded' });
    assert.equal(result, 'blocked'); assert.equal(ordinaryPosts, 0);
  } finally { await close(ordinary); }
});

// Browser tests below compile the real components, not a second quiz implementation.
const browserTests = process.env.FORMAL_INSPECTION_BROWSER === '1';
let browser, fixtureJs, fixtureCss;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const runtime = join(root, 'openmaic-runtime/.runtime/OpenMAIC');
before(async () => {
  const require = createRequire(join(runtime, 'package.json'));
  const { build } = createRequire(require.resolve('tsx'))('esbuild');
  const mocks = {
    '@/lib/store': `const state={stage:{id:'${classroomId}',fixedTextbook:true},currentSceneId:'picture-quiz',scenes:[]};export const useStageStore=f=>f(state);useStageStore.getState=()=>state;`,
    '@/lib/contexts/mira-student-runtime-context': 'export const useMiraStudentRuntimeEvents=()=>null;',
    '@/lib/hooks/use-i18n': `export const useI18n=()=>({t:k=>k,locale:'zh-CN'});`,
  };
  const bundle = await build({ absWorkingDir: runtime, stdin: { resolveDir: runtime, loader: 'tsx', contents: `
import React from 'react';import {createRoot} from 'react-dom/client';
import {FixedTextbookQuiz} from './components/scene-renderers/fixed-textbook-quiz';
import {beginQuestionNarrationScene,releaseQuestionNarrationScene} from './lib/mira/lecture-audio';
import {classroomControlCss} from './lib/ui/classroom-controls';
window.fixtureControlCss=classroomControlCss();
const picture=(count)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="142" height="98"><rect width="142" height="98" fill="#fff3d6"/>'+Array.from({length:count},(_,i)=>'<circle cx="'+(34+i*45)+'" cy="49" r="15" fill="#386b58"/>').join('')+'</svg>');
const root=createRoot(document.querySelector('#app'));
window.mount=(count,width,optionCount)=>{
 const qs=Array.from({length:count},(_,i)=>({id:'question-'+(i+1),type:'single',question:'Picture '+(i+1),points:1,
  questionAudioUrl:'/api/classroom-media/${classroomId}/audio/q'+(i+1)+'.wav',
  options:['A','B','C'].slice(0,optionCount).map((value,index)=>({value,label:['One','Many','Another'][index]})),
  visual:{kind:'image',src:picture(1),alt:'reference'},optionVisuals:Object.fromEntries(['A','B','C'].slice(0,optionCount).map((value,index)=>[value,{kind:'image',src:picture(index+1),alt:'picture '+(index+1)}]))}));
 beginQuestionNarrationScene('picture-quiz');
 root.render(<div data-mira-classroom-root style={{height:'100%',display:'flex',overflow:'hidden'}}>
 <main data-mira-student-quiz data-mira-playback-shell='storybook' style={{width,flex:'none',height:'100%',display:'flex',flexDirection:'column',overflow:'hidden'}}>
 <header style={{height:48,flex:'none'}}><button id='begin' onClick={()=>releaseQuestionNarrationScene('picture-quiz')}>Begin fixture</button></header>
 <div data-mira-canvas-surround style={{flex:1,minHeight:0,padding:4,overflow:'hidden'}}><FixedTextbookQuiz questions={qs}/></div>
 <div data-mira-chrome='discussion' style={{height:105,flex:'none'}}><div data-mira-roundtable-layout='standard' style={{height:105}}><div data-mira-chrome='playback-controls' style={{height:48}}>Playback</div><div>Teacher</div></div></div>
 </main><aside data-mira-chrome='chat' style={{flex:1,minWidth:0}}>Chat</aside></div>);
};` }, bundle: true, write: false, outfile: 'private-quiz-fixture.js', format: 'iife', platform: 'browser',
  logLevel: 'silent', define: { 'process.env.NODE_ENV': '"test"' }, plugins: [{ name: 'context-only', setup(b) {
    b.onResolve({ filter: /^@\// }, a => mocks[a.path] ? { path: a.path, namespace: 'fixture' } : undefined);
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: mocks[a.path], loader: 'js' }));
  } }] });
  fixtureJs = bundle.outputFiles.find(f => f.path.endsWith('.js')).text;
  const tw = require('tailwindcss'), compiled = await tw.compile(await readFile(join(dirname(require.resolve('tailwindcss/package.json')), 'index.css'), 'utf8'));
  const sources = await Promise.all(['components/scene-renderers/fixed-textbook-quiz.tsx', 'components/scene-renderers/quiz-picture.tsx',
    'components/scene-renderers/quiz-reference-picture.tsx', 'components/audio/question-narration.tsx'].map(p => readFile(join(runtime, p), 'utf8')));
  fixtureCss = compiled.build([...new Set(sources.join('\n').split(/[\s'"`{}(),]+/))])
    + bundle.outputFiles.find(f => f.path.endsWith('.css')).text + await readFile(join(runtime, 'app/mira-student-orbit.css'), 'utf8')
    + 'html,body,#app{height:100%;width:100%;margin:0}*{box-sizing:border-box}';
  if (!browserTests) return;
  const disk = await statfs(root); assert.ok(disk.bavail * disk.bsize >= 5 * 1024 ** 3, 'disk below 5GiB');
  assert.ok(process.env.MIRA_TASK_TMPDIR, 'Run browser checks through tools/task_tmp.py');
  const { chromium } = await import('../../student-web/node_modules/playwright/index.mjs');
  browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => { await browser?.close(); });

async function componentFixture(count, width, obstruction, optionCount = 2) {
  const q = questions(count, optionCount), backend = await memoryServer(q, url => url === '/shell'
    ? `<style>body{margin:0}header{height:60px}.mask{${obstruction === 'parent' ? 'height:90px;overflow:hidden' : ''}}iframe{display:block;width:640px;height:300px;border:0}</style><header>Student Web</header><div class="mask"><iframe class="textbook-classroom-frame" src="${backend.origin}/classroom/${classroomId}?mira=1&textbook=1"></iframe></div>`
    : '<html data-mira-student-theme="storybook"><body><div id="app"></div></body></html>');
  let context;
  try {
  context = await browser.newContext({ viewport: { width: 640, height: 360 }, hasTouch: true });
  await context.addInitScript(installQuizMediaCapture);
  const page = await context.newPage(); await page.goto(backend.origin + '/shell');
  const native = await (await page.locator('iframe').elementHandle()).contentFrame();
  await native.addStyleTag({ content: fixtureCss }); await native.addScriptTag({ content: fixtureJs });
  await native.addStyleTag({ content: await native.evaluate(() => window.fixtureControlCss)
    + (obstruction === 'footer' ? 'footer{position:relative}footer::after{content:"";position:absolute;inset:0;background:white;z-index:1000;pointer-events:auto}' : '') });
  await native.evaluate(({ count, width, optionCount }) => window.mount(count, width, optionCount), { count, width, optionCount });
  await native.locator('fieldset').waitFor();
  const release = releaseFor(q), publicScene = { ...release.classroom.scenes[0], content: { type: 'quiz', questions: q.map(({ answer, analysis, ...rest }) => rest) } };
  const binding = await bindPrivateQuizFixture({ page, native, backend, backendOrigin: backend.origin,
    gatewayOrigin: backend.origin, runtimeToken: token, release });
  return { page, native, backend, context, binding, questions: q, scene: publicScene,
    navigate: async () => { await native.getByRole('button', { name: 'Begin fixture', exact: true }).tap(); return 'fixture-start'; },
    cleanup: async () => { await context.close(); await close(backend.server); } };
  } catch (error) { await context?.close(); await close(backend.server); throw error; }
}
for (const [count, width, replay, optionCount] of [[2, 320, false, 2], [3, 448, true, 3], [7, 320, false, 3]]) {
  test(`actual components: ${count} questions / ${optionCount} pictures at ${width}px, one submit and retained wrong feedback`, { skip: !browserTests, timeout: 90000 }, async () => {
    const f = await componentFixture(count, width, undefined, optionCount);
    try {
      const result = await observePrivatePictureQuiz({ ...f, workspace: process.env.MIRA_TASK_TMPDIR,
        responses: { 'question-1': 'B' }, replay });
      assert.equal(result.passed, true, result.stack);
      assert.equal(result.questions.length, count); assert.equal(result.feedback.length, count);
      assert.equal(f.backend.counters.backendPosts, 1); assert.equal(f.backend.counters.frontPosts, 0);
      assert.equal(result.feedback.find(x => x.questionId === 'question-1').recorded.correct, false);
      assert.equal(result.feedback.find(x => x.questionId === 'question-1').recorded.response, 'B');
      assert.ok(result.questions.every(x => x.audio.passed && x.options.every(o => o.target.samplePointsHit)));
      assert.ok(result.questions.every(x => x.audioAttempts.length === (replay ? 2 : 1)
        && x.audioAttempts.every(attempt => attempt.passed)), 'Automatic narration must not be accidentally paused or replayed');
      assert.ok(result.mediaRequests.every(x => Object.hasOwn(x, 'interrupted')));
    } finally { await f.cleanup(); }
  });
}
for (const obstruction of ['parent', 'footer']) test(`actual components reject ${obstruction} obstruction`, { skip: !browserTests, timeout: 30000 }, async () => {
  const f = await componentFixture(2, 320, obstruction);
  try {
    const result = await observePrivatePictureQuiz({ ...f, workspace: process.env.MIRA_TASK_TMPDIR });
    assert.equal(result.passed, false); assert.match(result.error, /clip|scroll_target_unreachable|target_hit/);
    assert.equal(f.backend.counters.backendPosts, 0); assert.equal(f.backend.counters.frontPosts, 0);
  } finally { await f.cleanup(); }
});
