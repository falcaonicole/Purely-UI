import { browser } from '#imports';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getActiveTab, isScriptableUrl, type ActiveTabSummary } from '@/lib/browser/tabs';
import { sendRuntimeMessage } from '@/lib/messaging';
import { PageMetadataSchema, type PageMetadata } from '@/schemas/workspace';

export function useActiveTab(captureMetadata: boolean) {
  const [tab, setTab] = useState<ActiveTabSummary | null>(null);
  const [metadata, setMetadata] = useState<PageMetadata | null>(null);
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);
  // Safari opens the panel as its own tab. Keep the originating page as context.
  const source = Number(new URLSearchParams(location.search).get('sourceTabId')) || undefined;

  const refresh = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setMetadata(null);
    try {
      const current = await getActiveTab(source);
      if (generation.current !== request) return;
      setTab(current);
      if (captureMetadata && current && isScriptableUrl(current.url)) {
        const response = await sendRuntimeMessage({
          type: 'GET_ACTIVE_PAGE_METADATA',
          payload: { tabId: current.id },
        });
        if (generation.current !== request || !response.ok) return;
        const parsed = PageMetadataSchema.safeParse(response.data);
        if (parsed.success && parsed.data.url === current.url) setMetadata(parsed.data);
      }
    } catch {
      if (generation.current === request) setTab(null);
    } finally {
      if (generation.current === request) setLoading(false);
    }
  }, [captureMetadata, source]);

  useEffect(() => {
    void refresh();
    const onActivated = () => {
      if (!source) void refresh();
    };
    const onUpdated = (
      id: number,
      change: { url?: string; status?: string },
      updated: { active: boolean },
    ) => {
      if ((source ? id === source : updated.active) && (change.url || change.status === 'complete'))
        void refresh();
    };
    const onRemoved = (id: number) => {
      if (source === id) void refresh();
    };
    browser.tabs.onActivated.addListener(onActivated);
    browser.tabs.onUpdated.addListener(onUpdated);
    browser.tabs.onRemoved.addListener(onRemoved);
    const invalidate = () => {
      generation.current++;
    };
    return () => {
      invalidate();
      browser.tabs.onActivated.removeListener(onActivated);
      browser.tabs.onUpdated.removeListener(onUpdated);
      browser.tabs.onRemoved.removeListener(onRemoved);
    };
  }, [refresh, source]);

  return {
    tab,
    metadata: captureMetadata ? metadata : null,
    loading,
    refresh,
    isScriptable: Boolean(!loading && tab && isScriptableUrl(tab.url)),
  };
}
