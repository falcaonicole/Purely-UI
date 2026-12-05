import { useCallback, useEffect, useState } from 'react';
import { getActiveTab, isScriptableUrl, type ActiveTabSummary } from '@/lib/browser/tabs';
import { sendRuntimeMessage } from '@/lib/messaging';
import type { PageMetadata } from '@/schemas/workspace';

export function useActiveTab() {
  const [tab, setTab] = useState<ActiveTabSummary | null>(null);
  const [metadata, setMetadata] = useState<PageMetadata | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const activeTab = await getActiveTab();
      setTab(activeTab);

      if (activeTab && isScriptableUrl(activeTab.url)) {
        const res = await sendRuntimeMessage<PageMetadata>({
          type: 'GET_ACTIVE_PAGE_METADATA',
          payload: { tabId: activeTab.id },
        });
        setMetadata(res.ok ? res.data : null);
      } else {
        setMetadata(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return {
    tab,
    metadata,
    loading,
    refresh,
    isScriptable: Boolean(tab && isScriptableUrl(tab.url)),
  };
}
