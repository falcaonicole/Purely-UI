import { sendRuntimeMessage } from '@/lib/messaging';
import { zeptoStorage } from '@/lib/storage';
import type { MessageResponse } from '@/schemas/messages';
import type { PageItem } from '@/schemas/workspace';
import type { ZeptoExtractionSuccess, ZeptoProductPayload } from '@/schemas/zepto';
import {
  formatProductFastApiPayload,
  toFlatProductJson,
  type FastApiProductPayload,
} from './productPayload';
import { savePageItem } from './workspaceService';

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
 * Formats a Zepto product payload as clean JSON-serializable data
 * suitable for FastAPI ingestion or workspace persistence.
 */
export function toZeptoFastApiPayload(payload: ZeptoProductPayload): FastApiProductPayload {
  return formatProductFastApiPayload(payload);
}

/**
 * Formats a Zepto product payload as a single flat JSON object (`productName` + all fields).
 */
export function toZeptoFlatJson(payload: ZeptoProductPayload): Record<string, string> {
  return toFlatProductJson(payload);
}

/**
 * Persists an extracted Zepto product record into local extension workspace storage.
 */
export async function saveZeptoProductToWorkspace(
  payload: ZeptoProductPayload,
): Promise<PageItem> {
  return savePageItem({
    title: payload.productTitle,
    url: payload.url,
    notes: JSON.stringify(toFlatProductJson(payload), null, 2),
    tags: ['zepto'],
  });
}

/**
 * Persists an auto-extracted (or manually extracted) Zepto product into both
 * `zeptoStorage` (indexed by `productId`) and the general workspace library.
 */
export async function recordExtractedZeptoProduct(
  extraction: ZeptoExtractionSuccess,
): Promise<void> {
  const payload = extraction.data;

  await zeptoStorage.update((current) => ({
    ...current,
    lastExtractedProductId: payload.productId,
    productsById: {
      ...current.productsById,
      [payload.productId]: payload,
    },
  }));

  await saveZeptoProductToWorkspace(payload);
}

export async function getStoredZeptoProduct(
  productId: string,
): Promise<ZeptoProductPayload | null> {
  const store = await zeptoStorage.get();
  return store.productsById[productId] ?? null;
}
