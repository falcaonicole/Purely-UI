import { useEffect, useState } from 'react';
import { settingsStorage } from '@/lib/storage';
import { setLogLevel } from '@/lib/logger';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type PartialExtensionSettings,
} from '@/schemas/settings';
import { getSettings, resetSettings, updateSettings } from '@/services/settingsService';

export function useExtensionSettings() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    const unwatch = settingsStorage.watch((next) => {
      current = false;
      setSettings(next);
      setLoading(false);
    });
    void getSettings()
      .then((initial) => {
        if (current) setSettings(initial);
      })
      .catch(() => {
        if (current) setError('Could not read settings.');
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
      unwatch();
    };
  }, []);

  useEffect(() => {
    setLogLevel(settings.logLevel);
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
  }, [settings]);

  async function save(patch?: PartialExtensionSettings) {
    try {
      setError(null);
      setSettings(await (patch ? updateSettings(patch) : resetSettings()));
    } catch {
      setError('Could not save settings.');
    }
  }

  return {
    settings,
    loading,
    error,
    updateSettings: (patch: PartialExtensionSettings) => save(patch),
    resetSettings: () => save(),
  };
}
