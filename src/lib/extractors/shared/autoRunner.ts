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
export class SpaProductAutoExtractor<TResult extends { ok: boolean }> {
  private activeController: AbortController | null = null;
  private previousDom: {
    productId: string;
    heading: Element | null;
    text: string;
    trigger: HTMLElement | null;
  } | null = null;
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
      (() =>
        typeof document !== 'undefined' ? (document.body ?? document.documentElement) : null);
    this.timeoutMs = options.timeoutMs ?? 10000;
    this.onResult = options.onResult;
  }

  private cancelInFlight(): void {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
  }

  private snapshot(root: Element, productId: string) {
    const heading = root.querySelector('h1');
    return {
      productId,
      heading,
      text: getReadableText(heading),
      trigger: this.findTriggerElement?.(root) ?? null,
    };
  }

  private async waitForSwap(root: Element, signal: AbortSignal): Promise<boolean> {
    // Compare with the previous run. The DOM may already have swapped by the time
    // the location event fires. Never label unchanged content with a new product ID.
    const previous = this.previousDom;
    if (!previous || (!previous.heading && !previous.trigger)) return true;
    const result = await waitForDomCondition(
      () => {
        if (previous.heading && !root.contains(previous.heading)) return true;
        if (previous.trigger && !root.contains(previous.trigger)) return true;
        const heading = root.querySelector('h1');
        return (
          !!heading && (heading !== previous.heading || getReadableText(heading) !== previous.text)
        );
      },
      { root, timeoutMs: this.timeoutMs, signal },
    );
    return result.status === 'matched';
  }

  async handleUrlChange(
    nextUrl: string,
    prevUrl?: string,
    options: { force?: boolean } = {},
  ): Promise<TResult | null> {
    const info = this.parseUrl(nextUrl);
    if (!info) {
      this.dispose();
      return null;
    }
    const key = info.productId;
    if (!options.force && this.lastHandledKey === key) return null;
    this.cancelInFlight();
    const controller = new AbortController();
    this.activeController = controller;
    this.lastHandledKey = key;
    let completed = false;
    try {
      const root = this.getRoot();
      if (!root) return null;
      const previous = this.previousDom ?? (prevUrl && this.parseUrl(prevUrl));
      if (
        previous &&
        previous.productId !== key &&
        !(await this.waitForSwap(root, controller.signal))
      ) {
        this.logger.warn('Skipped extraction because the product DOM did not change');
        return null;
      }
      if (controller.signal.aborted) return null;
      this.previousDom = this.snapshot(root, key);
      const result = await this.extractor({
        url: info.url,
        root,
        timeoutMs: this.timeoutMs,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return null;
      this.previousDom = this.snapshot(root, key);
      await this.onResult?.(result);
      completed = result.ok;
      return result;
    } finally {
      if (this.activeController === controller) {
        this.activeController = null;
        if (!completed) this.lastHandledKey = null;
      }
    }
  }

  dispose(): void {
    this.cancelInFlight();
    this.lastHandledKey = null;
    this.previousDom = null;
  }
}
