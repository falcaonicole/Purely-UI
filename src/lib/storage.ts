import { storage } from '#imports';
import { type z } from 'zod';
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

/**
 * Creates a Zod-validated WXT storage wrapper so corrupted or stale
 * persisted data safely recovers to the schema's fallback value.
 */
function createValidatedStorageItem<TSchema extends z.ZodTypeAny>(
  key: `local:${string}` | `session:${string}` | `sync:${string}` | `managed:${string}`,
  schema: TSchema,
  fallback: z.infer<TSchema>,
) {
  const item = storage.defineItem<z.infer<TSchema>>(key, {
    fallback,
  });

  return {
    key,
    async get(): Promise<z.infer<TSchema>> {
      const raw = await item.getValue();
      const parsed = schema.safeParse(raw);
      if (parsed.success) {
        return parsed.data;
      }
      logger.warn(`Invalid stored payload for "${key}", resetting to fallback`, parsed.error);
      await item.setValue(fallback);
      return fallback;
    },

    async set(nextValue: z.infer<TSchema>): Promise<z.infer<TSchema>> {
      const validated = schema.parse(nextValue);
      await item.setValue(validated);
      return validated;
    },

    async update(
      updater: (current: z.infer<TSchema>) => z.infer<TSchema>,
    ): Promise<z.infer<TSchema>> {
      const current = await this.get();
      const nextValue = updater(current);
      return this.set(nextValue);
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
      await item.setValue(fallback);
    },
  };
}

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
