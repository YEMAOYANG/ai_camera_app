// Course-source regression, not a Native rehearsal or a G6 receipt.
// Run only in an assigned browser window, with a frozen compiled body.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '../../../tools/prepublish_gateway_preview.mjs';

const bodyFile = process.env.MIRA_COURSEWARE_TEST_BODY;

function inspectTarget({ selector, forceHidden = false }) {
  const nodes = [...document.querySelectorAll(selector)], element = nodes[0];
  if (nodes.length !== 1) return { visible: false, count: nodes.length };
  const previous = element.hidden;
  if (forceHidden) element.hidden = true;
  try {
    const bounds = element.getBoundingClientRect(), style = getComputedStyle(element);
    let parentsVisible = true;
    for (let node = element; node; node = node.parentElement) {
      const own = getComputedStyle(node);
      if (node.hidden || own.display === 'none' || own.visibility !== 'visible' || Number(own.opacity) === 0) parentsVisible = false;
    }
    return { count: nodes.length, visible: parentsVisible && bounds.width > 0 && bounds.height > 0
      && bounds.left >= -.5 && bounds.top >= -.5 && bounds.right <= innerWidth + .5 && bounds.bottom <= innerHeight + .5,
    bounds: bounds.toJSON(), display: style.display, opacity: style.opacity,
    pointerEvents: style.pointerEvents, background: style.backgroundColor,
    teacherAnchor: element.hasAttribute('data-shore-teacher-anchor'), source: element.dataset.shoreAnchorFor };
  } finally { if (forceHidden) element.hidden = previous; }
}

test('declared teacher anchors are visible in their real prepare/result stages at all three sizes',
  { skip: !bodyFile, timeout: 45000 }, async t => {
    const workspace = process.env.MIRA_TASK_TMPDIR;
    assert.ok(workspace, 'use tools/task_tmp.py in an assigned browser window');
    const body = JSON.parse(await readFile(bodyFile, 'utf8'));
    const source = JSON.parse(await readFile(new URL('../lesson.json', import.meta.url), 'utf8'));
    const media = join(dirname(resolve(bodyFile)), 'media');
    const browser = await chromium.launch({ channel: 'chrome', args: ['--allow-file-access-from-files'] });
    const closeOnAbort = () => { void browser.close().catch(() => {}); };
    t.signal.addEventListener('abort', closeOnAbort, { once: true });
    let page;
    try {
      const context = await browser.newContext();
      context.setDefaultTimeout(5000);
      context.setDefaultNavigationTimeout(5000);
      page = await context.newPage();
      if (process.env.MIRA_COURSEWARE_PRIOR_BODY) {
        const priorFile = resolve(process.env.MIRA_COURSEWARE_PRIOR_BODY);
        const prior = JSON.parse(await readFile(priorFile, 'utf8'));
        assert.equal(prior.stage.name, body.stage.name);
        await page.setViewportSize({ width: 1280, height: 720 });
        for (const authored of source.scenes.filter(scene => scene.type === 'interactive')) {
          const scene = prior.scenes.find(item => item.id === 'scene-' + authored.key);
          const html = scene.content.html.replace(/\/api\/classroom-media\/[A-Za-z0-9_-]+\/media\/([A-Za-z0-9_.-]+)/g,
            (_whole, name) => pathToFileURL(join(dirname(priorFile), 'media', name)).href);
          const fixture = join(workspace, authored.key + '-prior.html');
          await writeFile(fixture, html);
          await page.goto(pathToFileURL(fixture).href);
          await page.waitForFunction(() => typeof window.K?.onState === 'function');
          const firstState = authored.script.find(step => step.setState).setState;
          await page.evaluate(state => window.postMessage({ type: 'SET_WIDGET_STATE', state }, '*'), firstState);
          await page.waitForFunction(() => window.K.game.current.autoLoop && window.K.game.current.paused);
          await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
          for (const step of authored.script.filter(step => step.highlight?.startsWith('#shore-'))) {
            const value = await page.evaluate(inspectTarget, { selector: step.highlight });
            assert.equal(value.count, 1);
            assert.equal(value.visible, false, 'the old wide-window hidden-target regression must reproduce');
            console.log(JSON.stringify({ mode: 'prior-regression-reproduced', selector: step.highlight, value }));
          }
        }
      }
      for (const [width, height] of [[1280, 720], [1000, 563], [640, 360]]) {
        await page.setViewportSize({ width, height });
        for (const authored of source.scenes.filter(scene => scene.type === 'interactive')) {
          const scene = body.scenes.find(item => item.id === 'scene-' + authored.key);
          assert.ok(scene?.content?.html, authored.key);
          const html = scene.content.html.replace(/\/api\/classroom-media\/[A-Za-z0-9_-]+\/media\/([A-Za-z0-9_.-]+)/g,
            (_whole, name) => pathToFileURL(join(media, name)).href);
          const fixture = join(workspace, authored.key + '.html');
          await writeFile(fixture, html);
          await page.goto(pathToFileURL(fixture).href);
          await page.waitForFunction(() => typeof window.K?.onState === 'function' && !!window.K.game?.current);
          const seen = [];
          async function visible(selector, phase) {
            await page.waitForFunction(selector => {
              const element = document.querySelector(selector);
              return element && !element.hidden && element.getBoundingClientRect().width > 0;
            }, selector, { timeout: 5000 });
            const value = await page.evaluate(inspectTarget, { selector });
            assert.equal(value.visible, true, JSON.stringify({ phase, selector, value }));
            if (value.teacherAnchor) {
              assert.equal(value.opacity, '1');
              assert.equal(value.pointerEvents, 'none');
              assert.equal(value.background, 'rgba(0, 0, 0, 0)');
              const entity = await page.evaluate(({ selector, source }) => {
                if (source.startsWith('#')) {
                  const node = document.querySelector(source);
                  if (!node || node.hidden) return null;
                  return node.getBoundingClientRect().toJSON();
                }
                const game = window.K.game.current, board = window.K.stage().getBoundingClientRect();
                let logical;
                if (selector === '#shore-delivery-owners') {
                  const columns = [...game.data.w.recipients.values()];
                  logical = { left: 253 + (Math.min(...columns) + .5) * 86 - 38, top: 153,
                    width: (Math.max(...columns) - Math.min(...columns)) * 86 + 76, height: 78 };
                } else if (selector === '#shore-delivery-carried' && game.data.w.carried !== null) {
                  // Exact token bounds from the approved template's actual draw call.
                  logical = { left: 1105.5, top: 242.5, width: 69, height: 69 };
                } else return null;
                return { left: board.left + logical.left * board.width / 1280,
                  top: board.top + logical.top * board.height / 720,
                  width: logical.width * board.width / 1280, height: logical.height * board.height / 720 };
              }, { selector, source: value.source });
              assert.ok(entity, 'teacher anchor must identify its actual rendered entity');
              for (const key of ['left', 'top', 'width', 'height']) {
                assert.ok(Math.abs(value.bounds[key] - entity[key]) <= .5,
                  JSON.stringify({ selector, key, anchor: value.bounds, entity }));
              }
              assert.equal((await page.evaluate(inspectTarget, { selector, forceHidden: true })).visible, false,
                'a present but hidden anchor must fail');
            }
            seen.push({ phase, selector, bounds: value.bounds, source: value.source });
          }
          for (const step of authored.script) {
            if (step.setState?.demo === false) break;
            if (step.setState) {
              await page.evaluate(state => window.postMessage({ type: 'SET_WIDGET_STATE', state }, '*'), step.setState);
              await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
              if (step.waitForDemoResult) {
                await page.waitForFunction(() => window.K.game.current.state === 'between'
                  && window.K.log.includes('demo:action:1'), null, { timeout: 15000 });
                await visible(authored.key === 'catch-the-shoes' ? '#shore-catch-basket' : '#shore-delivery-carried', 'result');
              }
            }
            if (step.highlight) {
              await page.evaluate(target => window.postMessage({ type: 'HIGHLIGHT_ELEMENT', target }, '*'), step.highlight);
              await visible(step.highlight, 'prepare');
            }
          }
          const errors = await page.evaluate(() => window.K.errs);
          assert.deepEqual(errors, []);
          console.log(JSON.stringify({ mode: 'course-source-anchor-regression', nativeAcceptance: false,
            scene: scene.id, viewport: [width, height], anchors: seen }));
        }
      }
    } catch (error) {
      if (page) await page.screenshot({ path: join(workspace, 'teacher-anchor-regression-failed.png') }).catch(() => {});
      throw error;
    } finally {
      t.signal.removeEventListener('abort', closeOnAbort);
      await browser.close();
    }
  });
