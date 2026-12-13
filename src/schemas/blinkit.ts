import { z } from 'zod';
import { HttpUrlSchema, IsoTimestampSchema, NonEmptyStringSchema } from './common';

/**
 * Flat key-value map of extracted Blinkit product attributes
 * (e.g. `{ "Type": "Chips", "Protein": "20g", "Ingredients": "Oil, Sugar", "Unit": "50g" }`).
 */
export const BlinkitProductAttributesSchema = z.record(
  NonEmptyStringSchema,
  NonEmptyStringSchema,
);

export const BlinkitProductUrlInfoSchema = z.object({
  productSlug: NonEmptyStringSchema,
  productId: NonEmptyStringSchema,
  url: HttpUrlSchema,
});

export const BlinkitProductPayloadSchema = z.object({
  productId: NonEmptyStringSchema,
  productSlug: NonEmptyStringSchema,
  url: HttpUrlSchema,
  productName: NonEmptyStringSchema.optional(),
  productTitle: NonEmptyStringSchema.optional(),
  attributes: BlinkitProductAttributesSchema,
  extractedAt: IsoTimestampSchema,
});

export const BlinkitExtractionErrorCodeSchema = z.enum([
  'INVALID_URL',
  'SECTION_NOT_FOUND',
  'EXPANSION_TIMEOUT',
  'NO_DETAILS_FOUND',
  'VALIDATION_ERROR',
  'EXTRACTION_FAILED',
]);

export const BlinkitExtractionMetaSchema = z.object({
  expandedSection: z.boolean(),
  alreadyExpanded: z.boolean(),
  durationMs: z.number().nonnegative(),
  pairCount: z.number().int().nonnegative(),
});

export const BlinkitExtractionSuccessSchema = z.object({
  ok: z.literal(true),
  data: BlinkitProductPayloadSchema,
  warnings: z.array(z.string()).default([]),
  meta: BlinkitExtractionMetaSchema,
});

export const BlinkitExtractionFailureSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: BlinkitExtractionErrorCodeSchema,
    message: z.string(),
    details: z.unknown().optional(),
  }),
  warnings: z.array(z.string()).default([]),
});

export const BlinkitExtractionResultSchema = z.discriminatedUnion('ok', [
  BlinkitExtractionSuccessSchema,
  BlinkitExtractionFailureSchema,
]);

export const BlinkitProductStoreSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  productsById: z.record(z.string(), BlinkitProductPayloadSchema).default({}),
  lastExtractedProductId: z.string().optional(),
});

export type BlinkitProductAttributes = z.infer<typeof BlinkitProductAttributesSchema>;
export type BlinkitProductUrlInfo = z.infer<typeof BlinkitProductUrlInfoSchema>;
export type BlinkitProductPayload = z.infer<typeof BlinkitProductPayloadSchema>;
export type BlinkitExtractionErrorCode = z.infer<typeof BlinkitExtractionErrorCodeSchema>;
export type BlinkitExtractionMeta = z.infer<typeof BlinkitExtractionMetaSchema>;
export type BlinkitExtractionSuccess = z.infer<typeof BlinkitExtractionSuccessSchema>;
export type BlinkitExtractionFailure = z.infer<typeof BlinkitExtractionFailureSchema>;
export type BlinkitExtractionResult = z.infer<typeof BlinkitExtractionResultSchema>;
export type BlinkitProductStore = z.infer<typeof BlinkitProductStoreSchema>;

export const DEFAULT_BLINKIT_STORE: BlinkitProductStore = BlinkitProductStoreSchema.parse({});
