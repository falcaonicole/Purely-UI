import { describe, expect, it } from 'vitest';
import { BlinkitProductPayloadSchema } from '@/schemas/blinkit';
import { ExtensionMessageSchema } from '@/schemas/messages';
import { DEFAULT_SETTINGS, ExtensionSettingsSchema } from '@/schemas/settings';
import { CreatePageItemInputSchema } from '@/schemas/workspace';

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
