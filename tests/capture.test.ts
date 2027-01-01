import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { extractFromTab, recordAutomatic } from '@/lib/browser/products';
import { dispatchMessage } from '@/lib/messaging';
import { startAnalysis } from '@/services/analysisService';
import { listPageItems } from '@/services/workspaceService';
import { toFlatProductJson } from '@/services/productPayload';
import { parseBlinkitProductUrl } from '@/lib/extractors/blinkit/url';

vi.mock('@/services/analysisService', () => ({ startAnalysis: vi.fn(async () => {}) }));

const url = 'https://blinkit.com/prn/oats/prid/42';
const result = {
  ok: true,
  data: {
    productId: '42',
    productSlug: 'oats',
    url,
    productName: 'Oats',
    attributes: { Ingredients: 'Oats' },
    extractedAt: new Date().toISOString(),
  },
  warnings: [],
  meta: { expandedSection: false, alreadyExpanded: true, durationMs: 30, pairCount: 1 },
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.mocked(startAnalysis).mockClear();
  fakeBrowser.reset();
});

describe('background capture', () => {
  it.each(['https://blinkit.com/', 'https://blinkit.com/prn/milk/prid/99'])(
    'submits the live product after in-page navigation from %s',
    async (documentUrl) => {
      const tab = await fakeBrowser.tabs.create({ url: documentUrl });
      await fakeBrowser.tabs.update(tab.id!, { url });
      expect((await recordAutomatic('blinkit', result, tab.id, documentUrl)).ok).toBe(true);
      expect(startAnalysis).toHaveBeenCalledExactlyOnceWith(
        { productName: 'Oats', Ingredients: 'Oats' },
        { tabId: tab.id, marketplace: 'blinkit', productId: '42' },
      );
    },
  );

  it('rejects an automatic capture that no longer matches the live product', async () => {
    const tab = await fakeBrowser.tabs.create({ url: 'https://blinkit.com/prn/milk/prid/99' });
    expect((await recordAutomatic('blinkit', result, tab.id, url)).ok).toBe(false);
    expect(startAnalysis).not.toHaveBeenCalled();
  });

  it('accepts valid results and checks the sending tab and product ID', async () => {
    const tab = await fakeBrowser.tabs.create({ url });
    expect((await recordAutomatic('blinkit', result, tab.id, 'https://example.com')).ok).toBe(
      false,
    );
    expect(
      (
        await recordAutomatic(
          'blinkit',
          { ...result, data: { ...result.data, productId: '99' } },
          tab.id,
          url,
        )
      ).ok,
    ).toBe(false);
    expect(await listPageItems()).toHaveLength(0);
    expect(startAnalysis).not.toHaveBeenCalled();
    expect((await recordAutomatic('blinkit', result, tab.id, url)).ok).toBe(true);
    expect(await listPageItems()).toHaveLength(1);
    expect(startAnalysis).toHaveBeenCalledExactlyOnceWith(
      {
        productName: 'Oats',
        Ingredients: 'Oats',
      },
      { tabId: tab.id, marketplace: 'blinkit', productId: '42' },
    );
  });

  it.each([
    ['amazon', 'B000000001', 'https://www.amazon.in/oats/dp/'],
    ['zepto', 'a42898c4-4d68-4eaa-b51d-a67dfcda5e26', 'https://www.zepto.com/pn/oats/pvid/'],
  ] as const)('submits only the flat fields from %s', async (site, productId, prefix) => {
    const url = prefix + productId;
    const tab = await fakeBrowser.tabs.create({ url });
    const capture = {
      ...result,
      data: { ...result.data, productName: undefined, productTitle: 'Oats', url, productId },
      meta: { ...result.meta, expandedSections: 0, itemDetailsCount: 1, importantInfoCount: 0 },
    };
    expect((await recordAutomatic(site, capture, tab.id, url)).ok).toBe(true);
    expect(startAnalysis).toHaveBeenCalledExactlyOnceWith(
      {
        productName: 'Oats',
        Ingredients: 'Oats',
      },
      { tabId: tab.id, marketplace: site, productId },
    );
  });

  it('keeps the local capture when the backend is offline', async () => {
    const tab = await fakeBrowser.tabs.create({ url });
    vi.mocked(startAnalysis).mockRejectedValueOnce(new Error('offline'));
    expect((await recordAutomatic('blinkit', result, tab.id, url)).ok).toBe(true);
    expect(await listPageItems()).toHaveLength(1);
  });

  it('discards a manual response if the tab navigates during extraction', async () => {
    const tab = await fakeBrowser.tabs.create({ url });
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockImplementation(async () => {
      await fakeBrowser.tabs.update(tab.id!, { url: url + '0' });
      return { ok: true, data: result };
    });
    const response = await extractFromTab('blinkit', {
      type: 'EXTRACT_BLINKIT_PRODUCT',
      payload: { tabId: tab.id },
    });
    expect(response).toMatchObject({ ok: false, error: { code: 'UNSUPPORTED_CONTEXT' } });
    expect(await listPageItems()).toHaveLength(0);
    expect(startAnalysis).not.toHaveBeenCalled();
  });

  it('validates responses from outdated content scripts before writing', async () => {
    const tab = await fakeBrowser.tabs.create({ url });
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockImplementation(async () => ({
      ok: true,
      data: { ok: true },
    }));
    const response = await extractFromTab('blinkit', {
      type: 'EXTRACT_BLINKIT_PRODUCT',
      payload: { tabId: tab.id },
    });
    expect(response).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(await listPageItems()).toHaveLength(0);
  });

  it('does not allow web content to change settings or request tab metadata', async () => {
    const handler = vi.fn();
    for (const message of [
      { type: 'UPDATE_SETTINGS', payload: { theme: 'dark' } },
      { type: 'GET_ACTIVE_PAGE_METADATA' },
    ]) {
      const response = await dispatchMessage(
        message,
        { url },
        { UPDATE_SETTINGS: handler, GET_ACTIVE_PAGE_METADATA: handler },
      );
      expect(response).toMatchObject({ ok: false, error: { code: 'UNSUPPORTED_CONTEXT' } });
    }
    expect(handler).not.toHaveBeenCalled();
  });

  it('preserves the actual title when page attributes use the same reserved name', () => {
    expect(
      toFlatProductJson({
        productTitle: 'Oats',
        attributes: { productName: 'Other', PRODUCTNAME: 'Other', Ingredients: 'Oats' },
      }),
    ).toEqual({ productName: 'Oats', Ingredients: 'Oats' });
  });
  it.each(['__proto__', 'oats%2F123', '%ZZ'])('rejects malformed product IDs (%s)', (id) => {
    expect(parseBlinkitProductUrl('https://blinkit.com/prn/oats/prid/' + id)).toBeNull();
  });
});
