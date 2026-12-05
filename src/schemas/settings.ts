import { z } from 'zod';
import { LogLevelSchema, ThemeModeSchema } from './common';

export const PreferredSurfaceSchema = z.enum(['popup', 'sidepanel', 'dashboard']);

export const ExtensionSettingsSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  theme: ThemeModeSchema.default('system'),
  autoCaptureMetadata: z.boolean().default(true),
  showPageBadge: z.boolean().default(false),
  preferredSurface: PreferredSurfaceSchema.default('sidepanel'),
  logLevel: LogLevelSchema.default('info'),
});

export const PartialExtensionSettingsSchema = ExtensionSettingsSchema.omit({
  schemaVersion: true,
}).partial();

export type ExtensionSettings = z.infer<typeof ExtensionSettingsSchema>;
export type PartialExtensionSettings = z.infer<typeof PartialExtensionSettingsSchema>;
export type PreferredSurface = z.infer<typeof PreferredSurfaceSchema>;

export const DEFAULT_SETTINGS: ExtensionSettings = ExtensionSettingsSchema.parse({});
