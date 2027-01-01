import { useWorkspaceReport } from '@/hooks/useWorkspaceReport';
import { Icon } from '@/components/ui/Icon';
import { ProductFields } from '@/components/ProductFields';
import { matchesPage } from '@/services/workspaceService';
import { useEffect, useMemo, useState } from 'react';
import { ExtensionHeader } from '@/components/ExtensionHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Toggle } from '@/components/ui/Toggle';
import { useExtensionSettings } from '@/hooks/useExtensionSettings';
import { usePageItems } from '@/hooks/usePageItems';
import { getBrowserCapabilities } from '@/lib/browser/capabilities';
import { sendRuntimeMessage } from '@/lib/messaging';
import { LogLevelSchema, ThemeModeSchema } from '@/schemas/common';
import { PreferredSurfaceSchema } from '@/schemas/settings';
import { CreatePageItemInputSchema, type PageItem } from '@/schemas/workspace';

type DashboardTab = 'library' | 'settings' | 'diagnostics';

// Keep typing responsive while a previous storage write is still in flight.
function NotesEditor({ item, onSave }: { item: PageItem; onSave: (notes: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => {
    if (draft === item.notes) setDraft(null);
  }, [draft, item.notes]);
  return (
    <textarea
      aria-label={`Notes for ${item.title}`}
      maxLength={2000}
      className="textarea"
      rows={2}
      value={draft ?? item.notes}
      placeholder="Add notes..."
      onChange={(event) => {
        const value = event.target.value;
        setDraft(value);
        onSave(value);
      }}
    />
  );
}

export function App() {
  const { error: settingsError, settings, updateSettings, resetSettings } = useExtensionSettings();
  const { error, items, loading, saveItem, updateItem, togglePin, removeItem, clearAll } =
    usePageItems();

  const [activeTab, setActiveTab] = useState<DashboardTab>('library');
  const [search, setSearch] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [pingResult, setPingResult] = useState<string | null>(null);

  const capabilities = getBrowserCapabilities();

  const report = useWorkspaceReport(items);
  const filteredItems = useMemo(
    () => items.filter((item) => matchesPage(item, search)),
    [items, search],
  );

  async function handleAddManualItem(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsed = CreatePageItemInputSchema.safeParse({
      title: newTitle,
      url: newUrl,
      notes: newNotes || undefined,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid item fields');
      return;
    }

    if (!(await saveItem(parsed.data))) return;
    setNewTitle('');
    setNewUrl('');
    setNewNotes('');
  }

  async function handlePingBackground() {
    const response = await sendRuntimeMessage({ type: 'PING' });
    setPingResult(JSON.stringify(response, null, 2));
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify({ items, settings }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `purely-ui-export-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="dashboard-shell">
      <ExtensionHeader>
        <nav className="row" aria-label="Dashboard sections">
          <Button
            variant={activeTab === 'library' ? 'primary' : 'secondary'}
            aria-current={activeTab === 'library' ? 'page' : undefined}
            onClick={() => {
              report.close();
              setActiveTab('library');
            }}
          >
            Library ({items.length})
          </Button>
          <Button
            variant={activeTab === 'settings' ? 'primary' : 'secondary'}
            aria-current={activeTab === 'settings' ? 'page' : undefined}
            onClick={() => {
              report.close();
              setActiveTab('settings');
            }}
          >
            Settings
          </Button>
          <Button
            variant={activeTab === 'diagnostics' ? 'primary' : 'secondary'}
            aria-current={activeTab === 'diagnostics' ? 'page' : undefined}
            onClick={() => {
              report.close();
              setActiveTab('diagnostics');
            }}
          >
            Diagnostics
          </Button>
        </nav>
      </ExtensionHeader>

      {(error || settingsError || report.error) && (
        <div role="alert">{error || settingsError || report.error}</div>
      )}
      {activeTab === 'library'
        ? report.view || (
            <>
              <div className="workspace-heading">
                <div className="eyebrow">Workspace</div>
                <h1>Saved pages</h1>
              </div>
              <div className="library-grid">
                <div className="stack-sm">
                  <div className="library-tools row-between">
                    <label className="search">
                      <Icon name="search" />
                      <input
                        className="input"
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        aria-label="Search saved pages"
                        placeholder="Search saved pages"
                      />
                    </label>
                    <Button size="sm" onClick={handleExportJson} disabled={items.length === 0}>
                      Export JSON
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        if (window.confirm('Clear all workspace items and cached products?'))
                          void clearAll();
                      }}
                      disabled={items.length === 0}
                    >
                      Clear
                    </Button>
                  </div>

                  {loading ? (
                    <div className="card skeleton" role="status" aria-label="Loading pages">
                      <span />
                      <span />
                    </div>
                  ) : filteredItems.length === 0 ? (
                    <Card className="empty-library">
                      <Icon name="bookmark" size={28} />
                      <h2>{items.length ? 'No matching pages' : 'Your library is empty'}</h2>
                      <p>
                        {items.length
                          ? 'Try a different search.'
                          : 'Open a product on Blinkit, Zepto or Amazon India, or add a page here.'}
                      </p>
                    </Card>
                  ) : (
                    filteredItems.map((item) => (
                      <Card className="entry" key={item.id}>
                        <div className="stack-xs">
                          <div className="row-between">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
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
                          <NotesEditor
                            item={item}
                            onSave={(notes) => void updateItem({ id: item.id, notes })}
                          />
                          <div className="row-between">
                            <span className="muted">
                              Updated {new Date(item.updatedAt).toLocaleString()}
                            </span>
                            <div className="row">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => void togglePin(item)}
                              >
                                {item.pinned ? 'Unpin' : 'Pin'}
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => void removeItem(item.id)}
                              >
                                Delete
                              </Button>
                            </div>
                          </div>
                        </div>
                      </Card>
                    ))
                  )}
                </div>
                <Card className="new-entry">
                  <form className="stack-sm" onSubmit={(e) => void handleAddManualItem(e)}>
                    <h2>
                      <Icon name="plus" />
                      Add a page
                    </h2>
                    <input
                      className="input"
                      aria-label="Page title"
                      placeholder="Page title"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                    />
                    <input
                      className="input"
                      aria-label="Page URL"
                      placeholder="https://example.com"
                      value={newUrl}
                      onChange={(e) => setNewUrl(e.target.value)}
                    />
                    <textarea
                      className="textarea"
                      rows={3}
                      aria-label="Notes"
                      placeholder="Optional notes"
                      value={newNotes}
                      onChange={(e) => setNewNotes(e.target.value)}
                    />
                    {formError ? <div role="alert">{formError}</div> : null}
                    <Button type="submit" variant="primary">
                      Save page
                    </Button>
                  </form>
                </Card>
              </div>
            </>
          )
        : null}

      {activeTab === 'settings' ? (
        <Card>
          <div className="stack-md">
            <h1>Extension settings</h1>

            <div className="grid-2">
              <label className="stack-xs">
                <span style={{ fontWeight: 500, fontSize: 13 }}>Theme</span>
                <select
                  className="select"
                  value={settings.theme}
                  onChange={(e) => {
                    const parsed = ThemeModeSchema.safeParse(e.target.value);
                    if (parsed.success) void updateSettings({ theme: parsed.data });
                  }}
                >
                  <option value="light">Light mint (default)</option>
                  <option value="system">Adaptive mint</option>
                  <option value="dark">Dark</option>
                </select>
              </label>

              <label className="stack-xs">
                <span style={{ fontWeight: 500, fontSize: 13 }}>Highlight in popup</span>
                <select
                  className="select"
                  value={settings.preferredSurface}
                  onChange={(e) => {
                    const parsed = PreferredSurfaceSchema.safeParse(e.target.value);
                    if (parsed.success) void updateSettings({ preferredSurface: parsed.data });
                  }}
                >
                  <option value="sidepanel">Side Panel</option>
                  <option value="popup">Neither shortcut</option>
                  <option value="dashboard">Dashboard</option>
                </select>
              </label>

              <label className="stack-xs">
                <span style={{ fontWeight: 500, fontSize: 13 }}>Log Level</span>
                <select
                  className="select"
                  value={settings.logLevel}
                  onChange={(e) => {
                    const parsed = LogLevelSchema.safeParse(e.target.value);
                    if (parsed.success) void updateSettings({ logLevel: parsed.data });
                  }}
                >
                  <option value="debug">Debug</option>
                  <option value="info">Info</option>
                  <option value="warn">Warn</option>
                  <option value="error">Error</option>
                  <option value="silent">Silent</option>
                </select>
              </label>
            </div>

            <Toggle
              label="Auto-capture page metadata"
              description="Extract title and meta description from active HTTP/HTTPS pages"
              checked={settings.autoCaptureMetadata}
              onChange={(checked) => void updateSettings({ autoCaptureMetadata: checked })}
            />

            <Toggle
              label="Show page badge"
              description="Enable optional in-page indicator"
              checked={settings.showPageBadge}
              onChange={(checked) => void updateSettings({ showPageBadge: checked })}
            />

            <div>
              <Button variant="danger" onClick={() => void resetSettings()}>
                Reset to Defaults
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {activeTab === 'diagnostics' ? (
        <Card>
          <div className="stack-md">
            <h1>Cross-browser diagnostics</h1>
            <div className="row">
              <Badge tone="accent">Browser: {capabilities.browser}</Badge>
              <Badge tone={capabilities.supportsSidePanel ? 'success' : 'neutral'}>
                Native Side Panel:{' '}
                {capabilities.supportsSidePanel ? 'Yes' : 'Tab Fallback (Safari)'}
              </Badge>
              <Badge tone={capabilities.supportsSyncStorage ? 'success' : 'danger'}>
                Sync Storage: {capabilities.supportsSyncStorage ? 'Available' : 'Unavailable'}
              </Badge>
            </div>

            <div>
              <Button variant="primary" onClick={() => void handlePingBackground()}>
                Ping Background Worker
              </Button>
            </div>

            {pingResult ? (
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'var(--bg-subtle)',
                  overflowX: 'auto',
                  fontSize: 12,
                }}
              >
                {pingResult}
              </pre>
            ) : null}
          </div>
        </Card>
      ) : null}
    </main>
  );
}
