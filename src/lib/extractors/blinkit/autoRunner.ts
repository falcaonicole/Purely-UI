import { SpaProductAutoExtractor } from '@/lib/extractors/shared/autoRunner';
import type { BlinkitExtractionResult } from '@/schemas/blinkit';
import { extractBlinkitProduct, type ExtractBlinkitProductOptions } from './index';
import { findDetailsTrigger } from './section';
import { parseBlinkitProductUrl } from './url';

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
 * and SPA client-side route transitions.
 */
export class BlinkitAutoExtractor extends SpaProductAutoExtractor<BlinkitExtractionResult> {
  constructor(options: BlinkitAutoExtractorOptions = {}) {
    const baseExtractor = options.extractor ?? extractBlinkitProduct;
    super({
      scope: 'blinkit-auto',
      parseUrl: parseBlinkitProductUrl,
      extractor: (opts) => baseExtractor(opts),
      findTriggerElement: (root) => findDetailsTrigger(root)?.element ?? null,
      getRoot: options.getRoot,
      timeoutMs: options.timeoutMs,
      onResult: options.onResult,
    });
  }
}
