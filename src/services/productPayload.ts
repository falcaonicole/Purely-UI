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
  // The API treats labels case-insensitively. A page field must not shadow the title.
  const fields: Record<string, string> = resolvedName ? { productName: resolvedName } : {};
  for (const [key, value] of Object.entries(payload.attributes)) {
    if (resolvedName && key.normalize('NFKC').trim().toLowerCase() === 'productname') continue;
    if (key !== '__proto__') fields[key] = value;
  }
  return fields;
}
