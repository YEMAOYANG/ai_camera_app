import { act, createElement, Profiler } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { createInstance, type i18n as I18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { parseHTML } from 'linkedom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/i18n/config', () => ({}));
vi.mock('@/lib/i18n', () => ({
  defaultLocale: 'zh-CN',
  supportedLocales: [{ code: 'zh-CN' }, { code: 'en-US' }],
}));
import { I18nProvider, useI18n } from '@/lib/hooks/use-i18n';

// Exercise the installed React/i18next integration, including its real backend
// wait and readiness logic. Only DOM/storage and the static locale registry are fixtures.
describe('root i18n provider during delayed initialization', () => {
  let root: Root;
  let container: HTMLDivElement;
  let instance: I18n;
  let pending: Map<string, (error: Error | null, data: Record<string, string>) => void>;
  let initPromise: Promise<unknown>;
  let reads: number;

  beforeEach(() => {
    const { window } = parseHTML('<!doctype html><html><body></body></html>');
    for (const key of ['window', 'document', 'HTMLElement', 'Node'] as const) {
      vi.stubGlobal(key, key === 'window' ? window : window[key]);
    }
    vi.stubGlobal('navigator', { language: 'zh-CN' });
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, String(value)),
    });
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    pending = new Map();
    reads = 0;
    instance = createInstance();
    instance.use(initReactI18next).use({
      type: 'backend' as const,
      init() {},
      read(
        language: string,
        _namespace: string,
        callback: (error: Error | null, data: Record<string, string>) => void,
      ) {
        reads += 1;
        pending.set(language, callback);
      },
    });
    initPromise = instance.init({
      lng: 'zh-CN',
      fallbackLng: 'zh-CN',
      supportedLngs: ['zh-CN', 'en-US'],
      initAsync: false,
      interpolation: { escapeValue: false },
    });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    for (const callback of pending.values()) callback(null, { hello: 'Loaded' });
    pending.clear();
    await initPromise;
    vi.unstubAllGlobals();
  });

  async function release(language: string, hello: string) {
    const callback = pending.get(language);
    expect(callback).toBeTypeOf('function');
    pending.delete(language);
    await act(async () => {
      callback!(null, { hello });
      await Promise.resolve();
    });
  }

  it.each([
    { serverReady: true, clientReady: false, label: 'warm server, cold browser' },
    { serverReady: false, clientReady: true, label: 'cold server, warm browser' },
    { serverReady: true, clientReady: true, label: 'warm server and browser' },
    { serverReady: false, clientReady: false, label: 'cold server and browser' },
  ])('hydrates a stable loading tree with $label', async ({ serverReady, clientReady }) => {
    function Child() {
      return createElement('p', null, useI18n().t('hello'));
    }
    const element = createElement(I18nProvider, null, createElement(Child));
    if (serverReady) await release('zh-CN', '你好');
    const serverHtml = renderToString(element);
    expect(serverHtml).toContain('role="status"');
    // Finish the first instance before switching to the browser's independent
    // resource state. The captured server HTML keeps its original snapshot.
    if (!serverReady) await release('zh-CN', '你好');
    await act(async () => root.unmount());
    container.innerHTML = serverHtml;
    instance = createInstance();
    pending = new Map();
    instance.use(initReactI18next).use({
      type: 'backend' as const,
      init() {},
      read(language: string, _namespace: string,
        callback: (error: Error | null, data: Record<string, string>) => void) {
        pending.set(language, callback);
      },
    });
    initPromise = instance.init({
      lng: 'zh-CN',
      fallbackLng: 'zh-CN',
      supportedLngs: ['zh-CN', 'en-US'],
      initAsync: false,
      interpolation: { escapeValue: false },
    });
    if (clientReady) await release('zh-CN', '你好');
    const recoverable: unknown[] = [];
    await act(async () => {
      root = hydrateRoot(container, element, {
        onRecoverableError: error => recoverable.push(error),
      });
    });
    expect(recoverable).toEqual([]);
    if (!clientReady) {
      expect(container.querySelector('[role="status"]')).not.toBeNull();
      await release('zh-CN', '你好');
    }
    expect(container.textContent).toBe('你好');
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(recoverable).toEqual([]);
  });

  it('commits loading with bounded namespace waits, then renders actual translations', async () => {
    const namespaces = vi.spyOn(instance, 'loadNamespaces');
    const commits = vi.fn();
    const child = vi.fn(() => createElement('p', null, useI18n().t('hello')));
    await act(async () =>
      root.render(
        createElement(
          Profiler,
          { id: 'i18n', onRender: commits },
          createElement(I18nProvider, null, createElement(child)),
        ),
      ),
    );
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    expect(child).not.toHaveBeenCalled();
    expect(reads).toBe(1);
    const before = commits.mock.calls.length;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(commits.mock.calls.length).toBe(before);
    expect(namespaces.mock.calls.length).toBeLessThanOrEqual(2);
    expect(instance.isInitialized).toBeFalsy();
    await release('zh-CN', '你好');
    expect(instance.isInitialized).toBe(true);
    expect(container.textContent).toBe('你好');
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(commits.mock.calls.length).toBeLessThanOrEqual(4);
  });

  it('applies stored preference only after initialization and preserves runtime-only locale changes', async () => {
    localStorage.setItem('locale', 'en-US');
    const change = vi.spyOn(instance, 'changeLanguage');
    let runtimeLocale: ((locale: 'zh-CN' | 'en-US') => void) | undefined;
    function Child() {
      const current = useI18n();
      runtimeLocale = current.setRuntimeLocale;
      return createElement('p', null, current.t('hello'));
    }
    await act(async () => root.render(createElement(I18nProvider, null, createElement(Child))));
    expect(change).not.toHaveBeenCalled();
    await release('zh-CN', '你好');
    expect(change.mock.calls.filter(([locale]) => locale === 'en-US')).toHaveLength(1);
    await release('en-US', 'Hello');
    expect(container.textContent).toBe('Hello');
    await act(async () => {
      runtimeLocale!('zh-CN');
      await Promise.resolve();
    });
    expect(container.textContent).toBe('你好');
    expect(localStorage.getItem('locale')).toBe('en-US');
    expect(change.mock.calls.filter(([locale]) => locale === 'en-US')).toHaveLength(1);
  });

  it('still persists an explicit locale choice after readiness', async () => {
    let setLocale: ((locale: 'zh-CN' | 'en-US') => void) | undefined;
    function Child() {
      const current = useI18n();
      setLocale = current.setLocale;
      return createElement('p', null, current.t('hello'));
    }
    await act(async () => root.render(createElement(I18nProvider, null, createElement(Child))));
    await release('zh-CN', '你好');
    await act(async () => {
      setLocale!('en-US');
      await Promise.resolve();
    });
    await release('en-US', 'Hello');
    expect(container.textContent).toBe('Hello');
    expect(localStorage.getItem('locale')).toBe('en-US');
  });

  it('can unmount before the backend resolves without rendering children or applying preferences', async () => {
    localStorage.setItem('locale', 'en-US');
    const change = vi.spyOn(instance, 'changeLanguage');
    const child = vi.fn(() => createElement('p', null, 'child'));
    await act(async () => root.render(createElement(I18nProvider, null, createElement(child))));
    await act(async () => root.render(null));
    await release('zh-CN', '你好');
    expect(child).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
    expect(container.textContent).toBe('');
  });
});
