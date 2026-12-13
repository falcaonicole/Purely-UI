import { ZeptoProductUrlInfoSchema, type ZeptoProductUrlInfo } from '@/schemas/zepto';

const ZEPTO_HOSTNAMES = new Set(['zepto.com', 'www.zepto.com']);
const ZEPTO_PRODUCT_PATH_RE =
  /^\/pn\/([^/]+)\/pvid\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;

/**
 * Parses a URL matching `https://www.zepto.com/pn/{product-slug}/pvid/{product-uuid}`.
 * Supports `zepto.com` and `www.zepto.com`, trailing slashes, query parameters, and hash fragments.
 * Returns `null` for any non-matching or malformed URL.
 */
export function parseZeptoProductUrl(rawUrl: string): ZeptoProductUrlInfo | null {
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

  if (!ZEPTO_HOSTNAMES.has(parsedUrl.hostname.toLowerCase())) {
    return null;
  }

  const match = ZEPTO_PRODUCT_PATH_RE.exec(parsedUrl.pathname);
  if (!match) {
    return null;
  }

  const [, rawSlug, rawUuid] = match;
  if (!rawSlug || !rawUuid) {
    return null;
  }

  let productSlug: string;
  try {
    productSlug = decodeURIComponent(rawSlug).trim();
  } catch {
    productSlug = rawSlug.trim();
  }

  const validated = ZeptoProductUrlInfoSchema.safeParse({
    productSlug,
    productId: rawUuid.toLowerCase(),
    url: parsedUrl.toString(),
  });

  return validated.success ? validated.data : null;
}

/**
 * Returns `true` when the given URL is a Zepto product detail page.
 */
export function isZeptoProductUrl(rawUrl: string): boolean {
  return parseZeptoProductUrl(rawUrl) !== null;
}
