import { defineContentScript } from '#imports';
import {
  AmazonAutoExtractor,
  extractAmazonProduct,
  isAmazonProductUrl,
} from '@/lib/extractors/amazon';
import {
  BlinkitAutoExtractor,
  extractBlinkitProduct,
  isBlinkitProductUrl,
} from '@/lib/extractors/blinkit';
import { ZeptoAutoExtractor, extractZeptoProduct, isZeptoProductUrl } from '@/lib/extractors/zepto';
import { createLogger, setLogLevel } from '@/lib/logger';
import { settingsStorage } from '@/lib/storage';
import { registerMessageRouter, sendRuntimeMessage } from '@/lib/messaging';
import {
  createErrorResponse,
  createSuccessResponse,
  type MessageError,
  type ExtensionMessage,
} from '@/schemas/messages';

const logger = createLogger('content');
const errorCodes: Record<string, MessageError['code']> = {
  INVALID_URL: 'UNSUPPORTED_CONTEXT',
  TITLE_NOT_FOUND: 'NOT_FOUND',
  SECTION_NOT_FOUND: 'NOT_FOUND',
  NO_DETAILS_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
};

async function report(message: Extract<ExtensionMessage, { type: `${string}_PRODUCT_EXTRACTED` }>) {
  const ack = await sendRuntimeMessage(message);
  if (!ack.ok) throw new Error(ack.error.code);
}

export default defineContentScript({
  // Watch storefront navigation from listing pages as well as direct product links.
  matches: [
    'https://blinkit.com/*',
    'https://www.blinkit.com/*',
    'https://zepto.com/*',
    'https://www.zepto.com/*',
    'https://amazon.in/*',
    'https://www.amazon.in/*',
    'https://m.amazon.in/*',
  ],
  runAt: 'document_idle',

  main(ctx) {
    const runners = [
      new BlinkitAutoExtractor({
        onResult: (result) =>
          result.ok
            ? report({ type: 'BLINKIT_PRODUCT_EXTRACTED', payload: result })
            : logger.warn(result.error.code),
      }),
      new ZeptoAutoExtractor({
        onResult: (result) =>
          result.ok
            ? report({ type: 'ZEPTO_PRODUCT_EXTRACTED', payload: result })
            : logger.warn(result.error.code),
      }),
      new AmazonAutoExtractor({
        onResult: (result) =>
          result.ok
            ? report({ type: 'AMAZON_PRODUCT_EXTRACTED', payload: result })
            : logger.warn(result.error.code),
      }),
    ];

    let badgeEnabled = false;
    const badge = document.createElement('div');
    badge.textContent = 'yoursPurely';
    badge.style.cssText =
      'position:fixed;bottom:16px;right:16px;z-index:2147483647;pointer-events:none;padding:4px 10px;border-radius:12px;background:#D8F3DC;color:#184d38;font:600 12px system-ui';
    function updateBadge() {
      const supported = [isBlinkitProductUrl, isZeptoProductUrl, isAmazonProductUrl].some((check) =>
        check(location.href),
      );
      if (supported && badgeEnabled && ctx.isValid) document.body?.append(badge);
      else badge.remove();
    }
    const applySettings = (settings: Awaited<ReturnType<typeof settingsStorage.get>>) => {
      setLogLevel(settings.logLevel);
      badgeEnabled = settings.showPageBadge;
      updateBadge();
    };
    const unwatch = settingsStorage.watch(applySettings);
    void settingsStorage
      .get()
      .then(applySettings)
      .catch(() => logger.warn('Unable to read settings'));

    let navigation = new AbortController();
    function run(url: string, previous?: string) {
      updateBadge();
      for (const runner of runners) {
        void runner
          .handleUrlChange(url, previous)
          .catch(() => logger.warn('Automatic capture failed'));
      }
    }
    run(location.href);
    ctx.addEventListener(window, 'wxt:locationchange', (event) => {
      navigation.abort();
      navigation = new AbortController();
      run(event.newUrl.toString(), event.oldUrl.toString());
    });

    async function manual(
      extract:
        typeof extractBlinkitProduct | typeof extractZeptoProduct | typeof extractAmazonProduct,
      timeoutMs?: number,
    ) {
      const { signal } = navigation;
      const result = await extract({ url: location.href, timeoutMs, signal });
      if (signal.aborted)
        return createErrorResponse('UNSUPPORTED_CONTEXT', 'Product page changed.');
      return result.ok
        ? createSuccessResponse(result)
        : createErrorResponse(
            errorCodes[result.error.code] ?? 'INTERNAL_ERROR',
            result.error.message,
          );
    }
    const unregister = registerMessageRouter({
      PING: () => createSuccessResponse({ pong: true }),
      EXTRACT_BLINKIT_PRODUCT: (message) =>
        manual(extractBlinkitProduct, message.payload?.timeoutMs),
      EXTRACT_ZEPTO_PRODUCT: (message) => manual(extractZeptoProduct, message.payload?.timeoutMs),
      EXTRACT_AMAZON_PRODUCT: (message) => manual(extractAmazonProduct, message.payload?.timeoutMs),
    });

    ctx.onInvalidated(() => {
      navigation.abort();
      for (const runner of runners) runner.dispose();
      unregister();
      unwatch();
      badge.remove();
    });
  },
});
