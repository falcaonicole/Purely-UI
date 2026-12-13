import { z } from 'zod';
import { HttpUrlSchema, IsoTimestampSchema, NonEmptyStringSchema } from './common';

const ASIN_RE = /^[A-Z0-9]{10}$/i;

/**
 * Flat key-value map of extracted Amazon product details
 * (e.g. `{ "Brand": "MAGGI", "Item Weight": "420 Grams", "Ingredients": "..." }`).
 */
export const AmazonProductAttributesSchema = z.record(
  NonEmptyStringSchema,
  NonEmptyStringSchema,
);

export const AmazonProductUrlInfoSchema = z.object({
  productSlug: NonEmptyStringSchema,
  productId: z.string().regex(ASIN_RE, 'Invalid Amazon ASIN'),
  url: HttpUrlSchema,
});

export const AmazonProductPayloadSchema = z.object({
  productId: z.string().regex(ASIN_RE, 'Invalid Amazon ASIN'),
  productSlug: NonEmptyStringSchema,
  url: HttpUrlSchema,
  productTitle: NonEmptyStringSchema,
  itemDetails: AmazonProductAttributesSchema.default({}),
  importantInformation: AmazonProductAttributesSchema.default({}),
  attributes: AmazonProductAttributesSchema,
  extractedAt: IsoTimestampSchema,
});

export const AmazonExtractionErrorCodeSchema = z.enum([
  'INVALID_URL',
  'TITLE_NOT_FOUND',
  'NO_DETAILS_FOUND',
  'VALIDATION_ERROR',
  'EXTRACTION_FAILED',
]);

export const AmazonExtractionMetaSchema = z.object({
  expandedSections: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative(),
  pairCount: z.number().int().nonnegative(),
  itemDetailsCount: z.number().int().nonnegative(),
  importantInfoCount: z.number().int().nonnegative(),
});

export const AmazonExtractionSuccessSchema = z.object({
  ok: z.literal(true),
  data: AmazonProductPayloadSchema,
  warnings: z.array(z.string()).default([]),
  meta: AmazonExtractionMetaSchema,
});

export const AmazonExtractionFailureSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: AmazonExtractionErrorCodeSchema,
    message: z.string(),
    details: z.unknown().optional(),
  }),
  warnings: z.array(z.string()).default([]),
});

export const AmazonExtractionResultSchema = z.discriminatedUnion('ok', [
  AmazonExtractionSuccessSchema,
  AmazonExtractionFailureSchema,
]);

export const AmazonProductStoreSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  productsById: z.record(z.string(), AmazonProductPayloadSchema).default({}),
  lastExtractedProductId: z.string().optional(),
});

export type AmazonProductAttributes = z.infer<typeof AmazonProductAttributesSchema>;
export type AmazonProductUrlInfo = z.infer<typeof AmazonProductUrlInfoSchema>;
export type AmazonProductPayload = z.infer<typeof AmazonProductPayloadSchema>;
export type AmazonExtractionErrorCode = z.infer<typeof AmazonExtractionErrorCodeSchema>;
export type AmazonExtractionMeta = z.infer<typeof AmazonExtractionMetaSchema>;
export type AmazonExtractionSuccess = z.infer<typeof AmazonExtractionSuccessSchema>;
export type AmazonExtractionFailure = z.infer<typeof AmazonExtractionFailureSchema>;
export type AmazonExtractionResult = z.infer<typeof AmazonExtractionResultSchema>;
export type AmazonProductStore = z.infer<typeof AmazonProductStoreSchema>;

export const DEFAULT_AMAZON_STORE: AmazonProductStore = AmazonProductStoreSchema.parse({});
