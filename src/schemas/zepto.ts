import { z } from 'zod';
import { HttpUrlSchema, IsoTimestampSchema, NonEmptyStringSchema } from './common';

/**
 * Flat key-value map of extracted Zepto product Highlights attributes
 * (e.g. `{ "Brand": "Bingo", "Product Type": "Crisps", "Weight": "60 g" }`).
 */
export const ZeptoProductAttributesSchema = z.record(
  NonEmptyStringSchema,
  NonEmptyStringSchema,
);

export const ZeptoProductUrlInfoSchema = z.object({
  productSlug: NonEmptyStringSchema,
  productId: z.string().uuid(),
  url: HttpUrlSchema,
});

export const ZeptoProductPayloadSchema = z.object({
  productId: z.string().uuid(),
  productSlug: NonEmptyStringSchema,
  url: HttpUrlSchema,
  productTitle: NonEmptyStringSchema,
  highlights: ZeptoProductAttributesSchema.default({}),
  information: ZeptoProductAttributesSchema.default({}),
  attributes: ZeptoProductAttributesSchema,
  extractedAt: IsoTimestampSchema,
});

export const ZeptoExtractionErrorCodeSchema = z.enum([
  'INVALID_URL',
  'TITLE_NOT_FOUND',
  'SECTION_NOT_FOUND',
  'EXPANSION_TIMEOUT',
  'NO_DETAILS_FOUND',
  'VALIDATION_ERROR',
  'EXTRACTION_FAILED',
]);

export const ZeptoExtractionMetaSchema = z.object({
  expandedSection: z.boolean(),
  alreadyExpanded: z.boolean(),
  durationMs: z.number().nonnegative(),
  pairCount: z.number().int().nonnegative(),
  highlightsCount: z.number().int().nonnegative().optional(),
  informationCount: z.number().int().nonnegative().optional(),
});

export const ZeptoExtractionSuccessSchema = z.object({
  ok: z.literal(true),
  data: ZeptoProductPayloadSchema,
  warnings: z.array(z.string()).default([]),
  meta: ZeptoExtractionMetaSchema,
});

export const ZeptoExtractionFailureSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: ZeptoExtractionErrorCodeSchema,
    message: z.string(),
    details: z.unknown().optional(),
  }),
  warnings: z.array(z.string()).default([]),
});

export const ZeptoExtractionResultSchema = z.discriminatedUnion('ok', [
  ZeptoExtractionSuccessSchema,
  ZeptoExtractionFailureSchema,
]);

export const ZeptoProductStoreSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  productsById: z.record(z.string(), ZeptoProductPayloadSchema).default({}),
  lastExtractedProductId: z.string().optional(),
});

export type ZeptoProductAttributes = z.infer<typeof ZeptoProductAttributesSchema>;
export type ZeptoProductUrlInfo = z.infer<typeof ZeptoProductUrlInfoSchema>;
export type ZeptoProductPayload = z.infer<typeof ZeptoProductPayloadSchema>;
export type ZeptoExtractionErrorCode = z.infer<typeof ZeptoExtractionErrorCodeSchema>;
export type ZeptoExtractionMeta = z.infer<typeof ZeptoExtractionMetaSchema>;
export type ZeptoExtractionSuccess = z.infer<typeof ZeptoExtractionSuccessSchema>;
export type ZeptoExtractionFailure = z.infer<typeof ZeptoExtractionFailureSchema>;
export type ZeptoExtractionResult = z.infer<typeof ZeptoExtractionResultSchema>;
export type ZeptoProductStore = z.infer<typeof ZeptoProductStoreSchema>;

export const DEFAULT_ZEPTO_STORE: ZeptoProductStore = ZeptoProductStoreSchema.parse({});
