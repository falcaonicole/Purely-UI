import {
  parseKeyValueContainer,
  type DuplicateKeyStrategy,
  type ParseKeyValueResult,
} from '@/lib/dom/kvParser';
import type { ZeptoProductAttributes } from '@/schemas/zepto';

export type { DuplicateKeyStrategy };

export interface ParseZeptoHighlightsOptions {
  /** Elements (such as the "Highlights" heading or toggle button) to exclude from parsing. */
  excludeElements?: Element[];
  /** Strategy when distinct non-empty values share the same attribute label. Defaults to `'suffix'`. */
  duplicateStrategy?: DuplicateKeyStrategy;
  /** Emit info/warn logs for this parse pass. Set false for internal DOM probes. Defaults to `false`. */
  logResults?: boolean;
}

export interface ParseZeptoHighlightsResult extends ParseKeyValueResult {
  attributes: ZeptoProductAttributes;
}

const ZEPTO_IGNORED_TITLES = new Set([
  'highlights',
  'information',
  'product information',
  'see more',
  'see less',
  'view more',
  'view less',
  'show more',
  'show less',
  'view more details',
  'view less details',
  'product details',
]);

/**
 * Extracts structured `Key -> Value` attributes from a Zepto "Highlights" container.
 */
export function parseZeptoHighlightsContainer(
  container: Element,
  options: ParseZeptoHighlightsOptions = {},
): ParseZeptoHighlightsResult {
  return parseKeyValueContainer(container, {
    excludeElements: options.excludeElements,
    ignoredTitles: ZEPTO_IGNORED_TITLES,
    duplicateStrategy: options.duplicateStrategy,
    formatListValues: true,
    logResults: options.logResults,
    loggerScope: 'zepto-parser',
  });
}
