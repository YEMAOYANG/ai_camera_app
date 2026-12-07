// @vitest-environment jsdom
import { act, createElement, Profiler } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Locale } from '@/lib/i18n';

const loaderState = vi.hoisted(() => ({
  pending: new Map<string, (data: Record<string, string>) => void>(),
  reads: 0,
}));

vi.mock('@/lib/i18n/load-resource', () => ({
  loadLocaleResource: (language: string) => {
    loaderState.reads += 1;
    return new Promise<Record<string, string>>((resolve) => {
      loaderState.pending.set(language, resolve);
    });
  },
}));

import i18n from '@/lib/i18n/config';
import { I18nProvider, useI18n } from '@/lib/hooks/use-i18n';

// Exercise the real SSR-hydrated I18nProvider and i18next instance with deferred
// locale bundle loads. Only the async bundle loader and storage are controlled fixtures.
describe('root i18n provider during delayed initialization', () => {
  let root: Root | undefined;
  let container: HTMLDivElement;
  let storage: Map<string, string>;

  beforeEach(async () => {
    loaderState.pending.clear();
    loaderState.reads = 0;
    for (const lng of ['zh-CN', 'en-US']) {
      if (i18n.hasResourceBundle(lng, 'translation')) {
        i18n.removeResourceBundle(lng, 'translation');
      }
    }
    storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, String(value)),
      clear: () => storage.clear(),
    });
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    document.cookie = 'locale=; Max-Age=0; Path=/';
    document.documentElement.lang = 'zh-CN';
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    container.remove();
    for (const [language, resolve] of loaderState.pending) {
      resolve({ hello: language === 'en-US' ? 'Hello' : '你好' });
    }
    loaderState.pending.clear();
    document.cookie = 'locale=; Max-Age=0; Path=/';
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function release(language: string, hello: string) {
    const resolve = loaderState.pending.get(language);
    expect(resolve).toBeTypeOf('function');
    loaderState.pending.delete(language);
    await act(async () => {
      resolve!({ hello });
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  it.each([
    { initialLocale: 'zh-CN' as Locale, initialResources: { hello: '你好' }, expected: '你好' },
    { initialLocale: 'en-US' as Locale, initialResources: { hello: 'Hello' }, expected: 'Hello' },
  ])(
    'hydrates the SSR-rendered locale $initialLocale with zero hydration errors',
    async ({ initialLocale, initialResources, expected }) => {
      function Child() {
        return createElement('p', null, useI18n().t('hello'));
      }
      const element = createElement(I18nProvider, {
        initialLocale,
        initialResources,
        children: createElement(Child),
      });
      const serverHtml = renderToString(element);
      expect(serverHtml).toBe(`<p>${expected}</p>`);

      await act(async () => root?.unmount());
      root = undefined;
      container.innerHTML = serverHtml;
      const recoverable: unknown[] = [];
      await act(async () => {
        root = hydrateRoot(container, element, {
          onRecoverableError: (error) => recoverable.push(error),
        });
      });
      expect(recoverable).toEqual([]);
      expect(container.textContent).toBe(expected);
      expect(container.querySelector('[role="status"]')).toBeNull();
    },
  );

  it('commits with bounded renders while a cold locale bundle loads, then renders actual translations', async () => {
    const commits = vi.fn();
    let setLocale: ((locale: Locale) => void) | undefined;
    const child = vi.fn(() => {
      const current = useI18n();
      setLocale = current.setLocale;
      return createElement('p', null, current.t('hello'));
    });
    await act(async () =>
      root!.render(
        createElement(
          Profiler,
          { id: 'i18n', onRender: commits },
          createElement(I18nProvider, {
            initialLocale: 'zh-CN',
            initialResources: { hello: '你好' },
            children: createElement(child),
          }),
        ),
      ),
    );
    expect(container.textContent).toBe('你好');

    const readsBeforeSwitch = loaderState.reads;
    act(() => setLocale!('en-US'));
    expect(loaderState.reads - readsBeforeSwitch).toBe(1);
    const before = commits.mock.calls.length;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    expect(commits.mock.calls.length).toBe(before);
    expect(container.textContent).toBe('你好');

    await release('en-US', 'Hello');
    expect(container.textContent).toBe('Hello');
    expect(commits.mock.calls.length).toBeLessThanOrEqual(4);
  });

  it('applies stored preference after mount and preserves runtime-only locale changes', async () => {
    localStorage.setItem('locale', 'en-US');
    const change = vi.spyOn(i18n, 'changeLanguage');
    let runtimeLocale: ((locale: Locale) => void) | undefined;
    function Child() {
      const current = useI18n();
      runtimeLocale = current.setRuntimeLocale;
      return createElement('p', null, current.t('hello'));
    }
    await act(async () =>
      root!.render(
        createElement(I18nProvider, {
          initialLocale: 'zh-CN',
          initialResources: { hello: '你好' },
          children: createElement(Child),
        }),
      ),
    );
    expect(container.textContent).toBe('你好');

    await release('en-US', 'Hello');
    expect(container.textContent).toBe('Hello');
    expect(change.mock.calls.filter(([locale]) => locale === 'en-US')).toHaveLength(1);
    expect(localStorage.getItem('locale')).toBe('en-US');

    await act(async () => {
      runtimeLocale!('zh-CN');
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.textContent).toBe('你好');
    expect(localStorage.getItem('locale')).toBe('en-US');
    expect(document.cookie).toContain('locale=en-US');
    expect(change.mock.calls.filter(([locale]) => locale === 'en-US')).toHaveLength(1);
  });

  it('persists an explicit locale choice across localStorage and cookie', async () => {
    let setLocale: ((locale: Locale) => void) | undefined;
    function Child() {
      const current = useI18n();
      setLocale = current.setLocale;
      return createElement('p', null, current.t('hello'));
    }
    await act(async () =>
      root!.render(
        createElement(I18nProvider, {
          initialLocale: 'zh-CN',
          initialResources: { hello: '你好' },
          children: createElement(Child),
        }),
      ),
    );
    act(() => setLocale!('en-US'));
    await release('en-US', 'Hello');
    expect(container.textContent).toBe('Hello');
    expect(localStorage.getItem('locale')).toBe('en-US');
    expect(document.cookie).toContain('locale=en-US');
  });

  it('can unmount before a delayed bundle resolves without applying the locale change', async () => {
    localStorage.setItem('locale', 'en-US');
    const change = vi.spyOn(i18n, 'changeLanguage');
    await act(async () =>
      root!.render(
        createElement(I18nProvider, {
          initialLocale: 'zh-CN',
          initialResources: { hello: '你好' },
          children: createElement('p', null, 'child'),
        }),
      ),
    );
    change.mockClear();
    await act(async () => root!.render(null));
    await release('en-US', 'Hello');
    expect(change).not.toHaveBeenCalledWith('en-US');
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(container.textContent).toBe('');
  });
});
