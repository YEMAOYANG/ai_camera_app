"""Exercise the teacher's result port in a real opaque-origin courseware iframe."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import unittest

from courseware.kit import page
from courseware.tools import autoplay


TWO_ARGUMENT_STATE_WRAPPER = """
const setState = K.onState;
K.onState = (state, content) => setState(state, content);
"""


GAME = """
K.game({
  demoOnce: true,
  reset(g) { g.data = { elapsed: 0, result: false, resets: (g.data.resets || 0) + 1 }; },
  update(g, dt) {
    if (!g.auto) return;
    g.data.elapsed += dt;
    if (g.data.elapsed >= 0.7 && !g.data.result) {
      g.data.result = true;
      g.demoAction();
    }
  },
  draw(g, context) {
    context.fillStyle = g.data.result ? '#1ba84e' : '#243555';
    context.fillRect(0, 0, 1280, 720);
  }
});
"""

RUN = r"""
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { chromium } = require(process.argv[1] + '/node_modules/playwright-core');

(async () => {
  const fixture = JSON.parse(readFileSync(0, 'utf-8'));
  const pages = new Map([['/game', fixture.synthetic], ['/listen-delivery', fixture.approved]]);
  const server = createServer((request, reply) => {
    reply.setHeader('content-type', 'text/html; charset=utf-8');
    const gamePath = request.url === '/example' ? '/listen-delivery' : '/game';
    reply.end(pages.get(request.url) ?? '<!doctype html><body style="margin:0"><iframe ' +
      'sandbox="allow-scripts" src="' + gamePath + '" style="border:0;width:640px;height:360px"></iframe>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.argv[2] });
    const view = await browser.newPage({ viewport: { width: 640, height: 360 } });
    const errors = [];
    view.on('pageerror', error => errors.push(error.message));
    await view.route('**/*', route =>
      route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await view.goto(origin);
    const child = view.frames().find(frame => frame.url() === origin + '/game');
    assert.ok(child);
    await child.waitForFunction(() => window.K?.game?.status()?.state === 'play');
    const inspect = () => child.evaluate(() => {
      const g = K.game.current;
      return { elapsed: g.data.elapsed, result: g.data.result, resets: g.data.resets, state: g.state };
    });
    const installBridge = () => view.evaluate(() => {
      const target = document.querySelector('iframe').contentWindow;
      window.attempts = [];
      window.prepare = state => target.postMessage({ type: 'SET_WIDGET_STATE', state }, '*');
      window.release = (state = { pause: false }) => {
        const channel = new MessageChannel();
        const attempt = { port: channel.port1, results: [], started: performance.now() };
        attempts.push(attempt);
        channel.port1.onmessage = ({ data }) => {
          attempt.results.push({ data, elapsed: performance.now() - attempt.started });
        };
        target.postMessage({ type: 'SET_WIDGET_STATE', state, waitForDemoResult: true },
          '*', [channel.port2]);
      };
    });

    await installBridge();

    // An ordinary child/autoplay session cannot qualify as a teacher demonstration.
    await child.evaluate(() => K.game.autoplay(true));
    await view.evaluate(() => release());
    await view.waitForFunction(() => attempts[0].results.length === 1);
    assert.equal(await view.evaluate(() => attempts[0].results[0].data.status), 'unavailable');

    await view.evaluate(() => prepare({ demo: true, pause: true }));
    await child.waitForFunction(() => K.game.current.autoLoop && K.game.current.paused);
    const held = await inspect();
    await view.evaluate(() => release());
    await child.waitForFunction(() => K.game.current.data.elapsed >= 0.31);
    assert.equal(await view.evaluate(() => attempts[1].results.length), 0);
    await view.evaluate(() => {
      attempts[1].port.postMessage({ type: 'cancel' });
      attempts[1].port.close();
    });
    await child.waitForFunction(() => K.game.current.paused);
    assert.equal((await inspect()).result, false);

    // Releasing a paused run resumes it without resetting the child's picture.
    await view.evaluate(() => release());
    await view.waitForFunction(() => attempts[2].results.length === 1);
    assert.deepEqual(await view.evaluate(() => attempts[2].results[0].data),
      { type: 'mira:widget-demo-result', status: 'frame-rendered', level: 1 });
    const painted = await inspect();
    assert.equal(painted.state, 'between');
    assert.equal(painted.resets, held.resets);
    assert.ok(painted.elapsed >= 0.7);
    assert.equal(await view.evaluate(() => attempts[1].results.length), 0);

    // Decode an actual 640x360 compositor screenshot in Chrome.
    const png = (await view.screenshot()).toString('base64');
    const pixel = await view.evaluate(async encoded => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + encoded;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext('2d');
      context.drawImage(image, 320, 180, 1, 1, 0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data];
    }, png);
    assert.deepEqual(pixel, [27, 168, 78, 255]);

    // Retrying after a lost/expired receipt has to do a new first successful action.
    await view.evaluate(() => release());
    await child.waitForFunction(resets => K.game.current.data.resets === resets + 1, painted.resets);
    assert.equal(await view.evaluate(() => attempts[3].results.length), 0);
    await view.waitForFunction(() => attempts[3].results.length === 1);
    assert.equal((await inspect()).result, true);
    assert.ok(await view.evaluate(() => attempts[3].results[0].elapsed > 650));

    // A fresh authored demo without a pause key must work after a real cancel.
    await view.evaluate(() => release({ demo: true }));
    await child.waitForFunction(() => !K.game.current.paused && K.game.current.data.elapsed > 0.1);
    await view.evaluate(() => {
      attempts[4].port.postMessage({ type: 'cancel' });
      attempts[4].port.close();
    });
    await child.waitForFunction(() => K.game.current.paused);
    await view.evaluate(() => release({ demo: true }));
    await view.waitForFunction(() => attempts[5].results.length === 1);
    assert.equal(await view.evaluate(() => attempts[5].results[0].data.status), 'frame-rendered');
    assert.equal(await view.evaluate(() => attempts[4].results.length), 0);
    assert.equal((await inspect()).result, true);
    assert.deepEqual(await child.evaluate(() => K.errs), []);

    // The actual approved example must also work through its two-argument wrapper.
    await view.goto(origin + '/example');
    const example = view.frames().find(frame => frame.url() === origin + '/listen-delivery');
    assert.ok(example);
    await example.waitForFunction(() => window.K?.game?.current?.data?.w);
    await installBridge();
    await view.evaluate(() => prepare({ demo: true, pause: true, level: 1 }));
    await example.waitForFunction(() => K.game.current.autoLoop && K.game.current.paused);
    const resultArea = { x: 550, y: 118, width: 40, height: 38 };
    const beforePickup = await view.screenshot({ clip: resultArea });
    await view.evaluate(() => release());
    await view.waitForFunction(() => attempts[0].results.length === 1);
    assert.equal(await view.evaluate(() => attempts[0].results[0].data.status), 'frame-rendered');
    const pickup = await example.evaluate(() => {
      const g = K.game.current;
      return [g.state, g.level, g.data.progress, g.data.total, g.data.w.carried, K.errs];
    });
    assert.deepEqual(pickup, ['between', 0, 1, 0, fixture.item, []]);
    assert.notDeepEqual(await view.screenshot({ clip: resultArea }), beforePickup);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
"""


class TeacherDemoResultBrowserTest(unittest.TestCase):
    def test_reports_a_successful_demo_frame_through_a_wrapped_game(self):
        chrome = Path(os.environ.get('MIRA_CHROME_BIN', autoplay.CHROME))
        node = shutil.which('node')
        try:
            playwright = autoplay._playwright_dir()
        except RuntimeError:
            playwright = None
        if not node or not playwright or not chrome.is_file():
            self.skipTest('node, playwright-core and Chrome are required')
        root = Path(__file__).resolve().parents[3]
        example = root / 'courseware/kit/examples/classic-arcade/listen-delivery.json'
        config = json.loads(example.read_text())
        item = config['levels'][0]['orders'][0][0]
        for name in ('title', 'template', 'draft', 'art'):
            config.pop(name, None)
        anchors = ''.join(f'<div id="game-{role}"></div>' for role in ('goal', 'player', 'target'))
        fixture = {
            'synthetic': page.page('Teacher demonstration', '', '', GAME + TWO_ARGUMENT_STATE_WRAPPER),
            'approved': page.page('Approved listenDelivery example', anchors, '',
                                  f'K.game(K.gameTemplates.listenDelivery({json.dumps(config)}));'
                                  + TWO_ARGUMENT_STATE_WRAPPER),
            'item': item,
        }
        result = subprocess.run([node, '-e', RUN, str(playwright), str(chrome)],
                                input=json.dumps(fixture),
                                capture_output=True, text=True, timeout=35)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
