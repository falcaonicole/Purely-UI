// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { App as Popup } from '@/entrypoints/popup/App';
import { App as Dashboard } from '@/entrypoints/dashboard/App';
import { App as Panel } from '@/entrypoints/sidepanel/App';
import { updateSettings } from '@/services/settingsService';
import { recordProduct, clearPageItems, listPageItems } from '@/services/workspaceService';

const url = 'https://blinkit.com/prn/oats/prid/10';
const product = {
  productId: '10',
  productSlug: 'oats',
  url,
  productName: 'Oats',
  attributes: { Ingredients: 'Rolled oats' },
  extractedAt: new Date().toISOString(),
};
let root: Root;
beforeEach(async () => {
  fakeBrowser.reset();
  await fakeBrowser.windows.create({ focused: true });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.querySelector('#root')!);
  await updateSettings({ autoCaptureMetadata: false });
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

describe('extension views', () => {
  it('honors disabled metadata capture and refreshes the popup after cache deletion', async () => {
    await fakeBrowser.tabs.create({ url, active: true });
    await recordProduct('blinkit', product);
    const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage');
    await act(async () => root.render(<Popup />));
    expect(send).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Rolled oats');
    await act(async () => {
      await clearPageItems();
    });
    expect(document.body.textContent).not.toContain('Rolled oats');
  });
  it('displays complete fields independently from the editable notes', async () => {
    await recordProduct('blinkit', product);
    await act(async () => root.render(<Dashboard />));
    expect(document.querySelector('details')?.textContent).toContain('Rolled oats');
    expect(
      document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Notes for Oats"]')?.value,
    ).toBe('');
  });
  it('captures the originating page when the panel runs as a Safari tab', async () => {
    const source = await fakeBrowser.tabs.create({ url, active: false });
    history.replaceState(null, '', '/sidepanel.html?sourceTabId=' + source.id);
    await act(async () => root.render(<Panel />));
    expect(document.body.textContent).toContain(url);
    const save = Array.from(document.querySelectorAll('button')).find(
      (el) => el.textContent === 'Capture Page',
    )!;
    await act(async () => save.click());
    expect(await listPageItems()).toMatchObject([{ url }]);
  });
});

it('updates the panel context when a new tab opens', async () => {
  await fakeBrowser.tabs.create({ url, active: true });
  await recordProduct('blinkit', product);
  await act(async () => root.render(<Panel />));
  expect(document.querySelector('.sidepanel-shell > div')?.textContent).toContain(url);
  await act(async () => {
    await fakeBrowser.tabs.create({ url: 'https://example.org/next', active: true });
  });
  expect(document.querySelector('.sidepanel-shell > div')?.textContent).toContain(
    'https://example.org/next',
  );
});

it('opens only a matching tab report from the library without a new submission', async () => {
  const { analysisStorage } = await import('@/lib/storage');
  await recordProduct('blinkit', product);
  const entry = {
    tabId: 1,
    runId: 'abc',
    marketplace: 'blinkit' as const,
    productId: '10',
    state: { status: 'partial' as const, prdName: 'Oats report' },
  };
  await analysisStorage.set([{ ...entry, marketplace: 'zepto' }]);
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  await act(async () => root.render(<Dashboard />));
  expect(document.querySelector('.report-link')).toBeNull();
  await act(async () => {
    await analysisStorage.set([entry]);
  });
  await act(async () => document.querySelector<HTMLButtonElement>('.report-link')!.click());
  expect(document.querySelector('h1')?.textContent).toBe('Oats report');
  expect(fetchMock).not.toHaveBeenCalled();
  await act(async () => {
    await analysisStorage.set([]);
  });
  expect(document.body.textContent).toContain('no longer available');
  expect(document.body.textContent).not.toContain('Oats report');
});
