import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '../../../tools/prepublish_gateway_preview.mjs';
import { embedTextbookSceneMedia } from '../../../../openmaic-runtime/gateway/src/server.mjs';
import { browserFixtureOptions, launchBrowserFixture } from '../../../tools/tests/browser_test_support.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const own = path.join(root, 'courseware/lessons/fltrp-g1-lower-shorts-under-that-duck-teaching-v16');
const shaRelease = 'a2853e637a623bd3dc3477b80736844146b619812b2867e36abfd076bd3d0cbe';

test('frozen original action/port chain completes at the real horizontal rail and accepted vertical rails',
  browserFixtureOptions({ timeout: 55000 }), async () => {
    const bodyFile = process.env.MIRA_COURSEWARE_TEST_BODY;
    const native = process.env.MIRA_NATIVE_BUILD_SOURCE;
    assert.ok(bodyFile && native, 'pass the compiled candidate body and actual managed Native source');
    const workspace = process.env.MIRA_TASK_TMPDIR;
    const require = createRequire(path.join(native, 'package.json'));
    const { patchHtmlForIframe } = require(path.join(native, 'lib/utils/iframe.ts'));
    const { injectStudentActivityControls, planStudentActivityControls } = require(path.join(native, 'lib/interactive/student-activity-controls.ts'));
    const originalBytes = await readFile(bodyFile);
    const body = JSON.parse(originalBytes);
    const lesson = JSON.parse(await readFile(path.join(own, 'lesson.json')));
    const report = { mode: 'private-source-file-regression', actualGatewayObserved: false,
      actualStudentAcceptance: false, formalVoicedG6: false, originalAudioPlayback: false,
      sourceBodySha256: sha(originalBytes), releasePinBasis: 'prior actual release plus current source HTML SHA; fixture only',
      sourcePins: {}, cases: [], errors: [], networkAttempts: [], browserClosed: false };
    for (const file of ['pages/catch-the-shoes.js', 'pages/deliver-to-owners.js']) report.sourcePins[file] = sha(await readFile(path.join(own, file)));
    let browser;
    try {
      browser = await launchBrowserFixture(chromium, { channel: 'chrome', headless: true, args: ['--mute-audio'] });
      console.log(JSON.stringify({ event: 'browser-launched', nodePid: process.pid, workspace }));
      const context = await browser.newContext({ viewport: { width: 640, height: 360 }, hasTouch: true });
      await context.route('**/*', async route => {
        const url = route.request().url();
        if (/^(file:|data:|blob:|about:)/.test(url)) return route.continue();
        report.networkAttempts.push({ method: route.request().method(), url });
        return route.abort();
      });
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(error.message));
      for (const [width, height] of [[640, 204], [640, 360], [448, 192]]) {
        await page.setViewportSize({ width: 640, height: Math.max(360, height) });
        for (const [sceneId, template] of [['scene-catch-the-shoes', 'orchardCatch'], ['scene-deliver-to-owners', 'listenDelivery']]) {
          const scene = body.scenes.find(item => item.id === sceneId);
          assert.ok(scene);
          const name = sceneId.replace('scene-', '');
          const authored = lesson.scenes.find(item => item.key === name);
          assert.ok(authored);
          const key = shaRelease + ':' + sha(scene.content.html) + ':' + template + ':1';
          const box = { left: 0, top: 0, width, height };
          const plan = planStudentActivityControls(box, box, key, true);
          assert.ok(plan);
          const assets = [];
          const urls = new Set([...scene.content.html.matchAll(/\/api\/classroom-media\/[^"'<>\s]+/g)].map(match => match[0]));
          for (const url of urls) {
            const file = decodeURIComponent(url.split('/').at(-1));
            assert.equal(path.basename(file), file);
            const bytes = await readFile(path.join(path.dirname(bodyFile), 'media', file));
            assets.push({ path: url, mimeType: file.endsWith('.wav') ? 'audio/wav' : 'image/png', base64: bytes.toString('base64') });
          }
          const html = patchHtmlForIframe(injectStudentActivityControls(embedTextbookSceneMedia(scene.content.html, assets), key));
          const fixture = path.join(workspace, name + '-' + width + 'x' + height + '.html');
          await writeFile(fixture, '<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><iframe id="game" sandbox="allow-scripts" allow="autoplay" style="display:block;border:0;width:' + width + 'px;height:' + height + 'px"></iframe><script>document.getElementById("game").srcdoc=' + JSON.stringify(html).replaceAll('<', '\\u003c') + ';</script></body></html>');
          await page.goto(pathToFileURL(fixture).href);
          const game = page.frames().find(frame => frame !== page.mainFrame());
          assert.ok(game);
          await game.waitForFunction(() => !!window.K?.game?.current, null, { timeout: 5000 });
          await page.evaluate(({ key, plan }) => {
            window.events = [];
            window.send = data => document.querySelector('iframe').contentWindow.postMessage(data, '*');
            send({ type: 'mira:student-activity-controls', key, plan });
          }, { key, plan });
          const raf = () => game.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const runIndex = scene.actions.findIndex(action => action.type === 'widget_setState' && action.waitForDemoResult === true);
          assert.ok(runIndex > 0);
          const actionTrace = [];
          for (let i = 0; i < runIndex; i++) {
            const action = scene.actions[i];
            if (action.type === 'speech') continue;
            assert.ok(['widget_setState', 'widget_highlight'].includes(action.type));
            await page.evaluate(action => send(action.type === 'widget_setState'
              ? { type: 'SET_WIDGET_STATE', state: action.state }
              : { type: 'HIGHLIGHT_ELEMENT', target: action.target }), action);
            await raf();
            actionTrace.push({ ordinal: i + 1, id: action.id, type: action.type, sha256: sha(JSON.stringify(action)) });
          }
          const compact = width >= 420 && height >= 188 && plan.canvas.width / 1280 < .36;
          if (compact) await game.waitForFunction(() => [...document.querySelectorAll('.shore-picture')].some(element => !element.hidden), null, { timeout: 4000 });
          else await raf();
          const observe = () => game.evaluate(() => {
            const rect = element => element.getBoundingClientRect().toJSON();
            const game = K.game.current;
            return { state: game.state, paused: game.paused, progress: game.data.progress, errors: [...K.errs], board: rect(K.stage()),
              pictures: [...document.querySelectorAll('.shore-picture')].filter(element => !element.hidden).map(element => ({ id: element.id, box: rect(element) })),
              paintedVisuals: [...document.querySelectorAll('.shore-picture,.shore-anchor[data-shore-teacher-anchor],#shore-nina')].filter(element => !element.hidden && rect(element).width > 0).map(element => {
                const box = rect(element), css = getComputedStyle(element);
                const width = css.outlineStyle === 'none' ? 0 : parseFloat(css.outlineWidth) || 0;
                const offset = parseFloat(css.outlineOffset) || 0, outset = Math.max(0, width + offset);
                return { id: element.id, box, outlineWidth: width, outlineOffset: offset,
                  paint: { left: box.left - outset, top: box.top - outset, width: box.width + 2 * outset, height: box.height + 2 * outset } };
              }),
              controls: [...document.querySelectorAll('.arc-key')].filter(element => rect(element).width > 0).map(element => ({ aria: element.getAttribute('aria-label'), box: rect(element) })),
              target: document.querySelector('#game-target') ? rect(document.querySelector('#game-target')) : null,
              landing: document.querySelector('#shore-catch-landing') ? { hidden: document.querySelector('#shore-catch-landing').hidden, box: rect(document.querySelector('#shore-catch-landing')) } : null };
          });
          const before = await observe();
          const prefix = name + '-' + width + 'x' + height;
          await page.screenshot({ path: path.join(workspace, prefix + '-prepared.png') });
          await page.evaluate(action => {
            const channel = new MessageChannel();
            window.resultPort = channel.port1;
            channel.port1.onmessage = ({ data }) => {
              events.push({ data, epochMs: performance.timeOrigin + performance.now() });
              if (data.status === 'recording-ready') channel.port1.postMessage({ type: 'release' });
              if (data.status === 'frame-rendered') channel.port1.postMessage({ type: 'accepted' });
            };
            document.querySelector('iframe').contentWindow.postMessage({ type: 'SET_WIDGET_STATE', state: action.state,
              waitForDemoResult: true, waitForRecording: true }, '*', [channel.port2]);
          }, scene.actions[runIndex]);
          await page.waitForFunction(() => events.some(item => ['frame-rendered', 'unavailable'].includes(item.data.status)), null, { timeout: 7000 });
          const messages = await page.evaluate(() => events);
          const after = await observe();
          await page.screenshot({ path: path.join(workspace, prefix + '-result.png') });
          const row = { sceneId, width, height, plan, actionTrace, runActionId: scene.actions[runIndex].id, before, after, messages };
          report.cases.push(row);
          assert.deepEqual(after.errors, []);
          assert.equal(after.state, 'between');
          assert.ok(after.progress >= 1);
          assert.deepEqual(messages.map(item => item.data.status), ['recording-ready', 'frame-rendered']);
          const overlaps = (a, b) => Math.min(a.left + a.width, b.left + b.width) > Math.max(a.left, b.left)
            && Math.min(a.top + a.height, b.top + b.height) > Math.max(a.top, b.top);
          for (const stage of [before, after]) {
            for (const control of stage.controls) assert.ok(control.box.width >= 44 && control.box.height >= 44);
            for (const picture of stage.pictures) {
              assert.ok(picture.box.width >= 64 && picture.box.height === 86 && picture.box.left >= 0 && picture.box.top >= 0
                && picture.box.right <= width && picture.box.bottom <= height);
              for (const control of stage.controls) assert.equal(overlaps(picture.box, control.box), false);
              for (const other of stage.pictures) if (other !== picture) assert.equal(overlaps(picture.box, other.box), false);
            }
            for (const visual of stage.paintedVisuals) for (const control of stage.controls) assert.equal(overlaps(visual.paint, control.box), false,
              JSON.stringify({ visual, control, width, height }));
          }
          if (template === 'orchardCatch') {
            assert.equal(before.landing.hidden, false);
            assert.ok(before.target.width > 0 && before.target.height > 0);
            assert.equal(after.landing.hidden, false);
          }
          console.log(JSON.stringify({ case: prefix, result: 'real-frame-rendered', beforeBoard: before.board, progress: after.progress }));
        }
      }
      assert.deepEqual(report.errors, []);
      assert.deepEqual(report.networkAttempts, []);
      assert.equal(sha(await readFile(bodyFile)), report.sourceBodySha256);
    } finally {
      if (browser) await browser.close();
      report.browserClosed = true;
      await writeFile(path.join(workspace, 'layout-compatibility.original.json'), JSON.stringify(report, null, 2) + '\n');
    }
  });
