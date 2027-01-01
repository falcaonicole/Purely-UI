import { BlinkitProductUrlInfoSchema, type BlinkitProductUrlInfo } from '@/schemas/blinkit';

const BLINKIT_HOSTNAMES = new Set(['blinkit.com', 'www.blinkit.com']);
const BLINKIT_PRODUCT_PATH_RE = /^\/prn\/([^/]+)\/prid\/([^/]+)\/?$/i;

/**
 * Parses a URL matching `https://blinkit.com/prn/{product-name}/prid/{product-id}`.
 * Supports `www.blinkit.com`, trailing slashes, query parameters, and hash fragments.
 * Returns `null` for any non-matching or malformed URL.
 */
export function parseBlinkitProductUrl(rawUrl: string): BlinkitProductUrlInfo | null {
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

  if (!BLINKIT_HOSTNAMES.has(parsedUrl.hostname.toLowerCase())) {
    return null;
  }

  const match = BLINKIT_PRODUCT_PATH_RE.exec(parsedUrl.pathname);
  if (!match) {
    return null;
  }

  const [, rawSlug, rawId] = match;
  if (!rawSlug || !rawId) {
    return null;
  }

  let productSlug: string;
  let productId: string;
  try {
    productSlug = decodeURIComponent(rawSlug).trim();
    productId = decodeURIComponent(rawId).trim();
  } catch {
    return null;
  }

  if (productId === '__proto__' || /[/\\?#]/.test(productId)) return null;
  const validated = BlinkitProductUrlInfoSchema.safeParse({
    productSlug,
    productId,
    url: parsedUrl.toString(),
  });

  return validated.success ? validated.data : null;
}

/**
 * Returns `true` when the given URL is a Blinkit product detail page.
 */
export function isBlinkitProductUrl(rawUrl: string): boolean {
  return parseBlinkitProductUrl(rawUrl) !== null;
}
