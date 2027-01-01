import { z } from 'zod';
import { HttpUrlSchema, IsoTimestampSchema, NonEmptyStringSchema } from './common';

export const PageMetadataSchema = z.object({
  title: NonEmptyStringSchema.max(300),
  url: HttpUrlSchema,
  description: z.string().max(1000).optional(),
  favIconUrl: z.string().url().optional(),
  language: z.string().max(20).optional(),
});

export const PageItemSchema = z.object({
  id: z.string().uuid(),
  title: NonEmptyStringSchema.max(300),
  url: HttpUrlSchema,
  notes: z.string().max(2000).default(''),
  product: z
    .object({
      marketplace: z.enum(['amazon', 'blinkit', 'zepto']),
      productId: NonEmptyStringSchema,
      fields: z.record(z.string(), z.string()),
    })
    .optional(),
  tags: z.array(NonEmptyStringSchema.max(32)).max(10).default([]),
  pinned: z.boolean().default(false),
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});

export const CreatePageItemInputSchema = z.object({
  title: NonEmptyStringSchema.max(300),
  url: HttpUrlSchema,
  notes: z.string().max(2000).optional(),
  tags: z.array(NonEmptyStringSchema.max(32)).max(10).optional(),
  pinned: z.boolean().optional(),
});

export const UpdatePageItemInputSchema = z.object({
  id: z.string().uuid(),
  title: NonEmptyStringSchema.max(300).optional(),
  notes: z.string().max(2000).optional(),
  tags: z.array(NonEmptyStringSchema.max(32)).max(10).optional(),
  pinned: z.boolean().optional(),
});

export const WorkspaceStateSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  items: z.array(PageItemSchema).default([]),
});

export type PageMetadata = z.infer<typeof PageMetadataSchema>;
export type PageItem = z.infer<typeof PageItemSchema>;
export type CreatePageItemInput = z.infer<typeof CreatePageItemInputSchema>;
export type UpdatePageItemInput = z.infer<typeof UpdatePageItemInputSchema>;
export type WorkspaceState = z.infer<typeof WorkspaceStateSchema>;

export const DEFAULT_WORKSPACE_STATE: WorkspaceState = WorkspaceStateSchema.parse({});
