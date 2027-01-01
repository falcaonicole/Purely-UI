import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { storage } from '#imports';
import { analysisStorage, blinkitStorage, workspaceStorage } from '@/lib/storage';
import { recordExtractedBlinkitProduct } from '@/services/blinkitService';
import {
  clearPageItems,
  deletePageItem,
  listPageItems,
  savePageItem,
  updatePageItem,
} from '@/services/workspaceService';
import { updateSettings, getSettings } from '@/services/settingsService';

const url = 'https://blinkit.com/prn/oats/prid/17';
function capture(id = '17', ingredients = 'Oats', suffix = '') {
  return recordExtractedBlinkitProduct({
    ok: true,
    data: {
      productId: id,
      productSlug: 'oats',
      productName: 'Oats',
      url: url.replace('/17', '/' + id) + suffix,
      attributes: { Ingredients: ingredients },
      extractedAt: new Date().toISOString(),
    },
    warnings: [],
    meta: { expandedSection: false, alreadyExpanded: true, pairCount: 1, durationMs: 20 },
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  fakeBrowser.reset();
});

describe('workspace persistence', () => {
  it('stores long product labels separately from editable notes', async () => {
    const ingredients = 'abc'.repeat(1000);
    await capture('17', ingredients);
    const [item] = await listPageItems();
    expect(item?.product?.fields.Ingredients).toBe(ingredients);
    expect(item?.notes).toBe('');
    expect((await blinkitStorage.get()).productsById['17']?.attributes.Ingredients).toBe(
      ingredients,
    );
  });

  it('keeps notes, tags and pins across recapture, including URL variants', async () => {
    const item = await savePageItem({
      title: 'My oats',
      url,
      notes: 'Remember this',
      pinned: true,
      tags: ['food'],
    });
    await capture();
    await updatePageItem({ id: item.id, notes: 'My notes' });
    await capture('17', 'Oats, salt', '?ref=home#details');
    expect(await listPageItems()).toMatchObject([
      {
        id: item.id,
        pinned: true,
        notes: 'My notes',
        tags: ['food', 'blinkit'],
        product: { fields: { Ingredients: 'Oats, salt' } },
      },
    ]);
  });

  it('serializes overlapping captures, manual saves and settings patches', async () => {
    await Promise.all([
      capture('17'),
      capture('18'),
      savePageItem({ title: 'Other', url: 'https://example.com/' }),
      updateSettings({ theme: 'dark' }),
      updateSettings({ autoCaptureMetadata: false }),
    ]);
    expect(await listPageItems()).toHaveLength(3);
    expect(Object.keys((await blinkitStorage.get()).productsById)).toEqual(['17', '18']);
    expect(await getSettings()).toMatchObject({ theme: 'dark', autoCaptureMetadata: false });
  });

  it('writes both records in one batch and releases the lock on failure', async () => {
    const write = vi.spyOn(storage, 'setItems').mockRejectedValueOnce(new Error('Quota exceeded'));
    await expect(capture()).rejects.toThrow('Quota exceeded');
    expect(await listPageItems()).toHaveLength(0);
    expect((await blinkitStorage.get()).productsById).toEqual({});
    await capture();
    expect(write.mock.calls.at(-1)?.[0]).toHaveLength(2);
  });

  it('deletes the associated cached product and clears all remaining products', async () => {
    await capture('17');
    await capture('18');
    await analysisStorage.set(
      ['17', '18'].map((productId, tabId) => ({
        marketplace: 'blinkit',
        productId,
        tabId,
        runId: productId,
        state: { status: 'complete', prdName: 'Oats' },
      })),
    );
    const item = (await listPageItems()).find((i) => i.url === url)!;
    await deletePageItem(item.id);
    expect(Object.keys((await blinkitStorage.get()).productsById)).toEqual(['18']);
    expect(await analysisStorage.get()).toMatchObject([{ productId: '18' }]);
    await clearPageItems();
    expect(await analysisStorage.get()).toEqual([]);
    expect((await blinkitStorage.get()).productsById).toEqual({});
    expect(await listPageItems()).toEqual([]);
  });

  it('does not reset an unfamiliar workspace version when reading or saving', async () => {
    const raw = { schemaVersion: 99, items: ['future'] };
    await storage.setItem(workspaceStorage.key, raw);
    await expect(capture()).rejects.toThrow();
    expect(await storage.getItem(workspaceStorage.key)).toEqual(raw);
    expect((await blinkitStorage.get()).productsById).toEqual({});
  });
});

it('preserves legacy product notes and user edits when the page is captured again', async () => {
  const item = await savePageItem({ title: 'Oats', url, notes: 'My own notes', tags: ['blinkit'] });
  await capture('17', 'Oats', '?ref=home');
  await savePageItem({ title: 'Oats', url, notes: 'Web page description' }, true);
  expect(await listPageItems()).toMatchObject([
    { id: item.id, notes: 'My own notes', product: { productId: '17' } },
  ]);
});

it('uses a single named Web Lock across workspace and settings mutations', async () => {
  const request = vi.fn(async (_name: string, callback: () => Promise<unknown>) => callback());
  vi.stubGlobal('navigator', { locks: { request } });
  try {
    await capture();
    await updateSettings({ theme: 'light' });
    expect(request.mock.calls.map((call) => call[0])).toEqual(['purely-storage', 'purely-storage']);
  } finally {
    vi.unstubAllGlobals();
  }
});
