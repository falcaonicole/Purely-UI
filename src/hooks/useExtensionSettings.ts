import { useCallback, useEffect, useState } from 'react';
import { settingsStorage } from '@/lib/storage';
import { DEFAULT_SETTINGS, type ExtensionSettings, type PartialExtensionSettings } from '@/schemas/settings';
import { getSettings, resetSettings, updateSettings } from '@/services/settingsService';

export function useExtensionSettings() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    void getSettings().then((initial) => {
      if (active) {
        setSettings(initial);
        setLoading(false);
      }
    });

    const unwatch = settingsStorage.watch((next) => {
      if (active) {
        setSettings(next);
      }
    });

    return () => {
      active = false;
      unwatch();
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', settings.theme);
    }
  }, [settings.theme]);

  const patchSettings = useCallback(async (patch: PartialExtensionSettings) => {
    const updated = await updateSettings(patch);
    setSettings(updated);
    return updated;
  }, []);

  const restoreDefaults = useCallback(async () => {
    const defaults = await resetSettings();
    setSettings(defaults);
    return defaults;
  }, []);

  return {
    settings,
    loading,
    updateSettings: patchSettings,
    resetSettings: restoreDefaults,
  };
}
