import { describe, expect, it } from 'vitest';
import { AmazonProductPayloadSchema } from '@/schemas/amazon';
import { BlinkitProductPayloadSchema } from '@/schemas/blinkit';
import { ExtensionMessageSchema } from '@/schemas/messages';
import { DEFAULT_SETTINGS, ExtensionSettingsSchema } from '@/schemas/settings';
import { CreatePageItemInputSchema } from '@/schemas/workspace';
import { ZeptoProductPayloadSchema } from '@/schemas/zepto';

describe('ExtensionSettingsSchema', () => {
  it('produces valid default settings', () => {
    const parsed = ExtensionSettingsSchema.parse({});
    expect(parsed).toEqual(DEFAULT_SETTINGS);
    expect(parsed.theme).toBe('system');
    expect(parsed.schemaVersion).toBe(1);
  });

  it('rejects invalid theme values', () => {
    const result = ExtensionSettingsSchema.safeParse({ theme: 'neon' });
    expect(result.success).toBe(false);
  });
});

describe('CreatePageItemInputSchema', () => {
  it('accepts valid HTTP/HTTPS URLs', () => {
    const result = CreatePageItemInputSchema.safeParse({
      title: 'WXT Docs',
      url: 'https://wxt.dev/',
      tags: ['docs'],
    });
    expect(result.success).toBe(true);
  });

  it('rejects non-HTTP protocols such as javascript:', () => {
    const result = CreatePageItemInputSchema.safeParse({
      title: 'Unsafe',
      url: 'javascript:alert(1)',
    });
    expect(result.success).toBe(false);
  });
});

describe('ExtensionMessageSchema', () => {
  it('parses discriminated message payloads', () => {
    const result = ExtensionMessageSchema.safeParse({
      type: 'UPDATE_SETTINGS',
      payload: { theme: 'dark' },
    });
    expect(result.success).toBe(true);
  });

  it('rejects unknown message types', () => {
    const result = ExtensionMessageSchema.safeParse({
      type: 'UNKNOWN_EVENT',
    });
    expect(result.success).toBe(false);
  });

  it('parses EXTRACT_BLINKIT_PRODUCT messages', () => {
    const result = ExtensionMessageSchema.safeParse({
      type: 'EXTRACT_BLINKIT_PRODUCT',
      payload: { timeoutMs: 4000 },
    });
    expect(result.success).toBe(true);
  });

  it('parses EXTRACT_ZEPTO_PRODUCT messages', () => {
    const result = ExtensionMessageSchema.safeParse({
      type: 'EXTRACT_ZEPTO_PRODUCT',
      payload: { timeoutMs: 5000 },
    });
    expect(result.success).toBe(true);
  });

  it('parses EXTRACT_AMAZON_PRODUCT messages', () => {
    const result = ExtensionMessageSchema.safeParse({
      type: 'EXTRACT_AMAZON_PRODUCT',
      payload: { timeoutMs: 5000 },
    });
    expect(result.success).toBe(true);
  });
});

describe('BlinkitProductPayloadSchema', () => {
  it('validates serialized Blinkit product payloads', () => {
    const result = BlinkitProductPayloadSchema.safeParse({
      productId: '123456',
      productSlug: 'lays-chips',
      url: 'https://blinkit.com/prn/lays-chips/prid/123456',
      attributes: {
        Type: 'Chips',
        Protein: '20g',
        Ingredients: 'Oil, Sugar',
        Unit: '50g',
      },
      extractedAt: new Date().toISOString(),
    });
    expect(result.success).toBe(true);
  });
});

describe('ZeptoProductPayloadSchema', () => {
  it('validates serialized Zepto product payloads', () => {
    const result = ZeptoProductPayloadSchema.safeParse({
      productId: '28239b4b-a028-4ccb-b8dd-62de1006b208',
      productSlug: 'bingo-mad-angles-achaari-masti-crisps-crunchy-tasty',
      url: 'https://www.zepto.com/pn/bingo-mad-angles-achaari-masti-crisps-crunchy-tasty/pvid/28239b4b-a028-4ccb-b8dd-62de1006b208',
      productTitle: 'Bingo! Mad Angles Achaari Masti Crisps',
      attributes: {
        Brand: 'Bingo!',
        'Product Type': 'Crisps',
        Weight: '60 g',
      },
      extractedAt: new Date().toISOString(),
    });
    expect(result.success).toBe(true);
  });
});

describe('AmazonProductPayloadSchema', () => {
  it('validates serialized Amazon product payloads', () => {
    const result = AmazonProductPayloadSchema.safeParse({
      productId: 'B00U7GDO14',
      productSlug: 'b00u7gdo14',
      url: 'https://www.amazon.in/dp/B00U7GDO14',
      productTitle: 'MAGGI 2-Minute Instant Noodles 420g',
      attributes: {
        Brand: 'MAGGI',
        Ingredients: 'Refined wheat flour',
      },
      extractedAt: new Date().toISOString(),
    });
    expect(result.success).toBe(true);
  });
});
