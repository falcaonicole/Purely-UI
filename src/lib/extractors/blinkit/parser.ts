import {
  parseKeyValueContainer,
  type DuplicateKeyStrategy,
  type ParseKeyValueResult,
} from '@/lib/dom/kvParser';
import type { BlinkitProductAttributes } from '@/schemas/blinkit';

export type { DuplicateKeyStrategy };

export interface ParseAttributesOptions {
  /** Elements (such as the "View more details" toggle button) to exclude from parsing. */
  excludeElements?: Element[];
  /** Strategy when distinct non-empty values share the same attribute title. Defaults to `'suffix'`. */
  duplicateStrategy?: DuplicateKeyStrategy;
  /** Emit info/warn logs for this parse pass. Set false for internal DOM probes. Defaults to `false`. */
  logResults?: boolean;
}

export interface ParseAttributesResult extends ParseKeyValueResult {
  attributes: BlinkitProductAttributes;
}

const BLINKIT_IGNORED_TITLES = new Set([
  'view more details',
  'view less details',
  'show more details',
  'show less details',
  'more details',
  'hide details',
  'product details',
]);

/**
 * Extracts structured `Title -> Value` product attributes from a Blinkit details container.
 */
export function parseBlinkitDetailsContainer(
  container: Element,
  options: ParseAttributesOptions = {},
): ParseAttributesResult {
  return parseKeyValueContainer(container, {
    excludeElements: options.excludeElements,
    ignoredTitles: BLINKIT_IGNORED_TITLES,
    duplicateStrategy: options.duplicateStrategy,
    logResults: options.logResults,
    loggerScope: 'blinkit-parser',
  });
}
