export interface ProductPayloadShape {
  productId: string;
  productSlug: string;
  url: string;
  productName?: string;
  productTitle?: string;
  highlights?: Record<string, string>;
  information?: Record<string, string>;
  itemDetails?: Record<string, string>;
  importantInformation?: Record<string, string>;
  attributes: Record<string, string>;
  extractedAt: string;
}

export interface FastApiProductPayload {
  product_id: string;
  product_slug: string;
  url: string;
  product_title?: string;
  highlights?: Record<string, string>;
  information?: Record<string, string>;
  item_details?: Record<string, string>;
  important_information?: Record<string, string>;
  attributes: Record<string, string>;
  extracted_at: string;
}

/**
 * Formats a product extraction payload into snake_case JSON for FastAPI ingestion.
 */
export function formatProductFastApiPayload(payload: ProductPayloadShape): FastApiProductPayload {
  const resolvedTitle = payload.productName ?? payload.productTitle;
  return {
    product_id: payload.productId,
    product_slug: payload.productSlug,
    url: payload.url,
    ...(resolvedTitle ? { product_title: resolvedTitle } : {}),
    ...(payload.highlights ? { highlights: payload.highlights } : {}),
    ...(payload.information ? { information: payload.information } : {}),
    ...(payload.itemDetails ? { item_details: payload.itemDetails } : {}),
    ...(payload.importantInformation
      ? { important_information: payload.importantInformation }
      : {}),
    attributes: payload.attributes,
    extracted_at: payload.extractedAt,
  };
}

/**
 * Formats extracted product details as a single flat JSON object with
 * `productName` and all extracted key-value fields at the top level.
 */
export function toFlatProductJson(payload: {
  productName?: string;
  productTitle?: string;
  attributes: Record<string, string>;
}): Record<string, string> {
  const resolvedName = payload.productName ?? payload.productTitle;
  return {
    ...(resolvedName ? { productName: resolvedName } : {}),
    ...payload.attributes,
  };
}
