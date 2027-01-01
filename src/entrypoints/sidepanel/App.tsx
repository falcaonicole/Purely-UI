import { useWorkspaceReport } from '@/hooks/useWorkspaceReport';
import { Icon } from '@/components/ui/Icon';
import { ProductFields } from '@/components/ProductFields';
import { matchesPage } from '@/services/workspaceService';
import { useMemo, useState } from 'react';
import { ExtensionHeader } from '@/components/ExtensionHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useActiveTab } from '@/hooks/useActiveTab';
import { useExtensionSettings } from '@/hooks/useExtensionSettings';
import { usePageItems } from '@/hooks/usePageItems';
import { sendRuntimeMessage } from '@/lib/messaging';

export function App() {
  const { settings, loading: settingsLoading, error: settingsError } = useExtensionSettings();
  const { tab, metadata, isScriptable, refresh } = useActiveTab(
    !settingsLoading && settings.autoCaptureMetadata,
  );
  const { error, items, loading, capturePage, togglePin, removeItem } = usePageItems();
  const [query, setQuery] = useState('');

  const report = useWorkspaceReport(items);
  const filteredItems = useMemo(
    () => items.filter((item) => matchesPage(item, query)),
    [items, query],
  );

  async function handleSaveCurrent() {
    if (!tab || !isScriptable) return;
    await capturePage({
      title: metadata?.title ?? tab.title,
      url: metadata?.url ?? tab.url,
      notes: metadata?.description,
    });
  }

  return (
    <main className="sidepanel-shell">
      <ExtensionHeader>
        <Badge tone="accent">Workspace</Badge>
      </ExtensionHeader>

      {(error || settingsError || report.error) && (
        <div role="alert">{error || settingsError || report.error}</div>
      )}
      {report.view || (
        <>
          <Card>
            <div className="stack-sm">
              <div className="row-between">
                <h2>Current page</h2>
                <Button size="sm" variant="ghost" onClick={() => void refresh()}>
                  Refresh
                </Button>
              </div>
              {tab ? (
                <>
                  <div className="truncate" style={{ fontWeight: 500 }}>
                    {metadata?.title ?? tab.title}
                  </div>
                  <div className="muted truncate">{tab.url}</div>
                </>
              ) : (
                <div className="muted">No active browser tab selected.</div>
              )}
              <div className="row">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!isScriptable}
                  onClick={() => void handleSaveCurrent()}
                >
                  Capture Page
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void sendRuntimeMessage({ type: 'OPEN_DASHBOARD' })}
                >
                  Open Dashboard
                </Button>
              </div>
            </div>
          </Card>

          <h2>
            <Icon name="bookmark" />
            Saved pages
          </h2>
          <input
            className="input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter saved items..."
            aria-label="Filter saved items"
          />

          <div className="stack-sm">
            {loading ? (
              <Card>
                <div className="muted">Loading workspace items...</div>
              </Card>
            ) : filteredItems.length === 0 ? (
              <Card>
                <div className="muted">
                  {items.length === 0
                    ? 'No saved items yet. Capture an active page above.'
                    : 'No items match your filter.'}
                </div>
              </Card>
            ) : (
              filteredItems.map((item) => (
                <Card key={item.id} padding={12}>
                  <div className="stack-xs">
                    <div className="row-between">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="truncate"
                        style={{
                          fontWeight: 600,
                          color: 'var(--text-primary)',
                          textDecoration: 'none',
                        }}
                      >
                        {item.title}
                      </a>
                      {item.pinned ? <Badge tone="accent">Pinned</Badge> : null}
                    </div>

                    <div className="muted truncate">{item.url}</div>

                    <ProductFields item={item} />
                    {report.action(item)}
                    {item.notes ? (
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {item.notes}
                      </div>
                    ) : null}

                    <div className="row" style={{ marginTop: 4 }}>
                      <Button size="sm" variant="ghost" onClick={() => void togglePin(item)}>
                        {item.pinned ? 'Unpin' : 'Pin'}
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => void removeItem(item.id)}>
                        Delete
                      </Button>
                    </div>
                  </div>
                </Card>
              ))
            )}
          </div>
        </>
      )}
    </main>
  );
}
