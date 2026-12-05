import { setLogLevel } from '@/lib/logger';
import { settingsStorage } from '@/lib/storage';
import {
  ExtensionSettingsSchema,
  PartialExtensionSettingsSchema,
  type ExtensionSettings,
  type PartialExtensionSettings,
} from '@/schemas/settings';

export async function getSettings(): Promise<ExtensionSettings> {
  const settings = await settingsStorage.get();
  setLogLevel(settings.logLevel);
  return settings;
}

export async function updateSettings(
  patch: PartialExtensionSettings,
): Promise<ExtensionSettings> {
  const validatedPatch = PartialExtensionSettingsSchema.parse(patch);
  const updated = await settingsStorage.update((current) =>
    ExtensionSettingsSchema.parse({
      ...current,
      ...validatedPatch,
    }),
  );
  setLogLevel(updated.logLevel);
  return updated;
}

export async function resetSettings(): Promise<ExtensionSettings> {
  await settingsStorage.reset();
  return getSettings();
}
