import { sendRuntimeMessage } from '@/lib/messaging';
import { blinkitStorage } from '@/lib/storage';
import type { BlinkitExtractionSuccess, BlinkitProductPayload } from '@/schemas/blinkit';
import type { MessageResponse } from '@/schemas/messages';
import { toFlatProductJson } from './productPayload';
import { recordProduct } from './workspaceService';

/**
 * Requests Blinkit product extraction for the active (or specified) tab via the background router.
 */
export async function extractBlinkitProductFromTab(options?: {
  tabId?: number;
  timeoutMs?: number;
}): Promise<MessageResponse<BlinkitExtractionSuccess>> {
  return sendRuntimeMessage<BlinkitExtractionSuccess>({
    type: 'EXTRACT_BLINKIT_PRODUCT',
    payload: options,
  });
}

/**
 * Formats a Blinkit product payload as a single flat JSON object (`productName` + all fields).
 */
export function toBlinkitFlatJson(payload: BlinkitProductPayload): Record<string, string> {
  return toFlatProductJson(payload);
}

export async function recordExtractedBlinkitProduct(
  extraction: BlinkitExtractionSuccess,
): Promise<void> {
  await recordProduct('blinkit', extraction.data);
}

export async function getStoredBlinkitProduct(
  productId: string,
): Promise<BlinkitProductPayload | null> {
  const store = await blinkitStorage.get();
  return Object.hasOwn(store.productsById, productId)
    ? (store.productsById[productId] ?? null)
    : null;
}
