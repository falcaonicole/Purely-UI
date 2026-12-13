import { describe, expect, it } from 'vitest';
import { isZeptoProductUrl, parseZeptoProductUrl } from '@/lib/extractors/zepto/url';

describe('Zepto URL detection and parsing', () => {
  it('parses standard Zepto product URLs', () => {
    const url =
      'https://www.zepto.com/pn/bingo-mad-angles-achaari-masti-crisps-crunchy-tasty/pvid/28239b4b-a028-4ccb-b8dd-62de1006b208';
    const info = parseZeptoProductUrl(url);
    expect(info).toEqual({
      productSlug: 'bingo-mad-angles-achaari-masti-crisps-crunchy-tasty',
      productId: '28239b4b-a028-4ccb-b8dd-62de1006b208',
      url,
    });
    expect(isZeptoProductUrl(url)).toBe(true);
  });

  it('supports apex zepto.com domain, uppercase UUID, trailing slash, query, and hash', () => {
    const info = parseZeptoProductUrl(
      'https://zepto.com/pn/amul-taaza-toned-milk/pvid/28239B4B-A028-4CCB-B8DD-62DE1006B208/?ref=home#highlights',
    );
    expect(info).not.toBeNull();
    expect(info?.productSlug).toBe('amul-taaza-toned-milk');
    expect(info?.productId).toBe('28239b4b-a028-4ccb-b8dd-62de1006b208');
  });

  it('rejects non-product Zepto URLs, invalid UUIDs, HTTP, and other domains', () => {
    expect(isZeptoProductUrl('https://www.zepto.com/cn/snacks/cid/123')).toBe(false);
    expect(isZeptoProductUrl('https://www.zepto.com/pn/bingo/pvid/not-a-uuid')).toBe(false);
    expect(
      isZeptoProductUrl(
        'http://www.zepto.com/pn/bingo/pvid/28239b4b-a028-4ccb-b8dd-62de1006b208',
      ),
    ).toBe(false);
    expect(
      isZeptoProductUrl(
        'https://blinkit.com/pn/bingo/pvid/28239b4b-a028-4ccb-b8dd-62de1006b208',
      ),
    ).toBe(false);
    expect(isZeptoProductUrl('https://www.zepto.com')).toBe(false);
    expect(isZeptoProductUrl('not-a-url')).toBe(false);
  });
});
