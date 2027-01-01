import { browser } from '#imports';
import { parseAmazonProductUrl } from '@/lib/extractors/amazon/url';
import { parseBlinkitProductUrl } from '@/lib/extractors/blinkit/url';
import { parseZeptoProductUrl } from '@/lib/extractors/zepto/url';
import { createLogger } from '@/lib/logger';
import { analysisStorage, withStorageLock } from '@/lib/storage';
import type { ProductTab, TabAnalysis } from '@/schemas/analysis';
import { getClientToken, retrieveAnalysis, submitProduct } from './analysisApi';

const logger = createLogger('analysis');
const alarmPrefix = 'purely-analysis:';
const polling = new Set<string>();
const parsers = {
  amazon: parseAmazonProductUrl,
  blinkit: parseBlinkitProductUrl,
  zepto: parseZeptoProductUrl,
};

function matches(page: ProductTab, url?: string) {
  return url && parsers[page.marketplace](url)?.productId === page.productId;
}

async function currentTab(page: ProductTab) {
  const tab = await browser.tabs.get(page.tabId).catch(() => undefined);
  return matches(page, tab?.url) ? tab : undefined;
}

async function schedule(runId: string) {
  const name = alarmPrefix + runId;
  if (!(await browser.alarms.get(name))) {
    await browser.alarms.create(name, { delayInMinutes: 0.5, periodInMinutes: 0.5 });
  }
}

// A re-extraction can supersede a submission or GET while it is in flight.
// Only the run that owns this tab can publish its response or clear its alarm.
async function transition(runId: string, state?: TabAnalysis['state']) {
  await withStorageLock(async () => {
    const entries = await analysisStorage.get();
    const entry = entries.find((item) => item.runId === runId);
    if (entry && state && (await currentTab(entry))) {
      entry.state = state;
      await analysisStorage.set(entries);
      if (state.status === 'pending') return schedule(runId);
    } else if (entry) {
      await analysisStorage.set(entries.filter((item) => item !== entry));
    }
    await browser.alarms.clear(alarmPrefix + runId);
  });
}

export async function startAnalysis(fields: Record<string, string>, page: ProductTab) {
  const runId = crypto.randomUUID();
  const started = await withStorageLock(async () => {
    if (!(await currentTab(page))) return false;
    const entries = await analysisStorage.get();
    const previous = entries.find((item) => item.tabId === page.tabId);
    await analysisStorage.set([
      ...entries.filter((item) => item !== previous),
      { ...page, runId, state: { status: 'submitting' } },
    ]);
    if (previous) await browser.alarms.clear(alarmPrefix + previous.runId);
    return true;
  });
  if (!started) return;
  try {
    const result = await submitProduct(fields);
    await transition(runId, result);
  } catch (error) {
    await transition(runId, { status: 'failed' });
    throw error;
  }
}

async function poll(name: string) {
  if (!name.startsWith(alarmPrefix) || polling.has(name)) return;
  polling.add(name);
  try {
    const runId = name.slice(alarmPrefix.length);
    const entry = (await analysisStorage.get()).find((item) => item.runId === runId);
    if (entry?.state.status !== 'pending') {
      await browser.alarms.clear(name);
      return;
    }
    if (!(await currentTab(entry))) return await transition(runId);
    const result = await retrieveAnalysis(entry.state);
    if (result) await transition(runId, result);
  } catch {
    logger.warn('Unable to check analysis. Will retry on the next alarm.');
  } finally {
    polling.delete(name);
  }
}

async function onNavigation(tabId: number, url?: string) {
  const entry = (await analysisStorage.get()).find((item) => item.tabId === tabId);
  if (entry && !matches(entry, url)) await transition(entry.runId);
}

async function restore() {
  const entries = await analysisStorage.get();
  for (const entry of entries) {
    if (!(await currentTab(entry))) await transition(entry.runId);
    else if (entry.state.status === 'pending') await schedule(entry.runId);
    else if (entry.state.status === 'submitting') {
      // A worker restart interrupted the POST before it returned a job ID.
      await transition(entry.runId, { status: 'failed' });
    }
  }
}

export function initializeAnalysis() {
  browser.alarms.onAlarm.addListener(({ name }) => poll(name));
  browser.tabs.onUpdated.addListener((id, change) => {
    if (change.url !== undefined) return onNavigation(id, change.url);
  });
  browser.tabs.onRemoved.addListener((id) => onNavigation(id));
  void getClientToken().catch(() => logger.warn('Unable to register the analysis client'));
  void restore().catch(() => logger.warn('Unable to restore analysis alarms'));
}
