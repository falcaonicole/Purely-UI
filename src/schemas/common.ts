import { z } from 'zod';

export const NonEmptyStringSchema = z.string().trim().min(1, 'Value cannot be empty');

export const HttpUrlSchema = z
  .string()
  .url('Must be a valid URL')
  .refine(
    (val) => val.startsWith('http://') || val.startsWith('https://'),
    'Only HTTP and HTTPS URLs are supported',
  );

export const IsoTimestampSchema = z.string().datetime({ offset: true }).or(z.string().datetime());

export const ThemeModeSchema = z.enum(['system', 'light', 'dark']);

export const LogLevelSchema = z.enum(['debug', 'info', 'warn', 'error', 'silent']);

export const BrowserTargetSchema = z.enum(['chrome', 'safari', 'unknown']);
