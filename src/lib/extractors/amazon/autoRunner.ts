import { SpaProductAutoExtractor } from '@/lib/extractors/shared/autoRunner';
import type { AmazonExtractionResult } from '@/schemas/amazon';
import { extractAmazonProduct, type ExtractAmazonProductOptions } from './index';
import { parseAmazonProductUrl } from './url';

export interface AmazonAutoExtractorOptions {
  /** Override root element (defaults to `document.body ?? document.documentElement`). */
  getRoot?: () => Element | null;
  /** Bounded MutationObserver timeout in milliseconds (defaults to `10000`). */
  timeoutMs?: number;
  /** Custom extractor implementation (useful for unit testing). */
  extractor?: (options: ExtractAmazonProductOptions) => Promise<AmazonExtractionResult>;
  /** Callback invoked whenever an automatic extraction completes (success or failure). */
  onResult?: (result: AmazonExtractionResult) => void | Promise<void>;
}

/**
 * Coordinates automatic Amazon India product extraction across initial page loads
 * and SPA variant/route transitions (e.g. flavor/pack ASIN switches).
 */
export class AmazonAutoExtractor extends SpaProductAutoExtractor<AmazonExtractionResult> {
  constructor(options: AmazonAutoExtractorOptions = {}) {
    const baseExtractor = options.extractor ?? extractAmazonProduct;
    super({
      scope: 'amazon-auto',
      parseUrl: parseAmazonProductUrl,
      extractor: (opts) => baseExtractor(opts),
      findTriggerElement: (root) => root.querySelector('#productTitle') as HTMLElement | null,
      getRoot: options.getRoot,
      timeoutMs: options.timeoutMs,
      onResult: options.onResult,
    });
  }
}
