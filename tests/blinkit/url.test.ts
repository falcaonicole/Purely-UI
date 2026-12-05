import { describe, expect, it } from 'vitest';
import { isBlinkitProductUrl, parseBlinkitProductUrl } from '@/lib/extractors/blinkit/url';

describe('Blinkit URL detection and parsing', () => {
  it('parses standard Blinkit product URLs', () => {
    const info = parseBlinkitProductUrl(
      'https://blinkit.com/prn/lays-classic-salted-chips/prid/123456',
    );
    expect(info).toEqual({
      productSlug: 'lays-classic-salted-chips',
      productId: '123456',
      url: 'https://blinkit.com/prn/lays-classic-salted-chips/prid/123456',
    });
    expect(isBlinkitProductUrl('https://blinkit.com/prn/lays-classic-salted-chips/prid/123456')).toBe(
      true,
    );
  });

  it('supports www subdomain, trailing slash, query params, and hash', () => {
    const info = parseBlinkitProductUrl(
      'https://www.blinkit.com/prn/amul-gold-milk/prid/98765/?utm_source=test#details',
    );
    expect(info).not.toBeNull();
    expect(info?.productSlug).toBe('amul-gold-milk');
    expect(info?.productId).toBe('98765');
  });

  it('rejects non-product Blinkit URLs and other domains', () => {
    expect(isBlinkitProductUrl('https://blinkit.com/cn/snacks/cid/123')).toBe(false);
    expect(isBlinkitProductUrl('https://blinkit.com/prn/chips')).toBe(false);
    expect(isBlinkitProductUrl('http://blinkit.com/prn/chips/prid/123')).toBe(false);
    expect(isBlinkitProductUrl('https://example.com/prn/chips/prid/123')).toBe(false);
    expect(isBlinkitProductUrl('not-a-url')).toBe(false);
  });
});
