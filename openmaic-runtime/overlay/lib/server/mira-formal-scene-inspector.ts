import { inspectExploration, projectFormalFrameRect, validateExploration } from './mira-formal-exploration';
import { prepareFormalQuizScreenshot } from './mira-formal-quiz-screenshot';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { registeredCourseStorageFile, readCourseStorageAsset } from './course-storage-registry';
import path from 'node:path';
import os from 'node:os';
import { chromium, type Browser, type Frame, type Locator, type Page } from 'playwright-core';
import type {
  FormalInteractionProbe,
  FormalSceneInspectionInput,
  FormalSceneInspectionResult,
} from '@/lib/types/formal-scene-inspection';
import {
  qualitySceneProjection,
  qualitySha,
  qualitySnapshot,
  QUALITY_VIEWPORTS,
} from './mira-formal-quality-contract';
import { probeStageAccess } from './agent-runtime/curriculum-tools';
import { getAgentSessionStore } from './agent-runtime/store';
import { getOwnerScopedDocumentStore } from './agent-runtime/owner-scoped-documents';
import type { AppDocumentOutline } from '@/lib/document-store/persistence-types';
import { CLASSROOMS_DIR } from './classroom-storage';
import {
  FORMAL_PREVIEW_HEADER,
  FORMAL_PREVIEW_ROUTE,
  FORMAL_QUALITY_DIR,
  registerFormalPreview,
  releaseFormalPreview,
} from './mira-formal-preview-snapshot';
import { observeFormalSceneDom } from './mira-formal-scene-dom';
import {
  isFormalInspectionRequestAllowed,
  formalInspectionContentSecurityPolicy,
} from './mira-formal-inspection-network';

export type { FormalInteractionProbe, FormalSceneInspectionInput, FormalSceneInspectionResult };
const byteSha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const MAX_DURATION_MS = 40_000;
const shortUrl = (raw: string) => {
  try {
    const url = new URL(raw);
    return `${url.origin}${url.pathname}`.slice(0, 250);
  } catch {
    return '(invalid URL)';
  }
};

export function formalInspectionConfiguration() {
  const executablePath = process.env.MIRA_FORMAL_QA_BROWSER_PATH ?? '';
  const url = new URL(process.env.MIRA_FORMAL_QA_BASE_URL || 'http://127.0.0.1:3100');
  if (
    !path.isAbsolute(executablePath) ||
    !['http:', 'https:'].includes(url.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('FORMAL_QUALITY_RENDERER_NOT_CONFIGURED');
  return { executablePath, baseOrigin: url.origin };
}

function assertProbes(probes: readonly FormalInteractionProbe[]) {
  if (probes.length > 4) throw new Error('FORMAL_QUALITY_TOO_MANY_PROBES');
  for (const probe of probes) {
    if (probe.exploration) validateExploration(probe.exploration);
    if (
      !/^[A-Za-z0-9_-]{1,60}$/.test(probe.id) ||
      !['click', 'fill', 'range', 'select'].includes(probe.action) ||
      !probe.selector ||
      probe.selector.length > 300 ||
      !probe.expect?.selector ||
      probe.expect.selector.length > 300 ||
      (probe.value?.length ?? 0) > 500 ||
      (probe.expect.textIncludes?.length ?? 0) > 500 ||
      (probe.expect.valueEquals?.length ?? 0) > 500 ||
      (probe.expect.textIncludesAll !== undefined &&
        (!Array.isArray(probe.expect.textIncludesAll) || probe.expect.textIncludesAll.length > 4 ||
          probe.expect.textIncludesAll.some(value => typeof value !== 'string' || !value.trim() || value.length > 500))) ||
      !Object.keys(probe.expect).some((key) => key !== 'selector')
    )
      throw new Error('FORMAL_QUALITY_PROBE_INVALID');
  }
}

async function assertOwnership(input: FormalSceneInspectionInput) {
  const access = await probeStageAccess(input.ownerId, input.stage.id);
  const session = await (await getAgentSessionStore()).getSession(input.sessionId);
  if (access.kind !== 'owned' || !session || session.ownerId !== input.ownerId)
    throw new Error('FORMAL_QUALITY_SNAPSHOT_NOT_OWNED');
  const document = await (
    await getOwnerScopedDocumentStore(input.ownerId)
  ).loadDocument(input.stage.id);
  // New-course sessions keep an immutable placeholder stageId. The persisted
  // document producerRef, not that conversation seed, binds the created course.
  const outline = document?.outline as AppDocumentOutline | undefined;
  if (
    !document ||
    document.stage.id !== input.stage.id ||
    outline?.producer !== 'server-job' ||
    outline.producerRef !== input.sessionId ||
    !document.scenes.some((scene) => scene.id === input.scene.id)
  )
    throw new Error('FORMAL_QUALITY_PRODUCER_MISMATCH');
}

async function awaitPaint(target: Page | Frame) {
  await target.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images).map((image) =>
        image.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              image.addEventListener('load', () => resolve(), { once: true });
              image.addEventListener('error', () => resolve(), { once: true });
              setTimeout(resolve, 3000);
            }),
      ),
    );
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
}

/** Executes only in the disposable, owned preview. No narration or student events. */
async function inspectVideoPlayback(target: Page | Frame) {
  return target.evaluate(async () => {
    const videos = Array.from(document.querySelectorAll('video'));
    const results: Array<{ id: string; passed: boolean; message: string }> = [];
    if (videos.length > 4)
      return [{ id: 'video-playback', passed: false, message: 'Too many videos in one scene.' }];
    for (const [index, video] of videos.entries()) {
      const until = (condition: () => boolean) =>
        new Promise<void>((resolve, reject) => {
          const start = performance.now();
          const poll = () => {
            if (video.error) return reject(new Error(`Media decode error ${video.error.code}`));
            if (condition()) return resolve();
            if (performance.now() - start > 4000)
              return reject(new Error('Media playback did not advance.'));
            setTimeout(poll, 40);
          };
          poll();
        });
      try {
        video.muted = true;
        video.loop = false;
        video.preload = 'auto';
        await until(
          () => video.readyState >= 2 && video.videoWidth > 0 && Number.isFinite(video.duration),
        );
        for (let pass = 0; pass < 2; pass++) {
          video.pause();
          video.currentTime = 0;
          await Promise.all([video.play(), until(() => video.currentTime >= 0.2)]);
        }
        results.push({
          id: `video-playback-${index}`,
          passed: true,
          message: `Decoded ${video.videoWidth}x${video.videoHeight}, ${video.duration.toFixed(2)}s; playback and replay advanced.`,
        });
      } catch (error) {
        results.push({
          id: `video-playback-${index}`,
          passed: false,
          message: error instanceof Error ? error.message : 'Video playback failed.',
        });
      } finally {
        video.pause();
      }
    }
    return results;
  });
}

/** Chromium's cross-process iframe coordinates can omit the host CSS scale.
 * Project the actual DOM point through the preview host, retaining real mouse
 * input and hit tests in both documents. Never synthesize a DOM click. */
async function clickLocalControl(target: Page | Frame, control: Locator, mode: 'pointer' | 'touch' = 'pointer') {
  if (!('frameElement' in target)) {
    if (mode === 'touch') await control.tap({timeout:2000});
    else await control.click({ timeout: 2000 });
    return;
  }
  await control.waitFor({ state: 'visible', timeout: 2000 });
  if (!(await control.isEnabled())) throw new Error('probe control is disabled');
  await control.scrollIntoViewIfNeeded({ timeout: 2000 });
  const local = await control.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      x < 0 ||
      y < 0 ||
      x >= window.innerWidth ||
      y >= window.innerHeight ||
      !element.contains(document.elementFromPoint(x, y))
    )
      throw new Error('probe control is outside the viewport or covered');
    return { x, y };
  });
  const point = await projectFormalFrameRect(target, { ...local, width: 0, height: 0 });
  if (mode === 'touch') await target.page().touchscreen.tap(point.x, point.y);
  else await target.page().mouse.click(point.x, point.y);
}

async function runProbe(target: Page | Frame, probe: FormalInteractionProbe, inputMode: 'pointer' | 'touch' = 'pointer') {
  // native querySelector rejects Playwright's non-CSS selector engines. Scope
  // is this snapshot's document, never another browser tab or a student frame.
  await target.evaluate(
    ({ selector, expected, distinctFeedback }) => {
      const control = document.querySelector(selector);
      const feedback = document.querySelector(expected);
      if (!control || !feedback)
        throw new Error('probe target absent');
      if (distinctFeedback && (control === feedback || control.contains(feedback) || feedback.contains(control) ||
          ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA'].includes(feedback.tagName)))
        throw new Error('probe feedback must be separate from the control');
    },
    { selector: probe.selector, expected: probe.expect.selector, distinctFeedback: probe.expect.distinctFeedback },
  );
  const before = await target
    .locator(probe.expect.selector)
    .first()
    .evaluate((element) =>
      JSON.stringify({
        text: (element as HTMLElement).innerText,
        html: element.outerHTML,
        value: (element as HTMLInputElement).value,
        checked: (element as HTMLInputElement).checked,
      }),
    );
  const control = target.locator(probe.selector).first();
  const tag = await control.evaluate((element) => ({
    tag: element.tagName.toLowerCase(),
    type: element.getAttribute('type'),
  }));
  if (tag.tag === 'a' || tag.type === 'file' || tag.type === 'submit' || tag.type === 'image')
    throw new Error('probe action is not a local control');
  if (probe.action === 'click') await clickLocalControl(target, control, inputMode);
  else if (probe.action === 'fill') await control.fill(probe.value ?? '', { timeout: 2000 });
  else if (probe.action === 'select')
    await control.selectOption(probe.value ?? '', { timeout: 2000 });
  else {
    if (tag.tag !== 'input' || tag.type !== 'range') throw new Error('range input required');
    await control.evaluate((element, value) => {
      (element as HTMLInputElement).value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    }, probe.value ?? '');
  }
  await target.waitForFunction(
    ({ selector, expect, before }) => {
      const element = document.querySelector(selector) as HTMLInputElement | null;
      if (!element) return false;
      const state = JSON.stringify({
        text: element.innerText,
        html: element.outerHTML,
        value: element.value,
        checked: element.checked,
      });
      return (
        (expect.textIncludes === undefined || element.innerText.includes(expect.textIncludes)) &&
        (expect.textIncludesAll === undefined || expect.textIncludesAll.every(value => element.innerText.includes(value))) &&
        (!expect.distinctFeedback || (element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0 &&
          getComputedStyle(element).visibility !== 'hidden' && getComputedStyle(element).display !== 'none' &&
          (!element.checkVisibility || element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) &&
          element.innerText.trim() !== JSON.parse(before).text?.trim())) &&
        (expect.valueEquals === undefined || element.value === expect.valueEquals) &&
        (expect.checked === undefined || element.checked === expect.checked) &&
        (!expect.changed || state !== before)
      );
    },
    { selector: probe.expect.selector, expect: probe.expect, before },
    { timeout: 2500 },
  );
  if (probe.exploration) return inspectExploration(target, probe.exploration, inputMode, async (selector,mode) => {
    const targetControl = target.locator(selector);
    const box = await targetControl.boundingBox();
    if (!box || box.width < 44 || box.height < 44) throw new Error('exploration controls require 44px touch targets');
    await clickLocalControl(target, targetControl, mode);
  });
}

async function automaticProbe(
  target: Page | Frame,
  sceneType: string,
): Promise<FormalInteractionProbe | null> {
  return target.evaluate((type) => {
    const selector =
      type === 'quiz'
        ? '[data-quiz-option],textarea'
        : 'input[type="range"],input[type="checkbox"],select,button:not([type="submit"]),input[type="number"]';
    const controls = Array.from(document.querySelectorAll<HTMLInputElement>(selector));
    const control = controls.find(
      (element) =>
        !element.disabled &&
        element.getBoundingClientRect().width > 0 &&
        element.getBoundingClientRect().height > 0 &&
        getComputedStyle(element).visibility !== 'hidden',
    );
    if (!control) return null;
    control.setAttribute('data-formal-auto-probe', '1');
    const target = '[data-formal-auto-probe="1"]';
    if (control.type === 'range') {
      const min = Number(control.min || 0);
      const max = Number(control.max || 100);
      const value = String(Number(control.value) === min ? max : min);
      return {
        id: 'auto-range',
        action: 'range',
        selector: target,
        value,
        expect: { selector: target, valueEquals: value, changed: true },
      };
    }
    if (control.type === 'checkbox')
      return {
        id: 'auto-checkbox',
        action: 'click',
        selector: target,
        expect: { selector: target, checked: !control.checked, changed: true },
      };
    if (control.tagName === 'SELECT') {
      const options = Array.from((control as unknown as HTMLSelectElement).options).filter(
        (option) => !option.disabled && option.value !== control.value,
      );
      return options[0]
        ? {
            id: 'auto-select',
            action: 'select',
            selector: target,
            value: options[0].value,
            expect: { selector: target, valueEquals: options[0].value, changed: true },
          }
        : null;
    }
    if (control.tagName === 'TEXTAREA' || control.type === 'number')
      return {
        id: 'auto-fill',
        action: 'fill',
        selector: target,
        value: control.type === 'number' ? '2' : '预览回答',
        expect: { selector: target, changed: true },
      };
    return {
      id: 'auto-click',
      action: 'click',
      selector: target,
      expect: { selector: type === 'quiz' ? '#formal-scene-root' : 'body', changed: true },
    };
  }, sceneType);
}

/** One browser and immutable capability per scene. Never attaches to a person's
 * browser, and never runs a student/agent request. Screenshots are local evidence. */
export async function inspectFormalScene(
  input: FormalSceneInspectionInput,
  signal?: AbortSignal,
): Promise<FormalSceneInspectionResult> {
  signal?.throwIfAborted();
  const cloned = structuredClone(input);
  const viewport = cloned.viewport ?? { ...QUALITY_VIEWPORTS[0] };
  if (
    !QUALITY_VIEWPORTS.some(
      (allowed) => allowed.width === viewport.width && allowed.height === viewport.height,
    )
  )
    throw new Error('FORMAL_QUALITY_VIEWPORT_INVALID');
  if (
    !/^[A-Za-z0-9_-]+$/.test(cloned.stage.id) ||
    cloned.scene.stageId !== cloned.stage.id ||
    cloned.scenes.some((scene) => scene.stageId !== cloned.stage.id)
  )
    throw new Error('FORMAL_QUALITY_STAGE_MISMATCH');
  const snapshot = qualitySnapshot(cloned.stage, cloned.scenes);
  const projected = qualitySceneProjection(cloned.scene, cloned.sceneIndex);
  const sceneSha256 = qualitySha(projected);
  if (
    qualitySha(snapshot) !== cloned.snapshotSha256 ||
    qualitySha(snapshot.scenes[cloned.sceneIndex]) !== sceneSha256
  )
    throw new Error('FORMAL_QUALITY_SNAPSHOT_MISMATCH');
  assertProbes(cloned.probes ?? []);
  await assertOwnership(cloned);
  signal?.throwIfAborted();
  const configuration = formalInspectionConfiguration();
  await fs.access(configuration.executablePath);
  const timeoutSignal = AbortSignal.timeout(MAX_DURATION_MS);
  const combined = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  let browser: Browser | undefined;
  let token: string | undefined;
  const issues: string[] = [];
  const probeResults: FormalSceneInspectionResult['probeResults'] = [];
  const close = () => {
    void browser?.close().catch(() => {});
  };
  combined.addEventListener('abort', close, { once: true });
  try {
    token = await registerFormalPreview({
      schemaVersion: 1,
      expiresAt: Date.now() + 90_000,
      ownerId: cloned.ownerId,
      sessionId: cloned.sessionId,
      stage: cloned.stage,
      scene: cloned.scene,
      sceneIndex: cloned.sceneIndex,
      snapshotSha256: cloned.snapshotSha256,
      sceneSha256,
      actualSourceSha256: qualitySha(cloned.scene),
      viewport,
    });
    combined.throwIfAborted();
    browser = await chromium.launch({
      executablePath: configuration.executablePath,
      headless: true,
      chromiumSandbox: true,
      timeout: 15_000,
      env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: os.homedir(), TMPDIR: os.tmpdir() },
      args: [
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-sync',
        '--no-first-run',
      ],
    });
    combined.throwIfAborted();
    const inputMode = cloned.multistate && viewport.width === QUALITY_VIEWPORTS[1].width ? 'touch' as const : 'pointer' as const;
    const context = await browser.newContext({
      viewport,
      ...(cloned.multistate ? {hasTouch: inputMode === 'touch'} : {}),
      deviceScaleFactor: 1,
      locale: 'zh-CN',
      // Playwright's built-in block shim reads navigator.serviceWorker in
      // opaque sandbox frames and itself throws a SecurityError. Register is
      // disabled below without touching that forbidden navigator getter.
      serviceWorkers: 'allow',
      acceptDownloads: false,
      permissions: [],
      reducedMotion: 'reduce',
      colorScheme: 'light',
    });
    // A fresh Chrome profile otherwise rejects opaque srcdoc frames reading
    // their same-course loopback images. Grant only this trusted preview origin
    // in this disposable context; CSP still prohibits every connection/API.
    await context.grantPermissions(['local-network-access'], { origin: configuration.baseOrigin });
    await context.addInitScript(() => {
      if (typeof ServiceWorkerContainer !== 'undefined') {
        Object.defineProperty(ServiceWorkerContainer.prototype, 'register', {
          value: () => Promise.reject(new Error('formal-inspection-service-worker-blocked')),
          configurable: false,
          writable: false,
        });
      }
    });
    const previewUrl = `${configuration.baseOrigin}${FORMAL_PREVIEW_ROUTE}/${token}`;
    await context.routeWebSocket('**/*', (socket) => {
      issues.push('blocked_websocket');
      socket.close();
    });
    await context.route('**/*', async (route) => {
      const request = route.request();
      const rawUrl = request.url();
      if (
        !isFormalInspectionRequestAllowed({
          url: rawUrl,
          method: request.method(),
          resourceType: request.resourceType(),
          baseOrigin: configuration.baseOrigin,
          previewUrl,
          stageId: cloned.stage.id,
        })
      ) {
        issues.push(`blocked_resource:${shortUrl(rawUrl)}`);
        await route.abort('blockedbyclient');
        return;
      }
      // An asset capability is scoped to this owned stage. Read it directly:
      // no access-code cookie, credentials, or private header reach media URLs.
      const url = new URL(rawUrl);
      if (rawUrl === previewUrl) {
        const response = await route.fetch({
          headers: { ...request.headers(), [FORMAL_PREVIEW_HEADER]: token! },
          maxRedirects: 0,
          timeout: 20_000,
        });
        await route.fulfill({
          response,
          headers: {
            ...response.headers(),
            'content-security-policy': formalInspectionContentSecurityPolicy({
              baseOrigin: configuration.baseOrigin,
              stageId: cloned.stage.id,
              scene: cloned.scene,
            }),
            'referrer-policy': 'no-referrer',
            'cache-control': 'no-store',
          },
        });
        return;
      }
      if (url.pathname.startsWith(`/api/classroom-media/${cloned.stage.id}/media/`)) {
        const base = path.join(
          CLASSROOMS_DIR,
          cloned.stage.id,
          ...(cloned.stage.id.startsWith('omclass_') ? ['artifact'] : []),
          'media',
        );
        try {
          let file = path.join(base, path.basename(url.pathname));
          const registered = await registeredCourseStorageFile(file);
          let body: Buffer;
          if (registered) {
            if (registered.byteSize > (file.endsWith('.mp4') ? 64 : 32) * 1024 * 1024)
              throw new Error('invalid media');
            body = await readCourseStorageAsset(registered);
          } else {
            const realBase = await fs.realpath(base);
            file = await fs.realpath(file);
            const stat = await fs.stat(file);
            if (!file.startsWith(`${realBase}${path.sep}`) || !stat.isFile() ||
                stat.size > (file.endsWith('.mp4') ? 200 : 32) * 1024 * 1024)
              throw new Error('invalid media');
            body = await fs.readFile(file);
          }
          const ext = path.extname(file).slice(1).replace('jpg', 'jpeg');
          await route.fulfill({
            status: 200,
            contentType: ext === 'mp4' ? 'video/mp4' : `image/${ext}`,
            body,
            headers: { 'access-control-allow-origin': '*' },
          });
        } catch {
          issues.push(`failed_media:${shortUrl(rawUrl)}`);
          await route.fulfill({ status: 404, body: '' });
        }
        return;
      }
      await route.continue({
        headers:
          rawUrl === previewUrl
            ? { ...request.headers(), [FORMAL_PREVIEW_HEADER]: token! }
            : Object.fromEntries(
                Object.entries(request.headers()).filter(
                  ([key]) =>
                    !['cookie', 'authorization', FORMAL_PREVIEW_HEADER, 'referer'].includes(
                      key.toLowerCase(),
                    ),
                ),
              ),
      });
    });
    const page = await context.newPage();
    context.on('page', (popup) => {
      if (popup !== page) {
        issues.push('blocked_popup');
        void popup.close();
      }
    });
    page.on('pageerror', (error) => issues.push(`javascript_error:${error.message.slice(0, 300)}`));
    page.on('console', (message) => {
      if (message.type() === 'error') issues.push(`browser_error:${message.text().slice(0, 400)}`);
    });
    page.on('requestfailed', (request) =>
      issues.push(`resource_failed:${shortUrl(request.url())}`),
    );
    page.on('response', (response) => {
      if (response.status() >= 400)
        issues.push(`resource_http_${response.status()}:${shortUrl(response.url())}`);
    });
    await page.goto(previewUrl, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    await page.locator('#formal-scene-root[data-qa-ready="true"]').waitFor({ timeout: 12_000 });
    const unsupportedNode = page.locator('[data-qa-unsupported]');
    const unsupported = (await unsupportedNode.count())
      ? await unsupportedNode.first().getAttribute('data-qa-unsupported')
      : null;
    if (unsupported) issues.push(`unsupported:${unsupported}`);
    let target: Page | Frame = page;
    if (cloned.scene.type === 'interactive' && !unsupported) {
      const frame = await page
        .locator('#formal-interactive-frame')
        .elementHandle({ timeout: 2000 });
      const contentFrame = await frame?.contentFrame();
      if (!contentFrame) throw new Error('FORMAL_QUALITY_IFRAME_UNAVAILABLE');
      target = contentFrame;
      await target.waitForLoadState('domcontentloaded', { timeout: 8000 });
    }
    await awaitPaint(target);
    const videoResults = await inspectVideoPlayback(target);
    probeResults.push(...videoResults);
    for (const result of videoResults) {
      if (!result.passed) issues.push(`video_playback_failed:${result.message}`);
    }
    const initial = await target.evaluate(observeFormalSceneDom);
    if (cloned.scene.type === 'pbl' && !unsupported) {
      await page.locator('#formal-pbl-show-workspace').dispatchEvent('click');
      await page.locator('[data-qa-pbl-view="workspace"] [data-pbl-workspace="true"]').waitFor();
      await awaitPaint(page);
      const workspace = await page.evaluate(observeFormalSceneDom);
      const workspaceChanged = workspace.visibleText !== initial.visibleText;
      probeResults.push({
        id: 'pbl-local-workspace-navigation',
        passed: workspaceChanged,
        message: workspaceChanged
          ? 'Actual workspace rendered; no instructor or submission executed.'
          : 'Workspace did not change.',
      });
      if (workspace.metrics.horizontalOverflow > 2 || workspace.metrics.textOverflow.length)
        issues.push('pbl_workspace_overflow');
    } else if (
      !unsupported &&
      (cloned.scene.type === 'interactive' || cloned.scene.type === 'quiz')
    ) {
      const probes = cloned.probes?.length
        ? cloned.probes
        : [await automaticProbe(target, cloned.scene.type)].filter(
            (probe): probe is FormalInteractionProbe => !!probe,
          );
      if (!probes.length) issues.push('no_local_interaction_probe');
      for (const probe of probes) {
        combined.throwIfAborted();
        try {
          const exploration = await runProbe(target, probe, inputMode);
          probeResults.push({
            ...(exploration ? {exploration} : {}),
            id: probe.id,
            passed: true,
            message: 'Declared local DOM state transition observed.',
          });
        } catch (error) {
          probeResults.push({
            id: probe.id,
            passed: false,
            message: error instanceof Error ? error.message.slice(0, 250) : 'Local probe failed.',
          });
        }
      }
    }
    await awaitPaint(target);
    const final = await target.evaluate(observeFormalSceneDom);
    let screenshotObservation = final;
    if (cloned.scene.type === 'quiz' && !unsupported) {
      await prepareFormalQuizScreenshot(page, previewUrl);
      screenshotObservation = await page.evaluate(observeFormalSceneDom);
      for (const probe of probeResults) if (probe.passed)
        probe.message += ' This was a disposable local response, not a correct-answer claim; the visual screenshot shows the reloaded unanswered quiz.';
    }
    for (const observation of [initial, final, ...(screenshotObservation !== final ? [screenshotObservation] : [])]) {
      if (observation.metrics.horizontalOverflow > 2) issues.push('horizontal_overflow');
      issues.push(
        ...observation.metrics.textOverflow.map((id) => `text_overflow:${id}`),
        ...(observation.metrics.slideLayoutIssues ?? []),
        ...observation.metrics.outsideCanvas.map((id) => `outside_canvas:${id}`),
        ...observation.metrics.failedImages.map((src) => `image_unavailable:${src}`),
      );
    }
    issues.push(
      ...probeResults.filter((probe) => !probe.passed).map((probe) => `probe_failed:${probe.id}`),
    );
    if (!initial.visibleText.trim() && !cloned.scene.content.type.includes('slide'))
      issues.push('empty_visible_text');
    const png = await page.screenshot({ type: 'png', animations: 'disabled', timeout: 8000 });
    const screenshotSha256 = byteSha(png);
    const evidenceDir = path.join(
      FORMAL_QUALITY_DIR,
      qualitySha(cloned.sessionId),
      cloned.snapshotSha256,
    );
    await fs.mkdir(evidenceDir, { recursive: true, mode: 0o700 });
    await fs.writeFile(
      path.join(
        evidenceDir,
        `${sceneSha256}-${viewport.width}x${viewport.height}-${screenshotSha256}.png`,
      ),
      png,
      { mode: 0o600 },
    );
    await assertOwnership(cloned);
    combined.throwIfAborted();
    return {
      sceneId: cloned.scene.id,
      sceneSha256,
      viewport,
      screenshotSha256,
      ...(cloned.multistate ? {screenshotPath: path.join(evidenceDir, `${sceneSha256}-${viewport.width}x${viewport.height}-${screenshotSha256}.png`), inputMode} : {}),
      domSha256: qualitySha({ initial: initial.state,
        ...(screenshotObservation !== final ? { probeFinal: final.state } : {}), final: screenshotObservation.state }),
      passed: issues.length === 0,
      probeCount: probeResults.filter((probe) => probe.passed).length,
      issues: [...new Set(issues)].slice(0, 80),
      visibleText: `${initial.visibleText}\n${final.visibleText}${screenshotObservation !== final ? `\n${screenshotObservation.visibleText}` : ''}`.slice(0, 24000),
      metrics: screenshotObservation.metrics,
      probeResults,
      coverage:
        cloned.scene.type === 'slide'
          ? 'slide'
          : cloned.scene.type === 'interactive'
            ? 'interactive-local-controls'
            : cloned.scene.type === 'quiz'
              ? 'quiz-local-answering'
              : 'pbl-local-navigation',
    };
  } finally {
    combined.removeEventListener('abort', close);
    await browser?.close().catch(() => {});
    if (token) await releaseFormalPreview(token);
  }
}
