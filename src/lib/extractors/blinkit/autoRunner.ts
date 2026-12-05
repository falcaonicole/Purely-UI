import { waitForDomCondition } from '@/lib/dom/observer';
import { getReadableText } from '@/lib/dom/text';
import { createLogger } from '@/lib/logger';
import type { BlinkitExtractionResult } from '@/schemas/blinkit';
import { extractBlinkitProduct, type ExtractBlinkitProductOptions } from './index';
import { findDetailsTrigger } from './section';
import { parseBlinkitProductUrl } from './url';

const logger = createLogger('blinkit-auto');

export interface BlinkitAutoExtractorOptions {
  /** Override root element (defaults to `document.body ?? document.documentElement`). */
  getRoot?: () => Element | null;
  /** Bounded MutationObserver timeout in milliseconds (defaults to `10000`). */
  timeoutMs?: number;
  /** Custom extractor implementation (useful for unit testing). */
  extractor?: (options: ExtractBlinkitProductOptions) => Promise<BlinkitExtractionResult>;
  /** Callback invoked whenever an automatic extraction completes (success or failure). */
  onResult?: (result: BlinkitExtractionResult) => void | Promise<void>;
}

/**
 * Coordinates automatic Blinkit product extraction across initial page loads
 * and SPA client-side route transitions, aborting stale in-flight runs.
 */
export class BlinkitAutoExtractor {
  private activeController: AbortController | null = null;
  private lastHandledKey: string | null = null;
  private readonly getRoot: () => Element | null;
  private readonly timeoutMs: number;
  private readonly extractor: (
    options: ExtractBlinkitProductOptions,
  ) => Promise<BlinkitExtractionResult>;
  private readonly onResult?: (result: BlinkitExtractionResult) => void | Promise<void>;

  constructor(options: BlinkitAutoExtractorOptions = {}) {
    this.getRoot =
      options.getRoot ??
      (() => (typeof document !== 'undefined' ? (document.body ?? document.documentElement) : null));
    this.timeoutMs = options.timeoutMs ?? 10000;
    this.extractor = options.extractor ?? extractBlinkitProduct;
    this.onResult = options.onResult;
  }

  private cancelInFlight(): void {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
  }

  private async waitForSpaDomTransition(
    root: Element,
    signal: AbortSignal,
  ): Promise<void> {
    const prevHeading = root.querySelector('h1');
    const prevHeadingText = getReadableText(prevHeading);
    const prevTrigger = findDetailsTrigger(root)?.element ?? null;

    if (!prevHeading && !prevTrigger) {
      return;
    }

    await waitForDomCondition(
      () => {
        if (prevHeading && !prevHeading.isConnected) return true;
        if (prevTrigger && !prevTrigger.isConnected) return true;
        if (prevHeading && prevHeadingText) {
          const currentHeadingText = getReadableText(root.querySelector('h1'));
          if (currentHeadingText && currentHeadingText !== prevHeadingText) {
            return true;
          }
        }
        return false;
      },
      {
        root,
        timeoutMs: Math.min(this.timeoutMs, 3000),
        signal,
      },
    );
  }

  /**
   * Evaluates a URL (on initial mount or SPA navigation) and automatically runs
   * Blinkit product extraction when it matches a product detail route.
   */
  async handleUrlChange(
    nextUrl: string,
    prevUrl?: string,
    options: { force?: boolean } = {},
  ): Promise<BlinkitExtractionResult | null> {
    const nextInfo = parseBlinkitProductUrl(nextUrl);
    if (!nextInfo) {
      if (this.lastHandledKey !== null) {
        logger.debug('Navigated away from Blinkit product page', { nextUrl });
      }
      this.cancelInFlight();
      this.lastHandledKey = null;
      return null;
    }

    const dedupeKey = `${nextInfo.productId}:${nextInfo.productSlug}`;
    if (!options.force && this.lastHandledKey === dedupeKey) {
      logger.debug('Skipping duplicate auto-extraction for current product', {
        productId: nextInfo.productId,
      });
      return null;
    }

    this.cancelInFlight();
    const controller = new AbortController();
    this.activeController = controller;
    this.lastHandledKey = dedupeKey;

    const root = this.getRoot();
    if (!root) {
      logger.warn('Cannot auto-extract Blinkit product: document root unavailable');
      return null;
    }

    const prevInfo = prevUrl ? parseBlinkitProductUrl(prevUrl) : null;
    if (prevInfo && prevInfo.productId !== nextInfo.productId) {
      logger.info('Detected SPA transition between Blinkit products; waiting for DOM swap', {
        fromProductId: prevInfo.productId,
        toProductId: nextInfo.productId,
      });
      await this.waitForSpaDomTransition(root, controller.signal);
    }

    if (controller.signal.aborted) {
      return null;
    }

    logger.info('Auto-extracting Blinkit product page', {
      productId: nextInfo.productId,
      url: nextInfo.url,
    });

    const result = await this.extractor({
      url: nextInfo.url,
      root,
      timeoutMs: this.timeoutMs,
      signal: controller.signal,
    });

    if (controller.signal.aborted) {
      logger.debug('Discarded stale auto-extraction result after navigation', {
        productId: nextInfo.productId,
      });
      return null;
    }

    if (this.activeController === controller) {
      this.activeController = null;
    }

    await this.onResult?.(result);
    return result;
  }

  dispose(): void {
    this.cancelInFlight();
    this.lastHandledKey = null;
  }
}
