import { waitForDomCondition } from '@/lib/dom/observer';
import { getReadableText } from '@/lib/dom/text';
import { createLogger } from '@/lib/logger';

export interface ParsedProductUrlBase {
  productId: string;
  productSlug: string;
  url: string;
}

export interface SpaProductAutoExtractorOptions<TResult> {
  /** Logger scope (e.g., `'blinkit-auto'` or `'zepto-auto'`). */
  scope: string;
  /** URL parser returning `{ productId, productSlug, url }` when URL matches this storefront. */
  parseUrl: (rawUrl: string) => ParsedProductUrlBase | null;
  /** Product extractor function executed when URL matches. */
  extractor: (options: {
    url: string;
    root: Element;
    timeoutMs: number;
    signal: AbortSignal;
  }) => Promise<TResult>;
  /** Optional trigger locator to detect SPA DOM detachment between product pages. */
  findTriggerElement?: (root: ParentNode) => HTMLElement | null;
  /** Override root element (defaults to `document.body ?? document.documentElement`). */
  getRoot?: () => Element | null;
  /** Bounded MutationObserver timeout in milliseconds (defaults to `10000`). */
  timeoutMs?: number;
  /** Callback invoked whenever an automatic extraction completes (success or failure). */
  onResult?: (result: TResult) => void | Promise<void>;
}

/**
 * Reusable controller for automatic product extraction across initial page loads
 * and SPA client-side route transitions, aborting stale in-flight runs.
 */
export class SpaProductAutoExtractor<TResult> {
  private activeController: AbortController | null = null;
  private lastHandledKey: string | null = null;
  private readonly logger: ReturnType<typeof createLogger>;
  private readonly parseUrl: SpaProductAutoExtractorOptions<TResult>['parseUrl'];
  private readonly extractor: SpaProductAutoExtractorOptions<TResult>['extractor'];
  private readonly findTriggerElement?: (root: ParentNode) => HTMLElement | null;
  private readonly getRoot: () => Element | null;
  private readonly timeoutMs: number;
  private readonly onResult?: (result: TResult) => void | Promise<void>;

  constructor(options: SpaProductAutoExtractorOptions<TResult>) {
    this.logger = createLogger(options.scope);
    this.parseUrl = options.parseUrl;
    this.extractor = options.extractor;
    this.findTriggerElement = options.findTriggerElement;
    this.getRoot =
      options.getRoot ??
      (() => (typeof document !== 'undefined' ? (document.body ?? document.documentElement) : null));
    this.timeoutMs = options.timeoutMs ?? 10000;
    this.onResult = options.onResult;
  }

  private cancelInFlight(): void {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
  }

  private async waitForSpaDomTransition(root: Element, signal: AbortSignal): Promise<void> {
    const prevHeading = root.querySelector('h1');
    const prevHeadingText = getReadableText(prevHeading);
    const prevTrigger = this.findTriggerElement?.(root) ?? null;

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

  async handleUrlChange(
    nextUrl: string,
    prevUrl?: string,
    options: { force?: boolean } = {},
  ): Promise<TResult | null> {
    const nextInfo = this.parseUrl(nextUrl);
    if (!nextInfo) {
      if (this.lastHandledKey !== null) {
        this.logger.debug('Navigated away from product page', { nextUrl });
      }
      this.cancelInFlight();
      this.lastHandledKey = null;
      return null;
    }

    const dedupeKey = `${nextInfo.productId}:${nextInfo.productSlug}`;
    if (!options.force && this.lastHandledKey === dedupeKey) {
      this.logger.debug('Skipping duplicate auto-extraction for current product', {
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
      this.logger.warn('Cannot auto-extract product: document root unavailable');
      return null;
    }

    const prevInfo = prevUrl ? this.parseUrl(prevUrl) : null;
    if (prevInfo && prevInfo.productId !== nextInfo.productId) {
      this.logger.info('Detected SPA transition between products; waiting for DOM swap', {
        fromProductId: prevInfo.productId,
        toProductId: nextInfo.productId,
      });
      await this.waitForSpaDomTransition(root, controller.signal);
    }

    if (controller.signal.aborted) {
      return null;
    }

    this.logger.info('Auto-extracting product page', {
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
      this.logger.debug('Discarded stale auto-extraction result after navigation', {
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
