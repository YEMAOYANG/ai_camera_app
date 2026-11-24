import assert from 'node:assert/strict';
import { statfs } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { chromium } from '../../../student-web/node_modules/playwright/index.mjs';
import { captureDemoPlayback, compareDemoPlayback, identifyResultPicture, planDemoPlayback,
  resultPictureMatches } from '../demo_playback.mjs';

const require = createRequire(new URL('../../../student-web/package.json', import.meta.url));

const audioSha256 = 'a'.repeat(64);
const imageSha256 = 'b'.repeat(64);
const alternativeSha256 = 'd'.repeat(64);
const bodyFileSha256 = 'c'.repeat(64);
const alias = 'private-exact-preview';
const mediaPrefix = '/api/classroom-media/' + alias + '/media/';
const sceneId = 'scene-place-box';
const actionId = 'place-box-8';
const image = 'pic-' + imageSha256 + '.png';
const alternative = 'pic-' + alternativeSha256 + '.png';
const audioPath = mediaPrefix + 'tts-' + actionId + '-' + audioSha256 + '.wav';
const imagePath = mediaPrefix + image;
const plan = { bodyFileSha256, sceneId, checks: [
  { actionId, phase: 'demo', image, box: [70, 80, 140, 150], alternatives: [{ image: alternative }] },
] };
const scene = { id: sceneId, type: 'interactive', content: {
  html: '<script>const pictures=' + JSON.stringify([imagePath, mediaPrefix + alternative]) + ';</script>',
},
  actions: [{ id: actionId, type: 'speech', audioUrl: audioPath }, { id: 'place-box-9', type: 'speech' }] };
const binding = { bodyFileSha256, classroomId: alias, projection: { scenes: [scene] } };
const [check] = planDemoPlayback(binding, plan).checks;
const media = [{ path: audioPath, sha256: audioSha256, requests: 1 }, { path: imagePath, sha256: imageSha256, requests: 1 }];
const observed = (visibleFrom = 80) => [50, 60, 70, 80, 90, 100, 110, 120, 130]
  .map(ms => ({ ms, matches: ms >= visibleFrom, pictureIdentity: ms >= visibleFrom ? 'confirmed' : 'not_matched' }));
const clip = startedMs => ({ audioPath, startedMs });

test('only evaluates an explicitly selected recorded action in the verified body and scene', () => {
  assert.deepEqual(planDemoPlayback(binding, plan).checks, [check]);
  assert.throws(() => planDemoPlayback(binding, { ...plan, bodyFileSha256: 'd'.repeat(64) }), /exact frozen body/);
  assert.throws(() => planDemoPlayback(binding, { ...plan, sceneId: 'another-scene' }), /scene is absent/);
  assert.throws(() => planDemoPlayback(binding, { ...plan, checks: [{ ...plan.checks[0], actionId: 'place-box-9' }] }),
    /own exact recorded audio/);
  assert.throws(() => planDemoPlayback(binding, { ...plan, checks: [{ ...plan.checks[0], image: 'pic-' + 'f'.repeat(64) + '.png' }] }),
    /registered pictures in the exact scene/);
  assert.throws(() => planDemoPlayback(binding, { ...plan, checks: [
    { ...plan.checks[0], alternatives: [{ image: 'pic-' + 'f'.repeat(64) + '.png' }] },
  ] }), /registered pictures in the exact scene/);
  assert.throws(() => planDemoPlayback(binding, { ...plan, checks: [
    { ...plan.checks[0], alternatives: [{ image: alternative, region: [0.8, 0, 0.3, 1] }] },
  ] }), /normalized result contrast region/);
  const repeatedReference = { ...plan.checks[0], alternatives: [{ image }, { image: alternative }] };
  assert.deepEqual(planDemoPlayback(binding, { ...plan, checks: [repeatedReference] }).checks, [check]);
});

test('flags original audio before the first visible result', () => {
  const result = compareDemoPlayback(check, [clip(75)], observed(90), media);
  assert.equal(result.status, 'audio_before_result');
  assert.equal(result.passed, false);
});

test('accepts original audio when confirmed frames bracket its start', () => {
  const result = compareDemoPlayback(check, [clip(105)], observed(), media);
  assert.equal(result.status, 'result_visible_at_start');
  assert.equal(result.passed, true);
});

test('same audio path stays insufficient when bytes or frame evidence are missing', () => {
  for (const [clips, spans, hashes] of [
    [[], observed(), media],
    [[{ ...clip(110), audioPath: audioPath + '-different' }], observed(), media],
    [[clip(110), clip(120)], observed(), media],
    [[clip(110)], [], media],
    [[clip(110)], observed(), [media[0], { ...media[1], sha256: 'd'.repeat(64) }]],
  ]) {
    const result = compareDemoPlayback(check, clips, spans, hashes);
    assert.equal(result.status, 'insufficient_evidence');
    assert.equal(result.passed, false);
  }
});

test('paint uncertainty and an invisible gap at the narration boundary never pass', () => {
  const gaps = [
    [clip(75), observed()],
    [clip(90), observed()],
    [clip(105), observed().filter(frame => frame.ms !== 100 && frame.ms !== 110)],
    [clip(105), observed().map(frame => frame.ms === 100
      ? { ...frame, matches: false, pictureIdentity: 'not_matched' } : frame)],
  ];
  for (const [audio, frames] of gaps) {
    assert.equal(compareDemoPlayback(check, [audio], frames, media).status, 'timing_uncertain');
  }
});

test('uniformly sparse frames and a separate dropped frame do not widen the boundary proof', () => {
  const known = ms => ({ ms, matches: true, pictureIdentity: 'confirmed' });
  const sparse = [0, 100, 200, 300, 400, 500].map(known);
  assert.equal(compareDemoPlayback(check, [clip(250)], sparse, media).status, 'timing_uncertain');
  const gap = [20, 30, 40, 50, 60, 90, 100, 110, 190, 200].map(known);
  assert.equal(compareDemoPlayback(check, [clip(75)], gap, media).status, 'timing_uncertain');
});

test('buffer recovery and pause/resume stay in one episode; replay starts another', () => {
  class Media {
    listeners = new Map();
    src = 'http://127.0.0.1:2200' + audioPath;
    paused = true;
    ended = false;
    currentTime = 0;
    duration = 2;
    volume = 1;

    addEventListener(name, callback) {
      this.listeners.set(name, callback);
    }

    play() {
      this.paused = false;
      this.ended = false;
    }

    send(name, timeStamp) {
      this.listeners.get(name)?.({ timeStamp, isTrusted: true });
    }
  }
  const window = {};
  window.top = window;
  const document = { baseURI: 'http://127.0.0.1:2200', querySelector: () => ({}) };
  runInNewContext(`(${captureDemoPlayback.toString()})({ sceneId, checks: [check] })`, {
    URL, window, document, sceneId, check, HTMLMediaElement: Media, HTMLAudioElement: Media,
    performance: { timeOrigin: 1000 },
  });
  const element = new Media();
  element.play();
  element.play();
  element.send('playing', 10);
  element.currentTime = 0.6;
  element.send('timeupdate', 610);
  element.send('playing', 625);
  element.paused = true;
  element.play();
  element.send('playing', 660);
  assert.equal(window.__miraDemoCapture.clips.length, 1);
  assert.equal(window.__miraDemoCapture.clips[0].startedMs, 1010);

  element.ended = true;
  element.send('ended', 2020);
  element.currentTime = 0;
  element.play();
  element.send('playing', 2050);
  assert.equal(window.__miraDemoCapture.clips.length, 2);
  assert.equal(window.__miraDemoCapture.clips[1].startedMs, 3050);
});

function sampleCard(width, height) {
  const palette = [[180, 55, 32], [53, 82, 160], [95, 153, 82], [249, 220, 119]];
  const expected = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = (y * width + x) * 4;
    expected.set([...palette[Number(x >= width / 2) + 2 * Number(y >= height / 2)], 255], index);
  }
  return expected;
}

test('visually similar wrong results cannot pass on the background and border', () => {
  const width = 45, height = 26;
  const expected = sampleCard(width, height);
  const wrong = Buffer.from(expected);
  for (const y of [9, 10]) for (const x of [35, 36, 39, 40]) {
    wrong.set([32, 24, 18, 255], (y * width + x) * 4);
  }
  assert.equal(resultPictureMatches(wrong, expected, width, height), true,
    'The old whole-card visual test accepts the incompatible result');
  const candidates = [{ imageSha256: alternativeSha256, region: [0.65, 0.28, 0.31, 0.3], pixels: wrong }];
  const good = identifyResultPicture(expected, expected, candidates, width, height);
  const bad = identifyResultPicture(wrong, expected, candidates, width, height);
  assert.equal(good.pictureIdentity, 'confirmed');
  assert.equal(bad.pictureIdentity, 'different_picture');
  const framed = evidence => observed().map(item => ({ ms: item.ms, ...evidence }));
  assert.equal(compareDemoPlayback(check, [clip(105)], framed(good), media).status, 'result_visible_at_start');
  assert.equal(compareDemoPlayback(check, [clip(105)], framed(bad), media).status, 'different_picture_at_start');
  const insufficient = identifyResultPicture(expected, expected, [{ ...candidates[0], pixels: expected }], width, height);
  assert.equal(compareDemoPlayback(check, [clip(105)], framed(insufficient), media).status, 'ambiguous_picture');
  const undeclared = identifyResultPicture(expected, expected, [], width, height);
  assert.equal(compareDemoPlayback(check, [clip(105)], framed(undeclared), media).status, 'ambiguous_picture');
});

test('actual top-level pixels reject a covered iframe, transparent paint and same-frame overwrite', async t => {
  const disk = await statfs(process.env.MIRA_TASK_TMPDIR ?? process.cwd());
  if (disk.bavail * disk.bsize < 5 * 1024 ** 3) return t.skip('Less than 5 GiB for browser verification');
  const sharp = require('sharp');
  const width = 80, height = 48;
  const expected = sampleCard(width, height);
  const png = await sharp(expected, { raw: { width, height, channels: 4 } }).png().toBuffer();
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    await page.setContent('<iframe style="position:absolute;left:70px;top:90px;width:80px;height:48px;border:0"'
      + ' srcdoc="<style>body{margin:0}</style><canvas width=80 height=48></canvas>"></iframe>'
      + '<div id="cover" hidden style="position:absolute;left:70px;top:90px;width:80px;height:48px;background:#333"></div>');
    const painted = async mode => {
      await page.locator('#cover').evaluate((element, cover) => { element.hidden = !cover; }, mode === 'cover');
      await page.frameLocator('iframe').locator('canvas').evaluate(async (canvas, { mode, url }) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        const context = canvas.getContext('2d');
        context.globalAlpha = 1;
        context.fillStyle = '#333';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.globalAlpha = mode === 'transparent' ? 0 : 1;
        context.drawImage(image, 0, 0);
        if (mode === 'overwrite') context.fillRect(0, 0, canvas.width, canvas.height);
      }, { mode, url: 'data:image/png;base64,' + png.toString('base64') });
      const shot = await page.screenshot({ clip: { x: 70, y: 90, width, height } });
      const pixels = await sharp(shot).ensureAlpha().raw().toBuffer();
      return resultPictureMatches(pixels, expected, width, height);
    };
    assert.equal(await painted('visible'), true);
    for (const negative of ['cover', 'transparent', 'overwrite']) assert.equal(await painted(negative), false, negative);
  } finally {
    await browser.close();
  }
});
