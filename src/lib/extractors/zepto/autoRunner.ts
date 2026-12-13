import { SpaProductAutoExtractor } from '@/lib/extractors/shared/autoRunner';
import type { ZeptoExtractionResult } from '@/schemas/zepto';
import { extractZeptoProduct, type ExtractZeptoProductOptions } from './index';
import { findHighlightsHeading } from './section';
import { parseZeptoProductUrl } from './url';

export interface ZeptoAutoExtractorOptions {
  /** Override root element (defaults to `document.body ?? document.documentElement`). */
  getRoot?: () => Element | null;
  /** Bounded MutationObserver timeout in milliseconds (defaults to `10000`). */
  timeoutMs?: number;
  /** Custom extractor implementation (useful for unit testing). */
  extractor?: (options: ExtractZeptoProductOptions) => Promise<ZeptoExtractionResult>;
  /** Callback invoked whenever an automatic extraction completes (success or failure). */
  onResult?: (result: ZeptoExtractionResult) => void | Promise<void>;
}

/**
 * Coordinates automatic Zepto product extraction across initial page loads
 * and SPA client-side route transitions.
 */
export class ZeptoAutoExtractor extends SpaProductAutoExtractor<ZeptoExtractionResult> {
  constructor(options: ZeptoAutoExtractorOptions = {}) {
    const baseExtractor = options.extractor ?? extractZeptoProduct;
    super({
      scope: 'zepto-auto',
      parseUrl: parseZeptoProductUrl,
      extractor: (opts) => baseExtractor(opts),
      findTriggerElement: findHighlightsHeading,
      getRoot: options.getRoot,
      timeoutMs: options.timeoutMs,
      onResult: options.onResult,
    });
  }
}
