import { browser } from '#imports';
import { parseAmazonProductUrl } from '@/lib/extractors/amazon/url';
import { parseBlinkitProductUrl } from '@/lib/extractors/blinkit/url';
import { parseZeptoProductUrl } from '@/lib/extractors/zepto/url';
import { createLogger } from '@/lib/logger';
import { AmazonExtractionSuccessSchema } from '@/schemas/amazon';
import { BlinkitExtractionSuccessSchema } from '@/schemas/blinkit';
import { ZeptoExtractionSuccessSchema } from '@/schemas/zepto';
import {
  createErrorResponse,
  createSuccessResponse,
  type ExtensionMessage,
} from '@/schemas/messages';
import { startAnalysis } from '@/services/analysisService';
import { toFlatProductJson } from '@/services/productPayload';
import { recordProduct } from '@/services/workspaceService';
import { getActiveTab, sendMessageToTab } from './tabs';

const logger = createLogger('products');
const sites = {
  amazon: {
    parse: parseAmazonProductUrl,
    schema: AmazonExtractionSuccessSchema,
    type: 'EXTRACT_AMAZON_PRODUCT',
  },
  blinkit: {
    parse: parseBlinkitProductUrl,
    schema: BlinkitExtractionSuccessSchema,
    type: 'EXTRACT_BLINKIT_PRODUCT',
  },
  zepto: {
    parse: parseZeptoProductUrl,
    schema: ZeptoExtractionSuccessSchema,
    type: 'EXTRACT_ZEPTO_PRODUCT',
  },
} as const;
type Marketplace = keyof typeof sites;
type ManualRequest = Extract<ExtensionMessage, { type: (typeof sites)[Marketplace]['type'] }>;

function sameOrigin(url: string, other: string) {
  try {
    return new URL(url).origin === new URL(other).origin;
  } catch {
    return false;
  }
}

async function persistExtraction(
  marketplace: Marketplace,
  raw: unknown,
  tabId: number | undefined,
  source: { documentUrl: string | undefined } | { requestedUrl: string },
) {
  const site = sites[marketplace];
  const parsed = site.schema.safeParse(raw);
  if (!parsed.success || Object.keys(parsed.data.data.attributes).length === 0) {
    return createErrorResponse(
      'VALIDATION_ERROR',
      'Invalid extraction. Refresh the product page and try again.',
    );
  }
  const { data } = parsed.data;
  const matches = (url?: string) => {
    const info = url && site.parse(url);
    return info && info.productId === data.productId && info.productSlug === data.productSlug;
  };
  // Chrome keeps the original document URL in sender.url after pushState.
  // The live tab identifies the product. Manual requests also pin the starting product.
  const liveUrl = tabId ? (await browser.tabs.get(tabId)).url : undefined;
  const validSource =
    'requestedUrl' in source
      ? matches(source.requestedUrl)
      : source.documentUrl && sameOrigin(source.documentUrl, data.url);
  if (
    !tabId ||
    !validSource ||
    !matches(data.url) ||
    !liveUrl ||
    !sameOrigin(liveUrl, data.url) ||
    !matches(liveUrl)
  ) {
    return createErrorResponse(
      'UNSUPPORTED_CONTEXT',
      'Product page changed. Please extract again.',
    );
  }
  await recordProduct(marketplace, data);
  void startAnalysis(toFlatProductJson(data), {
    tabId,
    marketplace,
    productId: data.productId,
  }).catch(() => logger.warn('Product saved locally but analysis could not be started'));
  return createSuccessResponse(parsed.data);
}

export async function extractFromTab(marketplace: Marketplace, message: ManualRequest) {
  const tabId = message.payload?.tabId ?? (await getActiveTab())?.id;
  if (!tabId) return createErrorResponse('NOT_FOUND', 'No active tab found');
  const { url } = await browser.tabs.get(tabId);
  const site = sites[marketplace];
  if (!url || !site.parse(url)) {
    return createErrorResponse('UNSUPPORTED_CONTEXT', 'Open a supported product page first.');
  }
  const response = await sendMessageToTab(tabId, {
    type: site.type,
    payload: { timeoutMs: message.payload?.timeoutMs },
  });
  if (!response.ok) return response;
  return persistExtraction(marketplace, response.data, tabId, { requestedUrl: url });
}

export async function recordAutomatic(
  marketplace: Marketplace,
  raw: unknown,
  tabId?: number,
  sourceUrl?: string,
) {
  const result = await persistExtraction(marketplace, raw, tabId, { documentUrl: sourceUrl });
  if (!result.ok) return result;
  return createSuccessResponse({
    saved: true,
    productId: result.data.data.productId,
    pairCount: result.data.meta.pairCount,
  });
}
