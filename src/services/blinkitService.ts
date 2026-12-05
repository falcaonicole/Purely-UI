import { sendRuntimeMessage } from '@/lib/messaging';
import { blinkitStorage } from '@/lib/storage';
import type { BlinkitExtractionSuccess, BlinkitProductPayload } from '@/schemas/blinkit';
import type { MessageResponse } from '@/schemas/messages';
import type { PageItem } from '@/schemas/workspace';
import { savePageItem } from './workspaceService';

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
 * Formats a Blinkit product payload as clean JSON-serializable data
 * suitable for FastAPI ingestion or workspace persistence.
 */
export function toFastApiPayload(payload: BlinkitProductPayload): {
  product_id: string;
  product_slug: string;
  url: string;
  product_title?: string;
  attributes: Record<string, string>;
  extracted_at: string;
} {
  return {
    product_id: payload.productId,
    product_slug: payload.productSlug,
    url: payload.url,
    ...(payload.productTitle ? { product_title: payload.productTitle } : {}),
    attributes: payload.attributes,
    extracted_at: payload.extractedAt,
  };
}

/**
 * Persists an extracted Blinkit product record into local extension workspace storage.
 */
export async function saveBlinkitProductToWorkspace(
  payload: BlinkitProductPayload,
): Promise<PageItem> {
  return savePageItem({
    title: payload.productTitle ?? payload.productSlug,
    url: payload.url,
    notes: JSON.stringify(payload.attributes, null, 2),
    tags: ['blinkit'],
  });
}

/**
 * Persists an auto-extracted (or manually extracted) Blinkit product into both
 * `blinkitStorage` (indexed by `productId`) and the general workspace library.
 */
export async function recordExtractedBlinkitProduct(
  extraction: BlinkitExtractionSuccess,
): Promise<void> {
  const payload = extraction.data;

  await blinkitStorage.update((current) => ({
    ...current,
    lastExtractedProductId: payload.productId,
    productsById: {
      ...current.productsById,
      [payload.productId]: payload,
    },
  }));

  await saveBlinkitProductToWorkspace(payload);
}

export async function getStoredBlinkitProduct(
  productId: string,
): Promise<BlinkitProductPayload | null> {
  const store = await blinkitStorage.get();
  return store.productsById[productId] ?? null;
}
