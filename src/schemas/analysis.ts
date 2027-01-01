import { z } from 'zod';
import { HttpUrlSchema, NonEmptyStringSchema } from './common';

export const analysisJobSchema = z.object({
  requestId: NonEmptyStringSchema,
  jobId: NonEmptyStringSchema,
});

const text = z.string().trim().nullish();
const optionalText = text.catch(undefined);
const studySchema = z.union([HttpUrlSchema, z.object({ url: HttpUrlSchema, title: text })]);

const ingredientSchema = z.object({
  ingStandardName: text,
  standardName: text,
  ingHealthCategory: text,
  ingUsage: text,
  ingRisks: text,
  source: optionalText,
  diseaseLinkedToIng: text,
  studyLinks: z.array(studySchema.catch('')).nullish(),
  lastAnalysisDate: text,
});

// A missing or unfamiliar optional study must never invalidate an ingredient report.
const measurement = z.number().finite().nonnegative().nullish().catch(undefined);
const labResult = z.object({
  name: NonEmptyStringSchema,
  status: z.enum(['detected', 'not_detected', 'not_tested', 'unavailable']).catch('unavailable'),
  concentration: measurement,
  unit: optionalText,
  basis: optionalText,
  assessment: optionalText,
  details: optionalText,
  benchmark: z
    .object({
      value: measurement,
      unit: optionalText,
      basis: optionalText,
      source: optionalText,
    })
    .nullish()
    .catch(undefined),
});
const study = z.object({
  source: optionalText,
  laboratory: optionalText,
  testDate: optionalText,
  results: z
    .array(labResult.nullable().catch(null))
    .transform((rows) => rows.filter((row) => row !== null)),
});
const label = z
  .union([z.string(), z.array(z.string())])
  .nullish()
  .catch(undefined);
const productMetadata = z.object({
  prdName: optionalText,
  prdImage: HttpUrlSchema.nullish().catch(undefined),
  prdType: optionalText,
  brand: optionalText,
  prdBrand: optionalText,
  country: optionalText,
  size: optionalText,
  allergens: label,
  allergenInformation: label,
});

export const reportSchema = z.object({
  status: z.enum(['complete', 'partial']),
  ...productMetadata.shape,
  contaminantStudy: study.nullish().catch(null),
  novaGroup: z
    .union([
      z.number(),
      z
        .string()
        .regex(/^[1-4]$/)
        .transform(Number),
    ])
    .pipe(z.number().int().min(1).max(4))
    .nullish()
    .catch(undefined),
  prdFlags: z.array(z.string()).nullish(),
  prdFeatures: text,
  ingredients: z.array(ingredientSchema).nullish(),
  disclaimer: text,
});

export const analysisResultSchema = z.union([
  reportSchema,
  productMetadata.extend({ status: z.literal('failed') }),
]);

export const tabAnalysisSchema = z.object({
  tabId: z.number().int(),
  marketplace: z.enum(['amazon', 'blinkit', 'zepto']),
  productId: NonEmptyStringSchema,
  runId: NonEmptyStringSchema,
  state: z.union([
    z.object({ status: z.literal('submitting') }),
    analysisJobSchema.extend({ status: z.literal('pending') }),
    analysisResultSchema,
  ]),
});

export type AnalysisJob = z.infer<typeof analysisJobSchema>;
export type Ingredient = z.infer<typeof ingredientSchema>;
export type ProductMetadata = z.infer<typeof productMetadata>;
export type ProductReport = z.infer<typeof reportSchema>;
export type TabAnalysis = z.infer<typeof tabAnalysisSchema>;
export type ProductTab = Pick<TabAnalysis, 'tabId' | 'marketplace' | 'productId'>;
