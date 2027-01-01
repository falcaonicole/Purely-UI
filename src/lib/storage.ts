import { storage } from '#imports';
import { type z } from 'zod';
import { tabAnalysisSchema } from '@/schemas/analysis';
import { env } from './env';
import { createLogger } from './logger';
import {
  AmazonProductStoreSchema,
  DEFAULT_AMAZON_STORE,
  type AmazonProductStore,
} from '@/schemas/amazon';
import {
  BlinkitProductStoreSchema,
  DEFAULT_BLINKIT_STORE,
  type BlinkitProductStore,
} from '@/schemas/blinkit';
import {
  DEFAULT_SETTINGS,
  ExtensionSettingsSchema,
  type ExtensionSettings,
} from '@/schemas/settings';
import {
  DEFAULT_WORKSPACE_STATE,
  WorkspaceStateSchema,
  type WorkspaceState,
} from '@/schemas/workspace';
import {
  DEFAULT_ZEPTO_STORE,
  ZeptoProductStoreSchema,
  type ZeptoProductStore,
} from '@/schemas/zepto';

const logger = createLogger('storage');

// Background, popup and dashboard share an extension origin. A per-context promise
// queue alone cannot serialize read/modify/write operations across these contexts.
let pending: Promise<void> = Promise.resolve();
export async function withStorageLock<T>(operation: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.locks) {
    return await navigator.locks.request('purely-storage', operation);
  }
  // Older runtimes without Web Locks can still serialize writes within a context.
  const next = pending.then(operation);
  pending = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export function createValidatedStorageItem<TSchema extends z.ZodTypeAny>(
  key: `local:${string}` | `session:${string}` | `sync:${string}` | `managed:${string}`,
  schema: TSchema,
  fallback: z.infer<TSchema>,
) {
  const item = storage.defineItem<z.infer<TSchema>>(key, {
    fallback,
  });

  return {
    key,
    batchEntry(value: unknown) {
      return { key, value: schema.parse(value) };
    },
    defaultEntry: { key, value: fallback },
    async get(): Promise<z.infer<TSchema>> {
      const raw = await item.getValue();
      const parsed = schema.safeParse(raw);
      if (parsed.success) {
        return parsed.data;
      }
      // Leave damaged or newer-version data intact for recovery.
      throw new Error(`Cannot read ${key}. Stored data was left unchanged.`);
    },

    async set(nextValue: z.infer<TSchema>): Promise<z.infer<TSchema>> {
      const validated = schema.parse(nextValue);
      await item.setValue(validated);
      return validated;
    },

    async update(
      updater: (current: z.infer<TSchema>) => z.infer<TSchema>,
    ): Promise<z.infer<TSchema>> {
      return withStorageLock(async () => this.set(updater(await this.get())));
    },

    watch(callback: (value: z.infer<TSchema>) => void): () => void {
      return item.watch((raw) => {
        const parsed = schema.safeParse(raw);
        if (parsed.success) {
          callback(parsed.data);
        } else {
          logger.warn(`Ignored invalid watched value for "${key}"`, parsed.error);
        }
      });
    },

    async reset(): Promise<void> {
      await withStorageLock(() => item.setValue(fallback));
    },
  };
}

export const analysisStorage = createValidatedStorageItem(
  `local:tab_analyses_v1:${env.VITE_API_BASE_URL}`,
  tabAnalysisSchema.array(),
  [],
);

export const settingsStorage = createValidatedStorageItem(
  'sync:extension_settings_v1',
  ExtensionSettingsSchema,
  DEFAULT_SETTINGS,
);

export const workspaceStorage = createValidatedStorageItem(
  'local:workspace_state_v1',
  WorkspaceStateSchema,
  DEFAULT_WORKSPACE_STATE,
);

export const blinkitStorage = createValidatedStorageItem(
  'local:blinkit_products_v1',
  BlinkitProductStoreSchema,
  DEFAULT_BLINKIT_STORE,
);

export const zeptoStorage = createValidatedStorageItem(
  'local:zepto_products_v1',
  ZeptoProductStoreSchema,
  DEFAULT_ZEPTO_STORE,
);

export const amazonStorage = createValidatedStorageItem(
  'local:amazon_products_v1',
  AmazonProductStoreSchema,
  DEFAULT_AMAZON_STORE,
);

export type SettingsStorage = typeof settingsStorage;
export type WorkspaceStorage = typeof workspaceStorage;
export type BlinkitStorage = typeof blinkitStorage;
export type ZeptoStorage = typeof zeptoStorage;
export type AmazonStorage = typeof amazonStorage;
export type {
  AmazonProductStore,
  BlinkitProductStore,
  ExtensionSettings,
  WorkspaceState,
  ZeptoProductStore,
};
