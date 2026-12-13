import { describe, expect, it } from 'vitest';
import { isAmazonProductUrl, parseAmazonProductUrl } from '@/lib/extractors/amazon/url';

describe('Amazon India URL detection and parsing', () => {
  it('parses /dp/<ASIN> URLs (supplied test URL)', () => {
    const url = 'https://www.amazon.in/dp/B00U7GDO14';
    const info = parseAmazonProductUrl(url);
    expect(info).toEqual({
      productSlug: 'b00u7gdo14',
      productId: 'B00U7GDO14',
      url,
    });
    expect(isAmazonProductUrl(url)).toBe(true);
  });

  it('parses /<product-name>/dp/<ASIN>/ with ref, query, and hash', () => {
    const info = parseAmazonProductUrl(
      'https://www.amazon.in/MAGGI-2-Minute-Instant-Noodles-420g/dp/b00u7gdo14/ref=sr_1_1?th=1#important-information',
    );
    expect(info).not.toBeNull();
    expect(info?.productSlug).toBe('MAGGI-2-Minute-Instant-Noodles-420g');
    expect(info?.productId).toBe('B00U7GDO14');
  });

  it('supports apex amazon.in and /gp/product/<ASIN>', () => {
    const info = parseAmazonProductUrl('https://amazon.in/gp/product/B00U7GDO14');
    expect(info?.productId).toBe('B00U7GDO14');
    expect(info?.productSlug).toBe('b00u7gdo14');
  });

  it('rejects non-product Amazon URLs, other regions, HTTP, and invalid ASINs', () => {
    expect(isAmazonProductUrl('https://www.amazon.in/s?k=maggi')).toBe(false);
    expect(isAmazonProductUrl('https://www.amazon.in/dp/SHORT')).toBe(false);
    expect(isAmazonProductUrl('http://www.amazon.in/dp/B00U7GDO14')).toBe(false);
    expect(isAmazonProductUrl('https://www.amazon.com/dp/B00U7GDO14')).toBe(false);
    expect(isAmazonProductUrl('https://blinkit.com/dp/B00U7GDO14')).toBe(false);
    expect(isAmazonProductUrl('not-a-url')).toBe(false);
  });
});
