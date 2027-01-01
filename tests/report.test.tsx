// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { App } from '@/entrypoints/popup/App';
import { recordAutomatic } from '@/lib/browser/products';
import { initializeAnalysis } from '@/services/analysisService';
import { analysisStorage } from '@/lib/storage';
import { updateSettings } from '@/services/settingsService';
import type { ProductReport, TabAnalysis } from '@/schemas/analysis';

const url = 'https://blinkit.com/prn/oats/prid/10';
const report = {
  status: 'complete',
  prdName: 'Rolled oats',
  country: 'India',
  prdFlags: ['NO_ADDED_SUGAR'],
  prdFeatures: 'Whole grain oats',
  ingredients: [
    {
      ingStandardName: 'Oats',
      ingHealthCategory: 'Good',
      ingUsage: 'Base ingredient',
      ingRisks: 'Example risk',
      diseaseLinkedToIng: 'Example association',
      studyLinks: ['https://example.org/study', 'javascript:invalid'],
      lastAnalysisDate: '2026-12-22T17:24:01.217196Z',
    },
    { standardName: 'Salt', ingHealthCategory: 'Neutral', studyLinks: null },
  ],
} satisfies ProductReport;

let root: Root;
let entry: TabAnalysis;

beforeEach(async () => {
  fakeBrowser.reset();
  await fakeBrowser.windows.create({ focused: true });
  const tab = await fakeBrowser.tabs.create({ url, active: true });
  await updateSettings({ autoCaptureMetadata: false });
  entry = {
    tabId: tab.id!,
    marketplace: 'blinkit',
    productId: '10',
    runId: 'first',
    state: { status: 'pending', requestId: 'r', jobId: 'j' },
  };
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.querySelector('#root')!);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

function captureFromListing() {
  return recordAutomatic(
    'blinkit',
    {
      ok: true,
      data: {
        url,
        productId: entry.productId,
        productSlug: 'oats',
        productName: 'Oats',
        attributes: { Ingredients: 'Oats, salt' },
        extractedAt: new Date().toISOString(),
      },
      warnings: [],
      meta: { expandedSection: false, alreadyExpanded: true, durationMs: 30, pairCount: 1 },
    },
    entry.tabId,
    'https://blinkit.com/',
  );
}

it.each([
  [200, 'complete'],
  [200, 'partial'],
  [202, 'complete'],
  [202, 'partial'],
] as const)(
  'updates the open popup after a %i submission with a %s report',
  async (submission, status) => {
    const job = { jobId: 'j', requestId: 'r' };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ token: 'client' }, { status: 201 }));
    if (submission === 202) {
      fetchMock.mockResolvedValueOnce(Response.json({ ...job, status: 'queued' }, { status: 202 }));
    }
    fetchMock.mockResolvedValueOnce(Response.json({ ...report, ...job, status }));
    vi.stubGlobal('fetch', fetchMock);
    initializeAnalysis();
    await act(async () => root.render(<App />));
    await act(async () => {
      expect((await captureFromListing()).ok).toBe(true);
      await vi.waitFor(async () => {
        expect((await analysisStorage.get())[0]?.state.status).toBe(
          submission === 202 ? 'pending' : status,
        );
      });
    });

    expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['POST', 'POST']);
    if (submission === 202) {
      expect(document.body.textContent).toContain('Analysing ingredients');
      const [alarm] = await fakeBrowser.alarms.getAll();
      await act(async () => {
        await fakeBrowser.alarms.onAlarm.trigger(alarm!);
      });
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.lastCall?.[1].method).toBe('GET');
    }

    expect(document.querySelector('h1')?.textContent).toBe(report.prdName);
    expect(document.querySelectorAll('tr')).toHaveLength(2);
    expect(document.body.textContent?.includes('Partial analysis')).toBe(status === 'partial');
    expect(await fakeBrowser.alarms.getAll()).toEqual([]);
  },
);

it('shows the saved report on opening, with accessible ingredient details and safe studies', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ token: 'client' }, { status: 201 }))
    .mockResolvedValueOnce(
      Response.json({ requestId: 'r', jobId: 'j', status: 'queued' }, { status: 202 }),
    )
    .mockResolvedValueOnce(Response.json(report));
  vi.stubGlobal('fetch', fetchMock);
  initializeAnalysis();
  const saved = await captureFromListing();
  expect(saved.ok).toBe(true);
  await vi.waitFor(async () => expect(await fakeBrowser.alarms.getAll()).toHaveLength(1));
  const [alarm] = await fakeBrowser.alarms.getAll();
  await fakeBrowser.alarms.onAlarm.trigger(alarm!);
  await act(async () => root.render(<App />));
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(document.querySelector('h1')?.textContent).toBe('Rolled oats');
  for (const text of [
    'Product Summary',
    'No added sugar',
    'India',
    'Whole grain oats',
    'Key Ingredients',
  ]) {
    expect(document.body.textContent).toContain(text);
  }
  const rows = document.querySelectorAll('tr');
  expect(rows).toHaveLength(2);
  expect(rows[0]?.textContent).toContain('Good');
  expect(rows[1]?.textContent).toContain('Salt');
  expect(document.querySelector('dialog')).toBeNull();

  await act(async () => rows[0]!.querySelector('button')!.click());
  const dialog = document.querySelector('dialog')!;
  expect(dialog.open).toBe(true);
  for (const text of [
    'Usage in Product',
    'Base ingredient',
    'Risks',
    'Example risk',
    'Associated Diseases',
    'Example association',
    'Associated Studies',
    'Ingredient Last Analysis Date',
  ]) {
    expect(dialog.textContent).toContain(text);
  }
  expect(dialog.querySelector('time')?.dateTime).toBe(report.ingredients[0]!.lastAnalysisDate);
  expect(dialog.querySelectorAll('a')).toHaveLength(1);
  expect(dialog.querySelector('a')?.href).toBe('https://example.org/study');
  await act(async () => dialog.querySelector('button')!.click());
  await act(async () => rows[1]!.querySelector('button')!.click());
  expect(document.querySelector('dialog')?.textContent).not.toContain('Associated Studies');
});

it('updates an open popup and removes the old report when switching products', async () => {
  await analysisStorage.set([entry]);
  await act(async () => root.render(<App />));
  expect(document.body.textContent).toContain('Analysing ingredients');
  await act(async () => {
    await analysisStorage.set([
      { ...entry, state: { status: 'partial', prdName: 'Rolled oats', ingredients: null } },
    ]);
  });
  expect(document.body.textContent).toContain('Partial analysis');
  expect(document.body.textContent).toContain('Rolled oats');
  expect(document.body.textContent).toContain('No ingredients available');
  await act(async () => {
    await fakeBrowser.tabs.update(entry.tabId, { url: url + '1' });
  });
  expect(document.body.textContent).not.toContain('Rolled oats');
});

it('preserves product information on failure and prevents a second retry during extraction', async () => {
  await analysisStorage.set([
    {
      ...entry,
      state: {
        status: 'failed',
        prdName: 'Oats',
        brand: 'Example',
        size: '200 g',
        allergens: ['Contains oats'],
      },
    },
  ]);
  let finish!: () => void;
  const waiting = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(async () => {
    await waiting;
    return { ok: false, error: { message: 'Refresh the page.' } };
  });
  try {
    await act(async () => root.render(<App />));
    expect(document.querySelector('[role="alert"] h2')?.textContent).toBe('Analysis unavailable');
    for (const value of ['Oats', 'Example', '200 g', 'Contains oats'])
      expect(document.body.textContent).toContain(value);
    const retry = document.querySelector<HTMLButtonElement>('.failure button')!;
    expect(retry.textContent).toBe('Try again');
    await act(async () => retry.click());
    expect(retry.disabled).toBe(true);
    await act(async () => retry.click());
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      type: 'EXTRACT_BLINKIT_PRODUCT',
      payload: { tabId: entry.tabId },
    });
    await act(async () => finish());
    expect(retry.disabled).toBe(false);
    expect(document.body.textContent).toContain('Refresh the page.');
  } finally {
    send.mockRestore();
  }
});

it('keeps rows concise, retains Fair and restores focus to the selected ingredient', async () => {
  const name = 'Example ingredient with a long scientific name';
  await analysisStorage.set([
    {
      ...entry,
      state: {
        ...report,
        ingredients: [
          {
            ...report.ingredients[0],
            ingStandardName: name,
            ingHealthCategory: 'Fair',
            source: 'ai_estimate',
          },
        ],
      },
    },
  ]);
  await act(async () => root.render(<App />));
  const trigger = document.querySelector<HTMLButtonElement>('tr button')!;
  expect(trigger.textContent).toBe(name + 'Fair');
  await act(async () => trigger.click());
  expect(document.querySelector('dialog')?.textContent).toContain('AI estimate');
  await act(async () => document.querySelector('dialog')!.close());
  expect(document.activeElement).toBe(trigger);
});

it('only compares explicit matching lab measurements and preserves test statuses', async () => {
  const sample = {
    name: 'Test analyte',
    status: 'detected' as const,
    concentration: 2,
    unit: 'ppb',
    basis: 'as sold',
    benchmark: { value: 5, unit: 'ppb', basis: 'as sold' },
  };
  await analysisStorage.set([
    {
      ...entry,
      state: {
        ...report,
        novaGroup: 3,
        contaminantStudy: {
          laboratory: 'Test lab',
          results: [
            sample,
            { ...sample, unit: 'ppm' },
            { ...sample, basis: 'dry' },
            { ...sample, status: 'not_detected' },
            { ...sample, status: 'not_tested' },
            { ...sample, status: 'unavailable' },
          ],
        },
      },
    },
  ]);
  await act(async () => root.render(<App />));
  expect(document.querySelectorAll('.comparison')).toHaveLength(1);
  expect(document.querySelector('.nova .selected')?.textContent).toBe('3');
  const rows = Array.from(document.querySelectorAll('.lab-result summary'), (el) => el.textContent);
  expect(rows[0]).toContain('Detected · 2 ppb');
  expect(rows.slice(3)).toEqual([
    'Test analyteNot detected',
    'Test analyteNot tested',
    'Test analyteUnavailable',
  ]);
});

it('does not infer processing or test data from ingredient categories or unsupported fields', async () => {
  await fakeBrowser.storage.local.set({
    [analysisStorage.key.slice('local:'.length)]: [
      {
        ...entry,
        state: {
          ...report,
          prdImage: 'javascript:void(0)',
          novaGroup: 0,
          contaminantStudy: { unknown: true },
          ingredients: [{ standardName: 'Oats', processingCategory: 'processed' }],
        },
      },
    ],
  });
  await act(async () => root.render(<App />));
  expect(document.querySelector('h1')?.textContent).toBe(report.prdName);
  expect(document.querySelector('.nova,.lab-result,.product-photo')).toBeNull();
  expect(document.body.textContent).toContain('Contaminant results unavailable');
});

it('uses the supplied product image, falls back on error and retains label facts', async () => {
  await analysisStorage.set([
    {
      ...entry,
      state: {
        ...report,
        prdImage: 'https://example.org/product.png',
        prdType: 'Cereal',
        brand: 'Example',
        size: '200 g',
        allergenInformation: 'May contain milk',
      },
    },
  ]);
  await act(async () => root.render(<App />));
  const photo = document.querySelector<HTMLImageElement>('.product-photo')!;
  expect(photo.src).toBe('https://example.org/product.png');
  expect(photo.getAttribute('referrerpolicy')).toBe('no-referrer');
  await act(async () => {
    photo.dispatchEvent(new Event('error'));
  });
  expect(document.querySelector('.product-photo')).toBeNull();
  expect(document.querySelector('.product-overview .sprig')).not.toBeNull();
  for (const value of ['Cereal', 'Example', '200 g', 'May contain milk'])
    expect(document.body.textContent).toContain(value);
});
