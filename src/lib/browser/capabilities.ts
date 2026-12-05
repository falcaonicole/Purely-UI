import { browser } from '#imports';

export type RuntimeBrowser = 'chrome' | 'safari' | 'unknown';

export interface BrowserCapabilities {
  browser: RuntimeBrowser;
  supportsSidePanel: boolean;
  supportsSyncStorage: boolean;
}

/**
 * Resolves the target browser using WXT's build-time `import.meta.env.BROWSER`
 * combined with runtime API checks for Safari/Chrome parity.
 */
export function getRuntimeBrowser(): RuntimeBrowser {
  const buildTarget = import.meta.env.BROWSER;
  if (buildTarget === 'safari') return 'safari';
  if (buildTarget === 'chrome') return 'chrome';

  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent;
    if (ua.includes('Safari') && !ua.includes('Chrome') && !ua.includes('Chromium')) {
      return 'safari';
    }
    if (ua.includes('Chrome') || ua.includes('Chromium')) {
      return 'chrome';
    }
  }

  return 'unknown';
}

export function hasNativeSidePanel(): boolean {
  const candidate = browser as typeof browser & {
    sidePanel?: { open?: (options: { windowId: number }) => Promise<void> };
  };
  return typeof candidate.sidePanel?.open === 'function';
}

export function getBrowserCapabilities(): BrowserCapabilities {
  return {
    browser: getRuntimeBrowser(),
    supportsSidePanel: hasNativeSidePanel(),
    supportsSyncStorage: Boolean(browser.storage?.sync),
  };
}
