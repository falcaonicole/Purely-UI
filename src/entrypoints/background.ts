import { browser, defineBackground } from '#imports';
import { getBrowserCapabilities, hasNativeSidePanel } from '@/lib/browser/capabilities';
import { openDashboard, openSidePanel } from '@/lib/browser/navigation';
import { getActiveTab, isScriptableUrl } from '@/lib/browser/tabs';
import { readMetadata } from '@/lib/browser/metadata';
import { extractFromTab, recordAutomatic } from '@/lib/browser/products';
import { createLogger } from '@/lib/logger';
import { registerMessageRouter } from '@/lib/messaging';
import { createErrorResponse, createSuccessResponse } from '@/schemas/messages';
import { initializeAnalysis } from '@/services/analysisService';
import { getSettings, updateSettings } from '@/services/settingsService';
import { savePageItem } from '@/services/workspaceService';
import { settingsStorage } from '@/lib/storage';
import { setLogLevel } from '@/lib/logger';

const logger = createLogger('background');

export default defineBackground(() => {
  logger.info('Background initialized', getBrowserCapabilities());
  initializeAnalysis();

  void getSettings().catch(() => logger.warn('Unable to read settings'));
  settingsStorage.watch((settings) => setLogLevel(settings.logLevel));

  if (hasNativeSidePanel()) {
    const sidePanelApi = (
      browser as typeof browser & {
        sidePanel: {
          setPanelBehavior?: (options: { openPanelOnActionClick: boolean }) => Promise<void>;
        };
      }
    ).sidePanel;

    // Keep toolbar icon opening the Popup by default; Side Panel opens via button/command.
    void sidePanelApi
      .setPanelBehavior?.({ openPanelOnActionClick: false })
      .catch(() => logger.warn('Side panel behavior unavailable'));
  }

  registerMessageRouter({
    PING: () => {
      return createSuccessResponse({
        pong: true,
        timestamp: new Date().toISOString(),
        capabilities: getBrowserCapabilities(),
      });
    },

    GET_SETTINGS: async () => {
      const settings = await getSettings();
      return createSuccessResponse(settings);
    },

    UPDATE_SETTINGS: async (message) => {
      const updated = await updateSettings(message.payload);
      return createSuccessResponse(updated);
    },

    OPEN_SIDEPANEL: async (message, sender) => {
      const result = await openSidePanel(message.payload?.windowId ?? sender.tab?.windowId);
      return createSuccessResponse(result);
    },

    OPEN_DASHBOARD: async () => {
      await openDashboard();
      return createSuccessResponse({ opened: true });
    },

    GET_ACTIVE_PAGE_METADATA: async (message) => {
      const targetTabId = message.payload?.tabId ?? (await getActiveTab())?.id;
      if (!targetTabId) {
        return createErrorResponse('NOT_FOUND', 'No active tab found');
      }

      const tab = await browser.tabs.get(targetTabId);
      if (!tab.url || !isScriptableUrl(tab.url)) {
        return createErrorResponse(
          'UNSUPPORTED_CONTEXT',
          'Metadata capture is only available on HTTP/HTTPS pages',
        );
      }

      if (!(await getSettings()).autoCaptureMetadata) {
        return createErrorResponse('UNSUPPORTED_CONTEXT', 'Metadata capture is disabled.');
      }
      const metadata = await readMetadata(tab);
      return metadata
        ? createSuccessResponse(metadata)
        : createErrorResponse('NOT_FOUND', 'Tab unavailable');
    },

    CAPTURE_ACTIVE_PAGE: async (message) => {
      if (message.payload) {
        const saved = await savePageItem(message.payload, true);
        return createSuccessResponse(saved);
      }

      const activeTab = await getActiveTab();
      if (!activeTab || !isScriptableUrl(activeTab.url)) {
        return createErrorResponse(
          'UNSUPPORTED_CONTEXT',
          'Open a standard web page (http/https) to capture it',
        );
      }

      const saved = await savePageItem({
        title: activeTab.title,
        url: activeTab.url,
      });

      return createSuccessResponse(saved);
    },

    EXTRACT_BLINKIT_PRODUCT: (message) => extractFromTab('blinkit', message),
    BLINKIT_PRODUCT_EXTRACTED: (message, sender) =>
      recordAutomatic('blinkit', message.payload, sender.tab?.id, sender.url ?? sender.tab?.url),
    EXTRACT_ZEPTO_PRODUCT: (message) => extractFromTab('zepto', message),
    ZEPTO_PRODUCT_EXTRACTED: (message, sender) =>
      recordAutomatic('zepto', message.payload, sender.tab?.id, sender.url ?? sender.tab?.url),
    EXTRACT_AMAZON_PRODUCT: (message) => extractFromTab('amazon', message),
    AMAZON_PRODUCT_EXTRACTED: (message, sender) =>
      recordAutomatic('amazon', message.payload, sender.tab?.id, sender.url ?? sender.tab?.url),
  });
});
