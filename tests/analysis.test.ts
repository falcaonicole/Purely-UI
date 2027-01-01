import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { analysisStorage } from '@/lib/storage';
import type { ProductTab } from '@/schemas/analysis';
import { env } from '@/lib/env';
import { getClientToken } from '@/services/analysisApi';
import { initializeAnalysis, startAnalysis } from '@/services/analysisService';

const base = env.VITE_API_BASE_URL;
const fields = { productName: 'Oats', Ingredients: 'Oats' };
const job = { requestId: 'request-1', jobId: 'job-1', status: 'queued' };
const fetchMock = vi.fn<typeof fetch>();
const alarms = fakeBrowser.alarms;

function reply(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
}

const url = 'https://blinkit.com/prn/oats/prid/10';
let page: ProductTab;
let other: ProductTab;

beforeEach(async () => {
  fakeBrowser.reset();
  await fakeBrowser.windows.create({ focused: true });
  const tab = await fakeBrowser.tabs.create({ url, active: true });
  page = { tabId: tab.id!, marketplace: 'blinkit', productId: '10' };
  other = { ...page, tabId: (await fakeBrowser.tabs.create({ url })).id! };
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  reply(201, { token: 'client' });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('analysis client', () => {
  it('shares registration and reuses the token until the 24-hour boundary', async () => {
    vi.useFakeTimers();
    const start = Date.now();
    initializeAnalysis();
    expect(await Promise.all([getClientToken(), getClientToken()])).toEqual(['client', 'client']);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      `${base}/v1/clients`,
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toBeUndefined();
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBeUndefined();

    vi.setSystemTime(start + 86_400_000 - 1);
    expect(await getClientToken()).toBe('client');
    vi.setSystemTime(start + 86_400_000);
    reply(201, { token: 'renewed' });
    expect(await getClientToken()).toBe('renewed');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('refreshes a rejected token once for concurrent submissions', async () => {
    reply(401, {});
    reply(401, {});
    reply(201, { token: 'fresh' });
    reply(202, job);
    reply(202, { requestId: 'request-2', jobId: 'job-2' });
    await Promise.all([startAnalysis(fields, page), startAnalysis(fields, other)]);
    expect(fetchMock).toHaveBeenCalledTimes(6);
    for (const [, options] of fetchMock.mock.calls.slice(-2)) {
      expect(options?.headers).toMatchObject({ Authorization: 'Bearer fresh' });
    }
    expect(await getClientToken()).toBe('fresh');
  });

  it('does not schedule an invalid submission', async () => {
    reply(202, { jobId: 'missing-request' });
    await expect(startAnalysis(fields, page)).rejects.toThrow();
    expect(await alarms.getAll()).toEqual([]);
  });
});

describe('background analysis', () => {
  it('stops a previous job when re-extraction returns an immediate result', async () => {
    initializeAnalysis();
    reply(202, job);
    await startAnalysis(fields, page);
    const [previous] = await alarms.getAll();
    reply(200, { status: 'complete', prdName: 'Oats' });
    await startAnalysis(fields, page);
    expect(await alarms.getAll()).toEqual([]);
    await alarms.onAlarm.trigger(previous!);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(await analysisStorage.get()).toMatchObject([
      { ...page, state: { status: 'complete', prdName: 'Oats' } },
    ]);
  });

  it('handles a failed submission result without polling', async () => {
    reply(200, { status: 'failed' });
    await startAnalysis(fields, page);
    expect(await analysisStorage.get()).toMatchObject([{ ...page, state: { status: 'failed' } }]);
    expect(await alarms.getAll()).toEqual([]);
  });

  it.each(['complete', 'partial'])('polls every 30 seconds until HTTP 200 %s', async (status) => {
    vi.useFakeTimers();
    initializeAnalysis();
    reply(202, job);
    await startAnalysis(fields, page);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenLastCalledWith(
      `${base}/v1/analyse`,
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer client', 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
      }),
    );
    const [alarm] = await alarms.getAll();
    expect(alarm).toMatchObject({ scheduledTime: Date.now() + 30_000, periodInMinutes: 0.5 });

    for (const state of ['queued', 'running']) {
      reply(202, { status: state });
      await alarms.onAlarm.trigger(alarm!);
      expect(await alarms.getAll()).toHaveLength(1);
    }
    expect(fetchMock).toHaveBeenLastCalledWith(
      `${base}/v1/analyse/job-1?requestId=request-1`,
      expect.objectContaining({ method: 'GET', headers: { Authorization: 'Bearer client' } }),
    );

    const report = {
      status,
      prdName: 'Oats',
      ingredients: [{ ingStandardName: 'Oats', ingHealthCategory: 'Good' }],
    };
    reply(200, { ...report, seller: 'never-store-me' });
    await alarms.onAlarm.trigger(alarm!);
    expect(await alarms.getAll()).toEqual([]);
    expect(await analysisStorage.get()).toMatchObject([{ ...page, state: report }]);
    expect(JSON.stringify(await fakeBrowser.storage.local.get(null))).not.toContain(
      'never-store-me',
    );
    await alarms.onAlarm.trigger(alarm!);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('restores independent jobs and retries a transient polling error', async () => {
    reply(202, job);
    reply(202, { requestId: 'request-2', jobId: 'job-2' });
    await Promise.all([startAnalysis(fields, page), startAnalysis(fields, other)]);
    expect(await alarms.getAll()).toHaveLength(2);

    await alarms.clearAll();
    initializeAnalysis();
    await vi.waitFor(async () => expect(await alarms.getAll()).toHaveLength(2));
    const [first, second] = await alarms.getAll();
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await alarms.onAlarm.trigger(first!);
    expect(await alarms.getAll()).toHaveLength(2);
    reply(200, { status: 'complete' });
    await alarms.onAlarm.trigger(first!);
    expect(await alarms.getAll()).toEqual([second]);
    await fakeBrowser.tabs.update(other.tabId, { active: true });
    reply(200, { status: 'partial' });
    await alarms.onAlarm.trigger(second!);
    expect(await alarms.getAll()).toEqual([]);
  });

  it('keeps checking an inactive product tab across query string changes', async () => {
    initializeAnalysis();
    reply(202, job);
    await startAnalysis(fields, page);
    const [alarm] = await alarms.getAll();
    await fakeBrowser.tabs.update(page.tabId, { url: url + '?ref=home' });
    await fakeBrowser.tabs.update(other.tabId, { active: true });
    reply(202, { ...job, status: 'running' });
    await alarms.onAlarm.trigger(alarm!);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(await alarms.getAll()).toHaveLength(1);
    reply(200, { ...job, status: 'partial', prdName: 'Oats' });
    await alarms.onAlarm.trigger(alarm!);
    expect(await analysisStorage.get()).toMatchObject([
      { ...page, state: { status: 'partial', prdName: 'Oats' } },
    ]);
    expect(await alarms.getAll()).toEqual([]);
  });

  it('offers a retry when the server reports a failed job', async () => {
    initializeAnalysis();
    reply(202, job);
    await startAnalysis(fields, page);
    const [alarm] = await alarms.getAll();
    reply(200, { status: 'failed' });
    await alarms.onAlarm.trigger(alarm!);
    expect(await analysisStorage.get()).toMatchObject([{ ...page, state: { status: 'failed' } }]);
    expect(await alarms.getAll()).toEqual([]);
  });

  it.each(['navigate', 'close'])(
    'stops checks when the user leaves the product (%s)',
    async (action) => {
      initializeAnalysis();
      reply(202, job);
      await startAnalysis(fields, page);
      const [alarm] = await alarms.getAll();
      if (action === 'navigate') await fakeBrowser.tabs.update(page.tabId, { url: url + '1' });
      else await fakeBrowser.tabs.remove(page.tabId);
      expect(await alarms.getAll()).toEqual([]);
      await alarms.onAlarm.trigger(alarm!);
      expect(await analysisStorage.get()).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it('discards a late response when a new product has taken over the tab', async () => {
    initializeAnalysis();
    reply(202, job);
    await startAnalysis(fields, page);
    const [alarm] = await alarms.getAll();
    fetchMock.mockImplementationOnce(async () => {
      await fakeBrowser.tabs.update(page.tabId, { url: 'https://blinkit.com/prn/milk/prid/20' });
      await startAnalysis({ productName: 'Milk' }, { ...page, productId: '20' });
      return Response.json({ status: 'complete', prdName: 'Oats' });
    });
    reply(202, { requestId: 'request-2', jobId: 'job-2' });
    await alarms.onAlarm.trigger(alarm!);
    expect(await analysisStorage.get()).toMatchObject([
      { productId: '20', state: { status: 'pending', jobId: 'job-2' } },
    ]);
    expect(await alarms.getAll()).toHaveLength(1);
  });
});
