import { browser, defineBackground } from '#imports';
import { getBrowserCapabilities, hasNativeSidePanel } from '@/lib/browser/capabilities';
import { openDashboard, openSidePanel } from '@/lib/browser/navigation';
import { getActiveTab, isScriptableUrl, sendMessageToTab } from '@/lib/browser/tabs';
import { isAmazonProductUrl } from '@/lib/extractors/amazon/url';
import { isBlinkitProductUrl } from '@/lib/extractors/blinkit/url';
import { isZeptoProductUrl } from '@/lib/extractors/zepto/url';
import { createLogger } from '@/lib/logger';
import { registerMessageRouter } from '@/lib/messaging';
import type { AmazonExtractionSuccess } from '@/schemas/amazon';
import type { BlinkitExtractionSuccess } from '@/schemas/blinkit';
import { createErrorResponse, createSuccessResponse } from '@/schemas/messages';
import { PageMetadataSchema } from '@/schemas/workspace';
import type { ZeptoExtractionSuccess } from '@/schemas/zepto';
import { recordExtractedAmazonProduct, toAmazonFlatJson } from '@/services/amazonService';
import {
  recordExtractedBlinkitProduct,
  toBlinkitFlatJson,
  toFastApiPayload,
} from '@/services/blinkitService';
import { getSettings, updateSettings } from '@/services/settingsService';
import { savePageItem } from '@/services/workspaceService';
import {
  recordExtractedZeptoProduct,
  toZeptoFastApiPayload,
  toZeptoFlatJson,
} from '@/services/zeptoService';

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
            JSON.stringify(toBlinkitFlatJson(response.data.data), null, 2),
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
        'Background auto-captured Blinkit JSON:\n' +
          JSON.stringify(toBlinkitFlatJson(extraction.data), null, 2),
      );
      logger.debug(
        'Background auto-captured Blinkit FastAPI JSON:\n' +
          JSON.stringify(toFastApiPayload(extraction.data), null, 2),
      );
      return createSuccessResponse({
        saved: true,
        productId: extraction.data.productId,
        pairCount: extraction.meta.pairCount,
      });
    },

    EXTRACT_ZEPTO_PRODUCT: async (message) => {
      const targetTabId = message.payload?.tabId ?? (await getActiveTab())?.id;
      if (!targetTabId) {
        logger.warn('EXTRACT_ZEPTO_PRODUCT failed: no active tab');
        return createErrorResponse('NOT_FOUND', 'No active tab found');
      }

      const tab = await browser.tabs.get(targetTabId);
      logger.info('Routing EXTRACT_ZEPTO_PRODUCT', { targetTabId, url: tab.url });

      if (!tab.url || !isZeptoProductUrl(tab.url)) {
        logger.warn('Active tab is not a Zepto product page', { url: tab.url });
        return createErrorResponse(
          'UNSUPPORTED_CONTEXT',
          'Active tab is not a Zepto product page (https://www.zepto.com/pn/.../pvid/...)',
        );
      }

      const response = await sendMessageToTab<ZeptoExtractionSuccess>(targetTabId, {
        type: 'EXTRACT_ZEPTO_PRODUCT',
        payload: { timeoutMs: message.payload?.timeoutMs },
      });

      if (response.ok) {
        await recordExtractedZeptoProduct(response.data);
        logger.info(
          'Background received & persisted Zepto extraction JSON:\n' +
            JSON.stringify(toZeptoFlatJson(response.data.data), null, 2),
        );
      } else {
        logger.warn('Background received Zepto extraction error', response.error);
      }

      return response;
    },

    ZEPTO_PRODUCT_EXTRACTED: async (message) => {
      const extraction = message.payload;
      await recordExtractedZeptoProduct(extraction);
      logger.info(
        'Background auto-captured Zepto JSON:\n' +
          JSON.stringify(toZeptoFlatJson(extraction.data), null, 2),
      );
      logger.debug(
        'Background auto-captured Zepto FastAPI JSON:\n' +
          JSON.stringify(toZeptoFastApiPayload(extraction.data), null, 2),
      );
      return createSuccessResponse({
        saved: true,
        productId: extraction.data.productId,
        pairCount: extraction.meta.pairCount,
      });
    },

    EXTRACT_AMAZON_PRODUCT: async (message) => {
      const targetTabId = message.payload?.tabId ?? (await getActiveTab())?.id;
      if (!targetTabId) {
        logger.warn('EXTRACT_AMAZON_PRODUCT failed: no active tab');
        return createErrorResponse('NOT_FOUND', 'No active tab found');
      }

      const tab = await browser.tabs.get(targetTabId);
      logger.info('Routing EXTRACT_AMAZON_PRODUCT', { targetTabId, url: tab.url });

      if (!tab.url || !isAmazonProductUrl(tab.url)) {
        logger.warn('Active tab is not an Amazon India product page', { url: tab.url });
        return createErrorResponse(
          'UNSUPPORTED_CONTEXT',
          'Active tab is not an Amazon India product page (https://www.amazon.in/<slug>/dp/<ASIN>)',
        );
      }

      const response = await sendMessageToTab<AmazonExtractionSuccess>(targetTabId, {
        type: 'EXTRACT_AMAZON_PRODUCT',
        payload: { timeoutMs: message.payload?.timeoutMs },
      });

      if (response.ok) {
        await recordExtractedAmazonProduct(response.data);
        logger.info(
          'Background received & persisted Amazon extraction JSON:\n' +
            JSON.stringify(toAmazonFlatJson(response.data.data), null, 2),
        );
      } else {
        logger.warn('Background received Amazon extraction error', response.error);
        if (response.error.code === 'VALIDATION_ERROR') {
          return createErrorResponse(
            'VALIDATION_ERROR',
            'Content script on this tab appears outdated (received schema validation error). Please refresh the Amazon page and try again.',
            response.error.details,
          );
        }
      }

      return response;
    },

    AMAZON_PRODUCT_EXTRACTED: async (message) => {
      const extraction = message.payload;
      await recordExtractedAmazonProduct(extraction);
      logger.info(
        'Background auto-captured Amazon JSON:\n' +
          JSON.stringify(toAmazonFlatJson(extraction.data), null, 2),
      );
      return createSuccessResponse({
        saved: true,
        productId: extraction.data.productId,
        pairCount: extraction.meta.pairCount,
      });
    },
  });
});
