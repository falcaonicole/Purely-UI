import { createLogger } from '@/lib/logger';
import {
  ZeptoProductPayloadSchema,
  type ZeptoExtractionErrorCode,
  type ZeptoExtractionResult,
  type ZeptoProductAttributes,
} from '@/schemas/zepto';
import { parseZeptoHighlightsContainer, type DuplicateKeyStrategy } from './parser';
import { ensureZeptoHighlightsReady } from './section';
import { parseZeptoProductUrl } from './url';

const logger = createLogger('zepto-extractor');

export interface ExtractZeptoProductOptions {
  /** Override current page URL (defaults to `window.location.href`). */
  url?: string;
  /** Override DOM root element (defaults to `document.body ?? document.documentElement`). */
  root?: Element | null;
  /** Bounded MutationObserver timeout in milliseconds (defaults to `5000`). */
  timeoutMs?: number;
  /** Optional AbortSignal to cancel extraction. */
  signal?: AbortSignal;
  /** Duplicate attribute label resolution strategy (defaults to `'suffix'`). */
  duplicateStrategy?: DuplicateKeyStrategy;
}

function buildFailure(
  code: ZeptoExtractionErrorCode,
  message: string,
  warnings: string[] = [],
  details?: unknown,
): ZeptoExtractionResult {
  return {
    ok: false,
    error: { code, message, details },
    warnings,
  };
}

function mergeSectionAttributes(
  highlights: ZeptoProductAttributes,
  information: ZeptoProductAttributes,
  warnings: string[],
): ZeptoProductAttributes {
  const merged: ZeptoProductAttributes = { ...highlights };

  for (const [key, value] of Object.entries(information)) {
    const existing = merged[key];
    if (existing === undefined) {
      merged[key] = value;
      continue;
    }
    if (existing === value) {
      continue;
    }

    warnings.push(`Information field "${key}" collides with Highlights field`);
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
 * Extracts the product title (`<h1>`), "Highlights" attributes, and "Information"
 * attributes from a Zepto product page.
 */
export async function extractZeptoProduct(
  options: ExtractZeptoProductOptions = {},
): Promise<ZeptoExtractionResult> {
  const startedAt = Date.now();
  const warnings: string[] = [];

  try {
    const targetUrl =
      options.url ?? (typeof window !== 'undefined' ? window.location.href : '');

    logger.info('Starting Zepto product extraction', { targetUrl });

    const urlInfo = parseZeptoProductUrl(targetUrl);
    if (!urlInfo) {
      logger.warn('URL is not a Zepto product page', { targetUrl });
      return buildFailure(
        'INVALID_URL',
        'URL does not match https://www.zepto.com/pn/{product-slug}/pvid/{product-uuid}',
        warnings,
        { url: targetUrl },
      );
    }

    logger.info('Detected Zepto product URL', {
      productId: urlInfo.productId,
      productSlug: urlInfo.productSlug,
    });

    const root =
      options.root ??
      (typeof document !== 'undefined' ? (document.body ?? document.documentElement) : null);

    if (!root) {
      return buildFailure('EXTRACTION_FAILED', 'Document root is unavailable', warnings);
    }

    const sectionResult = await ensureZeptoHighlightsReady({
      root,
      timeoutMs: options.timeoutMs,
      signal: options.signal,
    });

    if (sectionResult.status !== 'ready') {
      switch (sectionResult.status) {
        case 'aborted':
          return buildFailure('EXTRACTION_FAILED', 'Extraction was aborted', warnings);
        case 'title_not_found':
          logger.warn('Could not extract Zepto product title', {
            productId: urlInfo.productId,
          });
          return buildFailure(
            'TITLE_NOT_FOUND',
            'Could not find a valid product title (<h1>) on this Zepto page',
            warnings,
          );
        case 'section_not_found':
          logger.warn('Could not locate Zepto "Highlights" section', {
            productId: urlInfo.productId,
          });
          return buildFailure(
            'SECTION_NOT_FOUND',
            'Could not locate the "Highlights" section on this Zepto page',
            warnings,
          );
        case 'expansion_timeout':
          logger.warn('Timed out waiting for Zepto Highlights details to render', {
            productId: urlInfo.productId,
          });
          return buildFailure(
            'EXPANSION_TIMEOUT',
            'Timed out waiting for dynamic Highlights details after expanding section',
            warnings,
          );
      }
    }

    const excludeElements: Element[] = [sectionResult.heading];
    if (sectionResult.trigger) {
      excludeElements.push(sectionResult.trigger);
    }

    const parsedHighlights = parseZeptoHighlightsContainer(sectionResult.container, {
      excludeElements,
      duplicateStrategy: options.duplicateStrategy,
      logResults: true,
    });
    warnings.push(...parsedHighlights.warnings);

    let informationAttributes: ZeptoProductAttributes = {};
    if (sectionResult.informationContainer) {
      const infoExcludes = sectionResult.informationHeading
        ? [sectionResult.informationHeading]
        : [];
      const parsedInformation = parseZeptoHighlightsContainer(
        sectionResult.informationContainer,
        {
          excludeElements: infoExcludes,
          duplicateStrategy: options.duplicateStrategy,
          logResults: true,
        },
      );
      informationAttributes = parsedInformation.attributes;
      warnings.push(...parsedInformation.warnings);
    }

    const combinedAttributes = mergeSectionAttributes(
      parsedHighlights.attributes,
      informationAttributes,
      warnings,
    );

    const highlightsCount = Object.keys(parsedHighlights.attributes).length;
    const informationCount = Object.keys(informationAttributes).length;
    const pairCount = Object.keys(combinedAttributes).length;

    if (pairCount === 0) {
      logger.warn('No Key -> Value pairs found in Zepto Highlights/Information sections', {
        productId: urlInfo.productId,
        warnings,
      });
      return buildFailure(
        'NO_DETAILS_FOUND',
        'No product detail key-value pairs were found inside the Highlights section',
        warnings,
      );
    }

    const payloadValidation = ZeptoProductPayloadSchema.safeParse({
      productId: urlInfo.productId,
      productSlug: urlInfo.productSlug,
      url: urlInfo.url,
      productTitle: sectionResult.productTitle,
      highlights: parsedHighlights.attributes,
      information: informationAttributes,
      attributes: combinedAttributes,
      extractedAt: new Date().toISOString(),
    });

    if (!payloadValidation.success) {
      logger.error('Extracted Zepto payload failed schema validation', payloadValidation.error);
      return buildFailure(
        'VALIDATION_ERROR',
        'Extracted Zepto product payload failed schema validation',
        warnings,
        payloadValidation.error.flatten(),
      );
    }

    const durationMs = Math.max(0, Date.now() - startedAt);
    logger.info('Extracted Zepto product details', {
      productId: urlInfo.productId,
      productTitle: payloadValidation.data.productTitle,
      highlightsCount,
      informationCount,
      pairCount,
      durationMs,
      expandedSection: sectionResult.expandedSection,
      alreadyExpanded: sectionResult.alreadyExpanded,
    });
    logger.info(
      'Extracted Zepto product JSON:\n' +
        JSON.stringify(
          {
            productName: payloadValidation.data.productTitle,
            ...payloadValidation.data.attributes,
          },
          null,
          2,
        ),
    );
    logger.debug(
      'Full Zepto payload JSON:\n' + JSON.stringify(payloadValidation.data, null, 2),
    );

    return {
      ok: true,
      data: payloadValidation.data,
      warnings,
      meta: {
        expandedSection: sectionResult.expandedSection,
        alreadyExpanded: sectionResult.alreadyExpanded,
        durationMs,
        pairCount,
        highlightsCount,
        informationCount,
      },
    };
  } catch (error) {
    logger.error('Unexpected Zepto extraction error', error);
    return buildFailure(
      'EXTRACTION_FAILED',
      error instanceof Error ? error.message : 'Unexpected Zepto extraction failure',
      warnings,
    );
  }
}

export { isZeptoProductUrl, parseZeptoProductUrl } from './url';
export { parseZeptoHighlightsContainer, type DuplicateKeyStrategy } from './parser';
export {
  ensureZeptoHighlightsReady,
  extractZeptoProductTitle,
  findHighlightsHeading,
  findInformationHeading,
  resolveHighlightsContainer,
  resolveSectionContainer,
} from './section';
export { ZeptoAutoExtractor, type ZeptoAutoExtractorOptions } from './autoRunner';
