import { browser } from '#imports';
import { createLogger } from '@/lib/logger';
import { hasNativeSidePanel } from './capabilities';

const logger = createLogger('navigation');

async function focusOrOpenExtensionPage(
  path: '/dashboard.html' | '/sidepanel.html',
  sourceTabId?: number,
): Promise<void> {
  const base = browser.runtime.getURL(path);
  const targetUrl = sourceTabId ? base + '?sourceTabId=' + sourceTabId : base;
  const existing = (await browser.tabs.query({})).find((tab) => tab.url?.split('?')[0] === base);

  if (existing?.id !== undefined) {
    await browser.tabs.update(existing.id, {
      active: true,
      ...(existing.url !== targetUrl ? { url: targetUrl } : {}),
    });
    if (existing.windowId !== undefined) {
      await browser.windows.update(existing.windowId, { focused: true });
    }
    return;
  }

  await browser.tabs.create({ url: targetUrl });
}

/**
 * Opens the native Side Panel on Chrome, or falls back to opening the
 * Side Panel UI in a dedicated extension tab on Safari.
 */
export async function openSidePanel(windowId?: number): Promise<{ mode: 'native' | 'tab' }> {
  if (hasNativeSidePanel()) {
    const targetWindowId =
      windowId ?? (await browser.windows.getLastFocused()).id ?? browser.windows.WINDOW_ID_CURRENT;

    const sidePanelApi = (
      browser as typeof browser & {
        sidePanel: { open: (options: { windowId: number }) => Promise<void> };
      }
    ).sidePanel;

    await sidePanelApi.open({ windowId: targetWindowId });
    logger.debug('Opened native Chrome side panel', { targetWindowId });
    return { mode: 'native' };
  }

  const [source] = await browser.tabs.query({ active: true, currentWindow: true });
  await focusOrOpenExtensionPage('/sidepanel.html', source?.id);
  logger.debug('Opened Safari fallback sidepanel tab');
  return { mode: 'tab' };
}

/**
 * Focuses an existing Dashboard tab or opens a new one.
 */
export async function openDashboard(): Promise<void> {
  await focusOrOpenExtensionPage('/dashboard.html');
  logger.debug('Opened dashboard tab');
}
