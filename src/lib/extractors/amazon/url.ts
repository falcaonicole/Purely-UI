import { AmazonProductUrlInfoSchema, type AmazonProductUrlInfo } from '@/schemas/amazon';

const AMAZON_IN_HOSTNAMES = new Set(['amazon.in', 'www.amazon.in', 'm.amazon.in']);

// Matches:
// - /<product-name>/dp/<ASIN>/...
// - /dp/<ASIN>/...
// - /gp/product/<ASIN>/...
// - /gp/aw/d/<ASIN>/...
const AMAZON_PRODUCT_PATH_RE =
  /^(?:\/([^/]+))?\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:\/|$)/i;

/**
 * Parses an Amazon India product URL (`https://www.amazon.in/<product-name>/dp/<ASIN>/`
 * or `https://www.amazon.in/dp/<ASIN>`).
 */
export function parseAmazonProductUrl(rawUrl: string): AmazonProductUrlInfo | null {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return null;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsedUrl.protocol !== 'https:') {
    return null;
  }

  if (!AMAZON_IN_HOSTNAMES.has(parsedUrl.hostname.toLowerCase())) {
    return null;
  }

  const match = AMAZON_PRODUCT_PATH_RE.exec(parsedUrl.pathname);
  if (!match) {
    return null;
  }

  const [, rawSlug, rawAsin] = match;
  if (!rawAsin) {
    return null;
  }

  const productId = rawAsin.toUpperCase();
  let productSlug = productId.toLowerCase();

  if (rawSlug && !/^gp$/i.test(rawSlug)) {
    try {
      const decoded = decodeURIComponent(rawSlug).trim();
      if (decoded) productSlug = decoded;
    } catch {
      if (rawSlug.trim()) productSlug = rawSlug.trim();
    }
  }

  const validated = AmazonProductUrlInfoSchema.safeParse({
    productSlug,
    productId,
    url: parsedUrl.toString(),
  });

  return validated.success ? validated.data : null;
}

/**
 * Returns `true` when the given URL is an Amazon India product detail page.
 */
export function isAmazonProductUrl(rawUrl: string): boolean {
  return parseAmazonProductUrl(rawUrl) !== null;
}
