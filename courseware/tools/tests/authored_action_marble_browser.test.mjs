// Opt-in, loopback-only integration. The real kit and Chromium input dispatch
// run here. This synthetic PCM fixture is not a lesson or a G6/G7 receipt.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { statfs } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { chromium } from '../../../student-web/node_modules/playwright/index.mjs';
import { aimedMarbleInput, inputStep, installActionExcerptObserver } from '../authored_action_excerpt.mjs';
import { classicNextLevelButton } from '../prevoice_native_preview.mjs';

const queues = [[2, 1], [3, 2], [1, 3, 2]];
const configs = queues.map(queue => ({ queue, width: 108, height: 116, speed: 356, drift: 2,
  targets: [{ x: 500, value: 1 }, { x: 640, value: 2 }, { x: 780, value: 3 }] }));

const pythonPage = String.raw`
import base64, io, json, math, struct, sys, wave
from backend.content.textbook_interactive_narration import _helper
from courseware.kit.page import page
levels = json.loads(sys.argv[1])
for level in levels:
    level['targetWidth'] = level.pop('width')
    level['targetHeight'] = level.pop('height')
    level.update(listenOnly=True, targetFallbackCounts={i:i for i in range(1,4)})
tape = io.BytesIO()
with wave.open(tape, 'wb') as audio:
    audio.setparams((1, 2, 8000, 0, 'NONE', ''))
    audio.writeframes(b''.join(struct.pack('<h', int(1800*math.sin(i*math.tau*440/8000))) for i in range(1440)))
url = 'data:audio/wav;base64,' + base64.b64encode(tape.getvalue()).decode()
helper = _helper({cue:url for cue in ('say-1','say-2','say-3','praise')})
script = """
const levels = """ + json.dumps(levels) + """;
for (const level of levels) level.matches = (left,right) => left===right;
const cues = levels.map(({queue})=>({goal:'say-'+queue[0],steps:queue.map(n=>'say-'+n),praise:'praise'}));
K.ready({title:'Local marble control fixture',sub:'Listen, aim, fire'});
const activity=K.gameTemplates.magnetMarbles({levels,art:{},cues,voiceLead:true,stepVoiceLead:true});
K.game(activity);
"""
print(page('Local marble control fixture', helper, '''
#start-btn { min-height:180px; min-width:180px }
.arc-key,.arc-key[data-arc-input=action] { min-width:180px; width:180px;height:180px }
#gcard .card {padding:18px 40px}
#gcard h1 {font-size:42px;margin:0}
#gcard p {font-size:24px;margin:8px 0}
#gcard .gstars {font-size:56px;margin:0 0 12px}
#gcard #g-next {min-height:180px;min-width:215px;padding:0;border-radius:14px;touch-action:none}
''', script))
`;

function classroomHtml(game) {
  return '<style>body{margin:0;background:#eed} iframe{position:absolute;top:54px;left:8px;width:448px;height:192px;border:0}'
    + 'aside{position:absolute;left:464px;top:54px;width:176px;height:192px;background:#ccb}</style>'
    + '<iframe title="Local kit" sandbox="allow-scripts" allow="autoplay" srcdoc="'
    + game.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;') + '"></iframe>'
    + '<aside data-mira-short-game-chat>Local chat rail</aside>'
    + '<script>const game=document.querySelector("iframe"); game.addEventListener("load",()=>'
    + 'game.contentWindow.postMessage({type:"MIRA_NARRATION_VISIBILITY",visible:true},"*"));</script>';
}

test('real 640px nested kit receives seven aimed CDP shots and both directions of correction', {
  skip: process.env.MIRA_EXCERPT_LOCAL_BROWSER !== '1',
  timeout: 55000,
}, async () => {
  const workspace = process.env.MIRA_TASK_TMPDIR;
  assert.ok(workspace, 'Launch browser integration inside tools/task_tmp.py');
  const disk = await statfs(workspace);
  assert.ok(disk.bavail * disk.bsize >= 5 * 1024 ** 3, 'Fresh disk below 5 GiB');
  const python = process.env.MIRA_EXCERPT_TEST_PYTHON || path.resolve('backend/.venv/bin/python');
  const html = execFileSync(python, ['-B', '-c', pythonPage, JSON.stringify(configs)], { encoding: 'utf8' });
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (req.url === '/native') res.end(classroomHtml(html));
    else if (req.url === '/') res.end('<style>body{margin:0}iframe{position:absolute;top:60px;left:0;width:640px;height:300px;border:0}'
      + '</style><iframe class="textbook-classroom-frame" allow="autoplay" src="/native"></iframe>');
    else { res.statusCode = 404; res.end(''); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch(process.env.MIRA_EXCERPT_TEST_CHROME
      ? { executablePath: process.env.MIRA_EXCERPT_TEST_CHROME } : { channel: 'chrome', headless: true });
    const context = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1, hasTouch: true });
    const blocked = [], rows = [], errors = [];
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      blocked.push(route.request().url()); return route.abort();
    });
    await context.exposeBinding('__miraExcerptEvent', ({ frame }, row) => {
      if (frame.parentFrame()?.parentFrame()) rows.push(row);
    });
    await context.addInitScript(installActionExcerptObserver, { messageTypes: {}, targets: [], observeMarbleAim: true,
      observeLevelSequence: true, observeExtendedPlayerEvidence: true, observeGameCues: true });
    const page = await context.newPage();
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(origin);
    const owner = await page.locator('iframe').elementHandle(), classroom = await owner.contentFrame();
    const leaf = await classroom.locator('iframe').elementHandle(), game = await leaf.contentFrame();
    assert.deepEqual(await game.evaluate(() => [innerWidth, innerHeight]), [448, 192]);
    await game.locator('#start-btn').tap();
    const cdp = await context.newCDPSession(page);
    async function cue(id, level, progress) {
      const deadline = Date.now() + 6000;
      while (Date.now() < deadline) {
        const signal = rows.find(r => r.kind === 'game-cue' && r.status === 'playing' && r.cueId === id
          && r.state.level === level && r.state.progress === progress);
        const ready = signal && rows.find(r => r.kind === 'game-cue' && r.status === 'ready' && r.cueId === id
          && r.state.level === level && r.epochMs >= signal.epochMs);
        const ended = ready && rows.find(r => r.kind === 'audio' && r.event.type === 'ended' && r.event.trusted
          && r.epochMs >= signal.epochMs && r.epochMs <= ready.epochMs);
        if (ended) return { signal, ready, ended };
        await new Promise(resolve => setTimeout(resolve, 15));
      }
      assert.fail('Local fixture PCM did not naturally end for ' + id);
    }
    const shots = [], directions = new Set();
    for (const [level, config] of configs.entries()) {
      for (const [progress, value] of config.queue.entries()) {
        const heard = await cue('say-' + value, level, progress);
        const diagnostic = { corrections: [] };
        let shot;
        try {
          shot = await aimedMarbleInput(page, game, cdp, { input: 'action', holdMs: 70, settleMs: 150 },
            shots.length + 1, level, config, heard, diagnostic);
        } catch (error) {
          console.error(JSON.stringify({ level, progress, lastAngle: diagnostic.latest?.marble?.angle,
            lastControlsDisabled: diagnostic.latest?.controlsDisabled,
            corrections: diagnostic.corrections.map(({ down, up, before, after }) => ({
              down, up, from: before.marble.angle, to: after.marble.angle,
            })), touch: error.originalTouchObservation, errors }));
          throw error;
        }
        for (const row of shot.marbleAim.corrections) directions.add(row.marbleControl.input);
        assert.equal(shot.after.marble.targets[shot.after.marble.locked].value, value);
        assert.equal(shot.after.progress, progress + 1);
        for (const row of [...shot.marbleAim.corrections, shot]) {
          assert.equal(row.documentKey, shot.documentKey);
          assert.equal(row.marbleControl.geometry.samplePointsHit, true);
          assert.equal(row.down.pointerType, 'touch');
          assert.equal(row.up.pointerType, 'touch');
          assert.equal(row.down.pointerId, row.up.pointerId);
          assert.ok(row.down.trusted && row.up.trusted && row.down.ms <= row.up.ms);
        }
        shots.push(shot);
      }
      const praise = await cue('praise', level, config.queue.length);
      if (level + 1 < configs.length) {
        await game.locator(classicNextLevelButton).waitFor({ state: 'visible' });
        let next;
        try {
          next = await inputStep(page, game, cdp, { input: 'next-level', holdMs: 65, settleMs: 120 },
            shots.length + 1, level, praise);
        } catch (error) {
          console.error(JSON.stringify({ level, shots: shots.length, next: await game.locator(classicNextLevelButton).boundingBox(),
            touch: error.originalTouchObservation }));
          throw error;
        }
        assert.equal(next.after.level, level + 1);
      }
    }
    assert.equal(shots.length, 7);
    assert.deepEqual([...directions].sort(), ['left', 'right']);
    console.log('640×360, two frames: seven trusted fires, '
      + shots.reduce((sum, shot) => sum + shot.marbleAim.corrections.length, 0)
      + ' real steering touches, two real next-level touches; no external requests');
    assert.deepEqual(errors, []);
    assert.deepEqual(blocked, []);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
