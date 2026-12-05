import { defineContentScript } from '#imports';
import {
  BlinkitAutoExtractor,
  extractBlinkitProduct,
  parseBlinkitProductUrl,
} from '@/lib/extractors/blinkit';
import { createLogger } from '@/lib/logger';
import { registerMessageRouter, sendRuntimeMessage } from '@/lib/messaging';
import { createErrorResponse, createSuccessResponse, type MessageError } from '@/schemas/messages';
import { PageMetadataSchema } from '@/schemas/workspace';

const logger = createLogger('content');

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

    const autoExtractor = new BlinkitAutoExtractor({
      timeoutMs: 10000,
      onResult: async (result) => {
        if (!result.ok) {
          logger.warn('Automatic Blinkit extraction did not complete', result.error);
          return;
        }

        logger.info('Sending auto-extracted Blinkit JSON to background', {
          productId: result.data.productId,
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

    // Run automatically when landing directly on a Blinkit product URL
    const initialBlinkitUrl = parseBlinkitProductUrl(window.location.href);
    if (initialBlinkitUrl) {
      logger.info('Blinkit product page detected on load; starting auto-extraction', initialBlinkitUrl);
      void autoExtractor.handleUrlChange(window.location.href);
    }

    // Also run automatically on Blinkit SPA client-side navigation (pushState / popstate)
    ctx.addEventListener(window, 'wxt:locationchange', (event) => {
      const nextUrl = event.newUrl.toString();
      const prevUrl = event.oldUrl.toString();
      void autoExtractor.handleUrlChange(nextUrl, prevUrl);
    });

    ctx.onInvalidated(() => {
      autoExtractor.dispose();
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
            pairCount: result.meta.pairCount,
          });
          return createSuccessResponse(result);
        }

        logger.warn('Blinkit extraction failed in content script', result.error);

        const codeMap: Record<string, MessageError['code']> = {
          INVALID_URL: 'UNSUPPORTED_CONTEXT',
          SECTION_NOT_FOUND: 'NOT_FOUND',
          NO_DETAILS_FOUND: 'NOT_FOUND',
          VALIDATION_ERROR: 'VALIDATION_ERROR',
          EXPANSION_TIMEOUT: 'INTERNAL_ERROR',
          EXTRACTION_FAILED: 'INTERNAL_ERROR',
        };

        return createErrorResponse(
          codeMap[result.error.code] ?? 'INTERNAL_ERROR',
          result.error.message,
          result,
        );
      },
    });
  },
});
