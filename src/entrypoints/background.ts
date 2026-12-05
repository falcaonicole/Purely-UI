import { browser, defineBackground } from '#imports';
import { getBrowserCapabilities, hasNativeSidePanel } from '@/lib/browser/capabilities';
import { openDashboard, openSidePanel } from '@/lib/browser/navigation';
import { getActiveTab, isScriptableUrl, sendMessageToTab } from '@/lib/browser/tabs';
import { isBlinkitProductUrl } from '@/lib/extractors/blinkit/url';
import { createLogger } from '@/lib/logger';
import { registerMessageRouter } from '@/lib/messaging';
import type { BlinkitExtractionSuccess } from '@/schemas/blinkit';
import { createErrorResponse, createSuccessResponse } from '@/schemas/messages';
import { PageMetadataSchema } from '@/schemas/workspace';
import { recordExtractedBlinkitProduct, toFastApiPayload } from '@/services/blinkitService';
import { getSettings, updateSettings } from '@/services/settingsService';
import { savePageItem } from '@/services/workspaceService';

const logger = createLogger('background');

export default defineBackground(() => {
  logger.info('Background initialized', getBrowserCapabilities());

  browser.runtime.onInstalled.addListener((details) => {
    logger.info('Extension installed/updated', { reason: details.reason });
    void getSettings();
  });

  if (hasNativeSidePanel()) {
    const sidePanelApi = (
      browser as typeof browser & {
        sidePanel: {
          setPanelBehavior?: (options: { openPanelOnActionClick: boolean }) => Promise<void>;
        };
      }
    ).sidePanel;

    // Keep toolbar icon opening the Popup by default; Side Panel opens via button/command.
    void sidePanelApi.setPanelBehavior?.({ openPanelOnActionClick: false });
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

      const contentRes = await sendMessageToTab(targetTabId, {
        type: 'GET_ACTIVE_PAGE_METADATA',
      });

      if (contentRes.ok) {
        return contentRes;
      }

      // Graceful fallback using tab metadata if content script is not yet attached
      const fallback = PageMetadataSchema.safeParse({
        title: tab.title ?? tab.url,
        url: tab.url,
        favIconUrl: tab.favIconUrl,
      });

      if (fallback.success) {
        return createSuccessResponse(fallback.data);
      }

      return contentRes;
    },

    CAPTURE_ACTIVE_PAGE: async (message) => {
      if (message.payload) {
        const saved = await savePageItem(message.payload);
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

    EXTRACT_BLINKIT_PRODUCT: async (message) => {
      const targetTabId = message.payload?.tabId ?? (await getActiveTab())?.id;
      if (!targetTabId) {
        logger.warn('EXTRACT_BLINKIT_PRODUCT failed: no active tab');
        return createErrorResponse('NOT_FOUND', 'No active tab found');
      }

      const tab = await browser.tabs.get(targetTabId);
      logger.info('Routing EXTRACT_BLINKIT_PRODUCT', { targetTabId, url: tab.url });

      if (!tab.url || !isBlinkitProductUrl(tab.url)) {
        logger.warn('Active tab is not a Blinkit product page', { url: tab.url });
        return createErrorResponse(
          'UNSUPPORTED_CONTEXT',
          'Active tab is not a Blinkit product page (https://blinkit.com/prn/.../prid/...)',
        );
      }

      const response = await sendMessageToTab<BlinkitExtractionSuccess>(
        targetTabId,
        {
          type: 'EXTRACT_BLINKIT_PRODUCT',
          payload: { timeoutMs: message.payload?.timeoutMs },
        },
      );

      if (response.ok) {
        await recordExtractedBlinkitProduct(response.data);
        logger.info(
          'Background received & persisted Blinkit extraction JSON:\n' +
            JSON.stringify(toFastApiPayload(response.data.data), null, 2),
        );
      } else {
        logger.warn('Background received Blinkit extraction error', response.error);
      }

      return response;
    },

    BLINKIT_PRODUCT_EXTRACTED: async (message) => {
      const extraction = message.payload;
      await recordExtractedBlinkitProduct(extraction);
      logger.info(
        'Background auto-captured Blinkit FastAPI JSON:\n' +
          JSON.stringify(toFastApiPayload(extraction.data), null, 2),
      );
      return createSuccessResponse({
        saved: true,
        productId: extraction.data.productId,
        pairCount: extraction.meta.pairCount,
      });
    },
  });
});
