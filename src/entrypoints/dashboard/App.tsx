import { useMemo, useState } from 'react';
import { ExtensionHeader } from '@/components/ExtensionHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Toggle } from '@/components/ui/Toggle';
import { useExtensionSettings } from '@/hooks/useExtensionSettings';
import { usePageItems } from '@/hooks/usePageItems';
import { getBrowserCapabilities } from '@/lib/browser/capabilities';
import { sendRuntimeMessage } from '@/lib/messaging';
import {
  LogLevelSchema,
  ThemeModeSchema,
} from '@/schemas/common';
import { PreferredSurfaceSchema } from '@/schemas/settings';
import { CreatePageItemInputSchema } from '@/schemas/workspace';

type DashboardTab = 'library' | 'settings' | 'diagnostics';

export function App() {
  const { settings, updateSettings, resetSettings } = useExtensionSettings();
  const { items, saveItem, updateItem, togglePin, removeItem, clearAll } = usePageItems();

  const [activeTab, setActiveTab] = useState<DashboardTab>('library');
  const [search, setSearch] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [pingResult, setPingResult] = useState<string | null>(null);

  const capabilities = getBrowserCapabilities();

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q),
    );
  }, [items, search]);

  async function handleAddManualItem(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsed = CreatePageItemInputSchema.safeParse({
      title: newTitle,
      url: newUrl,
      notes: newNotes,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid item fields');
      return;
    }

    await saveItem(parsed.data);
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
      <div className="row-between">
        <ExtensionHeader surface="Dashboard" />
        <nav className="row" aria-label="Dashboard sections">
          <Button
            variant={activeTab === 'library' ? 'primary' : 'secondary'}
            onClick={() => setActiveTab('library')}
          >
            Library ({items.length})
          </Button>
          <Button
            variant={activeTab === 'settings' ? 'primary' : 'secondary'}
            onClick={() => setActiveTab('settings')}
          >
            Settings
          </Button>
          <Button
            variant={activeTab === 'diagnostics' ? 'primary' : 'secondary'}
            onClick={() => setActiveTab('diagnostics')}
          >
            Diagnostics
          </Button>
        </nav>
      </div>

      {activeTab === 'library' ? (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <Card>
            <form className="stack-sm" onSubmit={(e) => void handleAddManualItem(e)}>
              <strong style={{ fontSize: 15 }}>Add Workspace Entry</strong>
              <input
                className="input"
                placeholder="Title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
              <input
                className="input"
                placeholder="https://example.com"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
              />
              <textarea
                className="textarea"
                rows={3}
                placeholder="Optional notes..."
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
              />
              {formError ? (
                <div style={{ color: 'var(--danger)', fontSize: 12 }}>{formError}</div>
              ) : null}
              <Button type="submit" variant="primary">
                Save Entry
              </Button>
            </form>
          </Card>

          <div className="stack-sm">
            <div className="row-between">
              <input
                className="input"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search saved pages..."
              />
              <Button size="sm" onClick={handleExportJson} disabled={items.length === 0}>
                Export JSON
              </Button>
              <Button size="sm" variant="danger" onClick={() => void clearAll()} disabled={items.length === 0}>
                Clear
              </Button>
            </div>

            {filteredItems.length === 0 ? (
              <Card>
                <div className="muted">No workspace items found.</div>
              </Card>
            ) : (
              filteredItems.map((item) => (
                <Card key={item.id}>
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
                    <textarea
                      className="textarea"
                      rows={2}
                      value={item.notes}
                      placeholder="Add notes..."
                      onChange={(e) =>
                        void updateItem({ id: item.id, notes: e.target.value })
                      }
                    />
                    <div className="row-between">
                      <span className="muted">
                        Updated {new Date(item.updatedAt).toLocaleString()}
                      </span>
                      <div className="row">
                        <Button size="sm" variant="ghost" onClick={() => void togglePin(item)}>
                          {item.pinned ? 'Unpin' : 'Pin'}
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => void removeItem(item.id)}>
                          Delete
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      ) : null}

      {activeTab === 'settings' ? (
        <Card>
          <div className="stack-md">
            <strong style={{ fontSize: 15 }}>Extension Settings</strong>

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
                  <option value="system">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>

              <label className="stack-xs">
                <span style={{ fontWeight: 500, fontSize: 13 }}>Preferred Surface</span>
                <select
                  className="select"
                  value={settings.preferredSurface}
                  onChange={(e) => {
                    const parsed = PreferredSurfaceSchema.safeParse(e.target.value);
                    if (parsed.success) void updateSettings({ preferredSurface: parsed.data });
                  }}
                >
                  <option value="sidepanel">Side Panel</option>
                  <option value="popup">Popup</option>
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
            <strong style={{ fontSize: 15 }}>Cross-Browser Diagnostics</strong>
            <div className="row">
              <Badge tone="accent">Browser: {capabilities.browser}</Badge>
              <Badge tone={capabilities.supportsSidePanel ? 'success' : 'neutral'}>
                Native Side Panel: {capabilities.supportsSidePanel ? 'Yes' : 'Tab Fallback (Safari)'}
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
