import { defineContentScript } from '#imports';
import {
  AmazonAutoExtractor,
  extractAmazonProduct,
  parseAmazonProductUrl,
} from '@/lib/extractors/amazon';
import {
  BlinkitAutoExtractor,
  extractBlinkitProduct,
  parseBlinkitProductUrl,
} from '@/lib/extractors/blinkit';
import {
  ZeptoAutoExtractor,
  extractZeptoProduct,
  parseZeptoProductUrl,
} from '@/lib/extractors/zepto';
import { createLogger } from '@/lib/logger';
import { registerMessageRouter, sendRuntimeMessage } from '@/lib/messaging';
import { createErrorResponse, createSuccessResponse, type MessageError } from '@/schemas/messages';
import { PageMetadataSchema } from '@/schemas/workspace';

const logger = createLogger('content');

const EXTRACTOR_ERROR_CODE_MAP: Record<string, MessageError['code']> = {
  INVALID_URL: 'UNSUPPORTED_CONTEXT',
  TITLE_NOT_FOUND: 'NOT_FOUND',
  SECTION_NOT_FOUND: 'NOT_FOUND',
  NO_DETAILS_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  EXPANSION_TIMEOUT: 'INTERNAL_ERROR',
  EXTRACTION_FAILED: 'INTERNAL_ERROR',
};

function extractPageMetadata() {
  const description =
    document.querySelector('meta[name="description"]')?.getAttribute('content') ??
    document.querySelector('meta[property="og:description"]')?.getAttribute('content') ??
    undefined;

  const language = document.documentElement.lang || undefined;

  return PageMetadataSchema.safeParse({
    title: document.title || window.location.href,
    url: window.location.href,
    description: description?.trim() || undefined,
    language,
  });
}

export default defineContentScript({
  matches: ['https://*/*', 'http://*/*'],
  runAt: 'document_idle',

  main(ctx) {
    logger.debug('Content script mounted on', window.location.href);

    const blinkitAuto = new BlinkitAutoExtractor({
      timeoutMs: 10000,
      onResult: async (result) => {
        if (!result.ok) {
          logger.warn('Automatic Blinkit extraction did not complete', result.error);
          return;
        }

        logger.info('Sending auto-extracted Blinkit JSON to background', {
          productId: result.data.productId,
          productName: result.data.productName ?? result.data.productTitle,
          pairCount: result.meta.pairCount,
        });

        const ack = await sendRuntimeMessage({
          type: 'BLINKIT_PRODUCT_EXTRACTED',
          payload: result,
        });

        if (!ack.ok) {
          logger.warn('Background failed to persist auto-extracted Blinkit product', ack.error);
        }
      },
    });

    const zeptoAuto = new ZeptoAutoExtractor({
      timeoutMs: 10000,
      onResult: async (result) => {
        if (!result.ok) {
          logger.warn('Automatic Zepto extraction did not complete', result.error);
          return;
        }

        logger.info('Sending auto-extracted Zepto JSON to background', {
          productId: result.data.productId,
          productTitle: result.data.productTitle,
          pairCount: result.meta.pairCount,
        });

        const ack = await sendRuntimeMessage({
          type: 'ZEPTO_PRODUCT_EXTRACTED',
          payload: result,
        });

        if (!ack.ok) {
          logger.warn('Background failed to persist auto-extracted Zepto product', ack.error);
        }
      },
    });

    const amazonAuto = new AmazonAutoExtractor({
      timeoutMs: 10000,
      onResult: async (result) => {
        if (!result.ok) {
          logger.warn('Automatic Amazon extraction did not complete', result.error);
          return;
        }

        logger.info('Sending auto-extracted Amazon JSON to background', {
          asin: result.data.productId,
          productTitle: result.data.productTitle,
          pairCount: result.meta.pairCount,
        });

        const ack = await sendRuntimeMessage({
          type: 'AMAZON_PRODUCT_EXTRACTED',
          payload: result,
        });

        if (!ack.ok) {
          logger.warn('Background failed to persist auto-extracted Amazon product', ack.error);
        }
      },
    });

    const autoExtractors = [blinkitAuto, zeptoAuto, amazonAuto];

    // Run automatically when landing directly on a supported product URL
    const initialBlinkitUrl = parseBlinkitProductUrl(window.location.href);
    if (initialBlinkitUrl) {
      logger.info('Blinkit product page detected on load; starting auto-extraction', initialBlinkitUrl);
    }
    const initialZeptoUrl = parseZeptoProductUrl(window.location.href);
    if (initialZeptoUrl) {
      logger.info('Zepto product page detected on load; starting auto-extraction', initialZeptoUrl);
    }
    const initialAmazonUrl = parseAmazonProductUrl(window.location.href);
    if (initialAmazonUrl) {
      logger.info('Amazon product page detected on load; starting auto-extraction', initialAmazonUrl);
    }

    for (const runner of autoExtractors) {
      void runner.handleUrlChange(window.location.href);
    }

    // Also run automatically on SPA client-side navigation (pushState / popstate)
    ctx.addEventListener(window, 'wxt:locationchange', (event) => {
      const nextUrl = event.newUrl.toString();
      const prevUrl = event.oldUrl.toString();
      for (const runner of autoExtractors) {
        void runner.handleUrlChange(nextUrl, prevUrl);
      }
    });

    ctx.onInvalidated(() => {
      for (const runner of autoExtractors) {
        runner.dispose();
      }
    });

    registerMessageRouter({
      PING: () => createSuccessResponse({ pong: true, url: window.location.href }),

      GET_ACTIVE_PAGE_METADATA: () => {
        const parsed = extractPageMetadata();
        if (!parsed.success) {
          return createErrorResponse(
            'VALIDATION_ERROR',
            'Failed to validate page metadata',
            parsed.error.flatten(),
          );
        }
        return createSuccessResponse(parsed.data);
      },

      EXTRACT_BLINKIT_PRODUCT: async (message) => {
        logger.info('Received EXTRACT_BLINKIT_PRODUCT request', {
          url: window.location.href,
          timeoutMs: message.payload?.timeoutMs,
        });

        const result = await extractBlinkitProduct({
          url: window.location.href,
          timeoutMs: message.payload?.timeoutMs,
        });

        if (result.ok) {
          logger.info('Sending extracted Blinkit JSON back to extension', {
            productId: result.data.productId,
            productName: result.data.productName ?? result.data.productTitle,
            pairCount: result.meta.pairCount,
          });
          return createSuccessResponse(result);
        }

        logger.warn('Blinkit extraction failed in content script', result.error);
        return createErrorResponse(
          EXTRACTOR_ERROR_CODE_MAP[result.error.code] ?? 'INTERNAL_ERROR',
          result.error.message,
          result,
        );
      },

      EXTRACT_ZEPTO_PRODUCT: async (message) => {
        logger.info('Received EXTRACT_ZEPTO_PRODUCT request', {
          url: window.location.href,
          timeoutMs: message.payload?.timeoutMs,
        });

        const result = await extractZeptoProduct({
          url: window.location.href,
          timeoutMs: message.payload?.timeoutMs,
        });

        if (result.ok) {
          logger.info('Sending extracted Zepto JSON back to extension', {
            productId: result.data.productId,
            productTitle: result.data.productTitle,
            pairCount: result.meta.pairCount,
          });
          return createSuccessResponse(result);
        }

        logger.warn('Zepto extraction failed in content script', result.error);
        return createErrorResponse(
          EXTRACTOR_ERROR_CODE_MAP[result.error.code] ?? 'INTERNAL_ERROR',
          result.error.message,
          result,
        );
      },

      EXTRACT_AMAZON_PRODUCT: async (message) => {
        logger.info('Received EXTRACT_AMAZON_PRODUCT request', {
          url: window.location.href,
          timeoutMs: message.payload?.timeoutMs,
        });

        const result = await extractAmazonProduct({
          url: window.location.href,
          timeoutMs: message.payload?.timeoutMs,
        });

        if (result.ok) {
          logger.info('Sending extracted Amazon JSON back to extension', {
            asin: result.data.productId,
            productTitle: result.data.productTitle,
            pairCount: result.meta.pairCount,
          });
          return createSuccessResponse(result);
        }

        logger.warn('Amazon extraction failed in content script', result.error);
        return createErrorResponse(
          EXTRACTOR_ERROR_CODE_MAP[result.error.code] ?? 'INTERNAL_ERROR',
          result.error.message,
          result,
        );
      },
    });
  },
});
