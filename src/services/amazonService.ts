import { sendRuntimeMessage } from '@/lib/messaging';
import { amazonStorage } from '@/lib/storage';
import type { AmazonExtractionSuccess, AmazonProductPayload } from '@/schemas/amazon';
import type { MessageResponse } from '@/schemas/messages';
import { toFlatProductJson } from './productPayload';
import { recordProduct } from './workspaceService';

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

export async function recordExtractedAmazonProduct(
  extraction: AmazonExtractionSuccess,
): Promise<void> {
  await recordProduct('amazon', extraction.data);
}

export async function getStoredAmazonProduct(
  productId: string,
): Promise<AmazonProductPayload | null> {
  const store = await amazonStorage.get();
  return Object.hasOwn(store.productsById, productId)
    ? (store.productsById[productId] ?? null)
    : null;
}
