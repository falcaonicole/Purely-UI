import { createLogger } from '@/lib/logger';
import {
  BlinkitProductPayloadSchema,
  type BlinkitExtractionErrorCode,
  type BlinkitExtractionResult,
} from '@/schemas/blinkit';
import { parseBlinkitDetailsContainer, type DuplicateKeyStrategy } from './parser';
import { ensureBlinkitDetailsExpanded } from './section';
import { extractBlinkitProductTitle } from './title';
import { parseBlinkitProductUrl } from './url';

const logger = createLogger('blinkit-extractor');

export interface ExtractBlinkitProductOptions {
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
  code: BlinkitExtractionErrorCode,
  message: string,
  warnings: string[] = [],
  details?: unknown,
): BlinkitExtractionResult {
  return {
    ok: false,
    error: { code, message, details },
    warnings,
  };
}

/**
 * Extracts structured product details (`Record<string, string>`) from a Blinkit product page.
 * Validates URL, expands "View more details" if collapsed, waits via MutationObserver,
 * parses Title -> Value pairs, and returns a Zod-validated, JSON-serializable payload.
 */
export async function extractBlinkitProduct(
  options: ExtractBlinkitProductOptions = {},
): Promise<BlinkitExtractionResult> {
  const startedAt = Date.now();
  const warnings: string[] = [];

  try {
    const targetUrl =
      options.url ?? (typeof window !== 'undefined' ? window.location.href : '');

    logger.info('Starting Blinkit product extraction', { targetUrl });

    const urlInfo = parseBlinkitProductUrl(targetUrl);
    if (!urlInfo) {
      logger.warn('URL is not a Blinkit product page', { targetUrl });
      return buildFailure(
        'INVALID_URL',
        'URL does not match https://blinkit.com/prn/{product-name}/prid/{product-id}',
        warnings,
        { url: targetUrl },
      );
    }

    logger.info('Detected Blinkit product URL', {
      productId: urlInfo.productId,
      productSlug: urlInfo.productSlug,
    });

    const root =
      options.root ??
      (typeof document !== 'undefined' ? (document.body ?? document.documentElement) : null);

    if (!root) {
      return buildFailure('EXTRACTION_FAILED', 'Document root is unavailable', warnings);
    }

    const sectionResult = await ensureBlinkitDetailsExpanded({
      root,
      timeoutMs: options.timeoutMs,
      signal: options.signal,
    });

    if (sectionResult.status !== 'ready') {
      switch (sectionResult.status) {
        case 'aborted':
          return buildFailure('EXTRACTION_FAILED', 'Extraction was aborted', warnings);
        case 'section_not_found':
          logger.warn('Could not locate "View more details" section', {
            productId: urlInfo.productId,
          });
          return buildFailure(
            'SECTION_NOT_FOUND',
            'Could not locate the "View more details" section on this Blinkit page',
            warnings,
          );
        case 'expansion_timeout':
          logger.warn('Timed out waiting for Blinkit product details to render', {
            productId: urlInfo.productId,
          });
          return buildFailure(
            'EXPANSION_TIMEOUT',
            'Timed out waiting for dynamic product details after expanding section',
            warnings,
          );
      }
    }

    const parsedDetails = parseBlinkitDetailsContainer(sectionResult.container, {
      excludeElements: sectionResult.trigger ? [sectionResult.trigger] : [],
      duplicateStrategy: options.duplicateStrategy,
      logResults: true,
    });

    warnings.push(...parsedDetails.warnings);

    const pairCount = Object.keys(parsedDetails.attributes).length;
    if (pairCount === 0) {
      logger.warn('No Title -> Value pairs found in Blinkit details section', {
        productId: urlInfo.productId,
        warnings,
      });
      return buildFailure(
        'NO_DETAILS_FOUND',
        'No product detail key-value pairs were found inside the details section',
        warnings,
      );
    }

    const productName = extractBlinkitProductTitle(root, {
      detailsContainer: sectionResult.container,
      productSlug: urlInfo.productSlug,
    });

    const payloadValidation = BlinkitProductPayloadSchema.safeParse({
      productId: urlInfo.productId,
      productSlug: urlInfo.productSlug,
      url: urlInfo.url,
      productName,
      productTitle: productName,
      attributes: parsedDetails.attributes,
      extractedAt: new Date().toISOString(),
    });

    if (!payloadValidation.success) {
      logger.error('Extracted payload failed schema validation', payloadValidation.error);
      return buildFailure(
        'VALIDATION_ERROR',
        'Extracted Blinkit product payload failed schema validation',
        warnings,
        payloadValidation.error.flatten(),
      );
    }

    const durationMs = Math.max(0, Date.now() - startedAt);
    logger.info('Extracted Blinkit product attributes', {
      productId: urlInfo.productId,
      productName: payloadValidation.data.productName,
      pairCount,
      durationMs,
      expandedSection: sectionResult.expandedSection,
      alreadyExpanded: sectionResult.alreadyExpanded,
    });
    logger.info(
      'Extracted Blinkit product JSON:\n' +
        JSON.stringify(
          {
            ...(payloadValidation.data.productName
              ? { productName: payloadValidation.data.productName }
              : {}),
            ...payloadValidation.data.attributes,
          },
          null,
          2,
        ),
    );
    logger.info(
      'Full Blinkit payload JSON:\n' + JSON.stringify(payloadValidation.data, null, 2),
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
      },
    };
  } catch (error) {
    logger.error('Unexpected Blinkit extraction error', error);
    return buildFailure(
      'EXTRACTION_FAILED',
      error instanceof Error ? error.message : 'Unexpected extraction failure',
      warnings,
    );
  }
}

export { isBlinkitProductUrl, parseBlinkitProductUrl } from './url';
export { parseBlinkitDetailsContainer, type DuplicateKeyStrategy } from './parser';
export { ensureBlinkitDetailsExpanded, findDetailsTrigger } from './section';
export { extractBlinkitProductTitle, type ExtractBlinkitTitleOptions } from './title';
export { BlinkitAutoExtractor, type BlinkitAutoExtractorOptions } from './autoRunner';
