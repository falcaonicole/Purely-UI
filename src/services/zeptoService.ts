import { sendRuntimeMessage } from '@/lib/messaging';
import { zeptoStorage } from '@/lib/storage';
import type { MessageResponse } from '@/schemas/messages';
import type { ZeptoExtractionSuccess, ZeptoProductPayload } from '@/schemas/zepto';
import { toFlatProductJson } from './productPayload';
import { recordProduct } from './workspaceService';

/**
 * Requests Zepto product extraction for the active (or specified) tab via the background router.
 */
export async function extractZeptoProductFromTab(options?: {
  tabId?: number;
  timeoutMs?: number;
}): Promise<MessageResponse<ZeptoExtractionSuccess>> {
  return sendRuntimeMessage<ZeptoExtractionSuccess>({
    type: 'EXTRACT_ZEPTO_PRODUCT',
    payload: options,
  });
}

/**
 * Formats a Zepto product payload as a single flat JSON object (`productName` + all fields).
 */
export function toZeptoFlatJson(payload: ZeptoProductPayload): Record<string, string> {
  return toFlatProductJson(payload);
}

export async function recordExtractedZeptoProduct(
  extraction: ZeptoExtractionSuccess,
): Promise<void> {
  await recordProduct('zepto', extraction.data);
}

export async function getStoredZeptoProduct(
  productId: string,
): Promise<ZeptoProductPayload | null> {
  const store = await zeptoStorage.get();
  return Object.hasOwn(store.productsById, productId)
    ? (store.productsById[productId] ?? null)
    : null;
}
