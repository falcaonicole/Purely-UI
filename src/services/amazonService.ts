import { sendRuntimeMessage } from '@/lib/messaging';
import { amazonStorage } from '@/lib/storage';
import type { AmazonExtractionSuccess, AmazonProductPayload } from '@/schemas/amazon';
import type { MessageResponse } from '@/schemas/messages';
import type { PageItem } from '@/schemas/workspace';
import {
  toFlatProductJson,
} from './productPayload';
import { savePageItem } from './workspaceService';

/**
 * Requests Amazon India product extraction for the active (or specified) tab via background.
 */
export async function extractAmazonProductFromTab(options?: {
  tabId?: number;
  timeoutMs?: number;
}): Promise<MessageResponse<AmazonExtractionSuccess>> {
  return sendRuntimeMessage<AmazonExtractionSuccess>({
    type: 'EXTRACT_AMAZON_PRODUCT',
    payload: options,
  });
}

/**
 * Formats an Amazon product payload as a single flat JSON object (`productName` + all fields).
 */
export function toAmazonFlatJson(payload: AmazonProductPayload): Record<string, string> {
  return toFlatProductJson(payload);
}

/**
 * Persists an extracted Amazon product record into local extension workspace storage.
 */
export async function saveAmazonProductToWorkspace(
  payload: AmazonProductPayload,
): Promise<PageItem> {
  return savePageItem({
    title: payload.productTitle,
    url: payload.url,
    notes: JSON.stringify(toFlatProductJson(payload), null, 2),
    tags: ['amazon'],
  });
}

/**
 * Persists an auto-extracted (or manually extracted) Amazon product into both
 * `amazonStorage` (indexed by ASIN) and the general workspace library.
 */
export async function recordExtractedAmazonProduct(
  extraction: AmazonExtractionSuccess,
): Promise<void> {
  const payload = extraction.data;

  await amazonStorage.update((current) => ({
    ...current,
    lastExtractedProductId: payload.productId,
    productsById: {
      ...current.productsById,
      [payload.productId]: payload,
    },
  }));

  await saveAmazonProductToWorkspace(payload);
}

export async function getStoredAmazonProduct(
  productId: string,
): Promise<AmazonProductPayload | null> {
  const store = await amazonStorage.get();
  return store.productsById[productId] ?? null;
}
