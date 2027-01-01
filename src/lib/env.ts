import { z } from 'zod';
import { LogLevelSchema } from '@/schemas/common';
import { resolveApiBaseUrl } from './apiBaseUrl';

const apiBaseUrl = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

const EnvSchema = z.object({
  VITE_APP_NAME: z.string().trim().min(1).default('Purely UI'),
  VITE_API_BASE_URL: z.string().url(),
  VITE_LOG_LEVEL: LogLevelSchema.default('info'),
});

const rawEnv = {
  VITE_APP_NAME: import.meta.env.VITE_APP_NAME,
  VITE_API_BASE_URL: apiBaseUrl,
  VITE_LOG_LEVEL: import.meta.env.VITE_LOG_LEVEL,
};

const parsed = EnvSchema.safeParse(rawEnv);

export const env = parsed.success
  ? parsed.data
  : EnvSchema.parse({
      VITE_APP_NAME: 'Purely UI',
      VITE_API_BASE_URL: apiBaseUrl,
      VITE_LOG_LEVEL: 'info',
    });

export const IS_DEV = import.meta.env.DEV;
