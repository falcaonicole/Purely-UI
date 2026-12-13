import { createLogger } from '@/lib/logger';
import {
  AmazonProductPayloadSchema,
  type AmazonExtractionErrorCode,
  type AmazonExtractionResult,
  type AmazonProductAttributes,
} from '@/schemas/amazon';
import {
  parseAmazonImportantInformation,
  parseAmazonItemDetails,
  type DuplicateKeyStrategy,
} from './parser';
import { prepareAmazonDomSections } from './section';
import { parseAmazonProductUrl } from './url';

const logger = createLogger('amazon-extractor');

export interface ExtractAmazonProductOptions {
  /** Override current page URL (defaults to `window.location.href`). */
  url?: string;
  /** Override DOM root element (defaults to `document.body ?? document.documentElement`). */
  root?: Element | null;
  /** Bounded MutationObserver timeout in milliseconds (defaults to `5000`). */
  timeoutMs?: number;
  /** Optional AbortSignal to cancel extraction. */
  signal?: AbortSignal;
  /** Duplicate attribute title resolution strategy (defaults to `'suffix'`). */
  duplicateStrategy?: DuplicateKeyStrategy;
}

function buildFailure(
  code: AmazonExtractionErrorCode,
  message: string,
  warnings: string[] = [],
  details?: unknown,
): AmazonExtractionResult {
  return {
    ok: false,
    error: { code, message, details },
    warnings,
  };
}

function mergeSectionAttributes(
  itemDetails: AmazonProductAttributes,
  importantInformation: AmazonProductAttributes,
  warnings: string[],
): AmazonProductAttributes {
  const merged: AmazonProductAttributes = { ...itemDetails };

  for (const [key, value] of Object.entries(importantInformation)) {
    const existing = merged[key];
    if (existing === undefined) {
      merged[key] = value;
      continue;
    }
    if (existing === value) {
      continue;
    }

    warnings.push(`Important Information field "${key}" collides with Item Details field`);
    let index = 2;
    let candidate = `${key} (${index})`;
    while (merged[candidate] !== undefined) {
      index += 1;
      candidate = `${key} (${index})`;
    }
    merged[candidate] = value;
  }

  return merged;
}

/**
 * Extracts the product title, Item Details & Measurements (expanding collapsible sections),
 * and `#important-information` from an Amazon India product page.
 */
export async function extractAmazonProduct(
  options: ExtractAmazonProductOptions = {},
): Promise<AmazonExtractionResult> {
  const startedAt = Date.now();
  const warnings: string[] = [];

  try {
    const targetUrl =
      options.url ?? (typeof window !== 'undefined' ? window.location.href : '');

    logger.info('Starting Amazon India product extraction', { targetUrl });

    const urlInfo = parseAmazonProductUrl(targetUrl);
    if (!urlInfo) {
      logger.warn('URL is not an Amazon India product page', { targetUrl });
      return buildFailure(
        'INVALID_URL',
        'URL does not match https://www.amazon.in/<product-name>/dp/<ASIN>/ or /dp/<ASIN>',
        warnings,
        { url: targetUrl },
      );
    }

    logger.info('Detected Amazon India product URL', {
      asin: urlInfo.productId,
      productSlug: urlInfo.productSlug,
    });

    const root =
      options.root ??
      (typeof document !== 'undefined' ? (document.body ?? document.documentElement) : null);

    if (!root) {
      return buildFailure('EXTRACTION_FAILED', 'Document root is unavailable', warnings);
    }

    const timeoutMs = options.timeoutMs ?? 5000;
    const domReady = await prepareAmazonDomSections({
      root,
      timeoutMs,
      signal: options.signal,
    });

    if (domReady.status === 'aborted') {
      return buildFailure('EXTRACTION_FAILED', 'Extraction was aborted', warnings);
    }

    if (domReady.status === 'title_not_found' || !domReady.productTitle) {
      return buildFailure(
        'TITLE_NOT_FOUND',
        'Could not locate Amazon product title (#title_feature_div #productTitle)',
        warnings,
      );
    }

    if (domReady.usedTitleFallback) {
      warnings.push('Used fallback selector for Amazon product title');
    }

    const parsedDetails = parseAmazonItemDetails(domReady.detailContainers, {
      duplicateStrategy: options.duplicateStrategy,
      excludeElements: domReady.expanderTriggers,
    });
    warnings.push(...parsedDetails.warnings);

    const parsedImportantInfo = domReady.importantInfoContainer
      ? parseAmazonImportantInformation(domReady.importantInfoContainer, {
          duplicateStrategy: options.duplicateStrategy,
        })
      : { attributes: {}, warnings: [] };
    warnings.push(...parsedImportantInfo.warnings);

    const combinedAttributes = mergeSectionAttributes(
      parsedDetails.attributes,
      parsedImportantInfo.attributes,
      warnings,
    );

    const itemDetailsCount = Object.keys(parsedDetails.attributes).length;
    const importantInfoCount = Object.keys(parsedImportantInfo.attributes).length;
    const pairCount = Object.keys(combinedAttributes).length;

    if (pairCount === 0) {
      logger.warn('No Item Details or Important Information found on Amazon page', {
        asin: urlInfo.productId,
        warnings,
      });
      return buildFailure(
        'NO_DETAILS_FOUND',
        'No Item Details, Measurements, or Important Information pairs were found on this page',
        warnings,
      );
    }

    const payloadValidation = AmazonProductPayloadSchema.safeParse({
      productId: urlInfo.productId,
      productSlug: urlInfo.productSlug,
      url: urlInfo.url,
      productTitle: domReady.productTitle,
      itemDetails: parsedDetails.attributes,
      importantInformation: parsedImportantInfo.attributes,
      attributes: combinedAttributes,
      extractedAt: new Date().toISOString(),
    });

    if (!payloadValidation.success) {
      logger.error('Extracted Amazon payload failed schema validation', payloadValidation.error);
      return buildFailure(
        'VALIDATION_ERROR',
        'Extracted Amazon product payload failed schema validation',
        warnings,
        payloadValidation.error.flatten(),
      );
    }

    const durationMs = Math.max(0, Date.now() - startedAt);
    logger.info('Extracted Amazon India product details', {
      asin: urlInfo.productId,
      productTitle: payloadValidation.data.productTitle,
      expandedSections: domReady.expandedSections,
      itemDetailsCount,
      importantInfoCount,
      pairCount,
      durationMs,
    });
    logger.info(
      'Extracted Amazon product JSON:\n' +
        JSON.stringify(
          {
            productName: payloadValidation.data.productTitle,
            ...payloadValidation.data.attributes,
          },
          null,
          2,
        ),
    );

    return {
      ok: true,
      data: payloadValidation.data,
      warnings,
      meta: {
        expandedSections: domReady.expandedSections,
        durationMs,
        pairCount,
        itemDetailsCount,
        importantInfoCount,
      },
    };
  } catch (error) {
    logger.error('Unexpected Amazon extraction error', error);
    return buildFailure(
      'EXTRACTION_FAILED',
      error instanceof Error ? error.message : 'Unexpected Amazon extraction failure',
      warnings,
    );
  }
}

export { isAmazonProductUrl, parseAmazonProductUrl } from './url';
export {
  cleanAmazonKey,
  cleanAmazonText,
  parseAmazonImportantInformation,
  parseAmazonItemDetails,
  type DuplicateKeyStrategy,
} from './parser';
export {
  collectAmazonDetailContainers,
  extractAmazonProductTitle,
  findImportantInformationContainer,
  prepareAmazonDomSections,
} from './section';
export { AmazonAutoExtractor, type AmazonAutoExtractorOptions } from './autoRunner';
