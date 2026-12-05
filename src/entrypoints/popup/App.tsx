import { useEffect, useState } from 'react';
import { ExtensionHeader } from '@/components/ExtensionHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Toggle } from '@/components/ui/Toggle';
import { useActiveTab } from '@/hooks/useActiveTab';
import { useExtensionSettings } from '@/hooks/useExtensionSettings';
import { usePageItems } from '@/hooks/usePageItems';
import { getBrowserCapabilities } from '@/lib/browser/capabilities';
import { parseBlinkitProductUrl } from '@/lib/extractors/blinkit/url';
import { createLogger } from '@/lib/logger';
import { sendRuntimeMessage } from '@/lib/messaging';
import { blinkitStorage } from '@/lib/storage';
import type { BlinkitProductAttributes } from '@/schemas/blinkit';
import {
  extractBlinkitProductFromTab,
  getStoredBlinkitProduct,
  toFastApiPayload,
} from '@/services/blinkitService';

const logger = createLogger('popup');

export function App() {
  const { settings, updateSettings } = useExtensionSettings();
  const { tab, metadata, isScriptable, loading: tabLoading } = useActiveTab();
  const { items, saveItem } = usePageItems();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [extractingBlinkit, setExtractingBlinkit] = useState(false);
  const [blinkitAttributes, setBlinkitAttributes] = useState<BlinkitProductAttributes | null>(null);
  const [blinkitError, setBlinkitError] = useState<string | null>(null);

  const capabilities = getBrowserCapabilities();
  const blinkitUrlInfo = tab?.url ? parseBlinkitProductUrl(tab.url) : null;
  const isBlinkitPage = Boolean(blinkitUrlInfo);

  useEffect(() => {
    const productId = blinkitUrlInfo?.productId;
    if (!productId) {
      setBlinkitAttributes(null);
      return;
    }

    let active = true;
    void getStoredBlinkitProduct(productId).then((stored) => {
      if (active && stored) {
        setBlinkitAttributes(stored.attributes);
      }
    });

    const unwatch = blinkitStorage.watch((store) => {
      const updated = store.productsById[productId];
      if (active && updated) {
        setBlinkitAttributes(updated.attributes);
      }
    });

    return () => {
      active = false;
      unwatch();
    };
  }, [blinkitUrlInfo?.productId]);

  async function handleCapturePage() {
    if (!tab || !isScriptable) return;
    setSaving(true);
    setStatusMessage(null);
    try {
      await saveItem({
        title: metadata?.title ?? tab.title,
        url: metadata?.url ?? tab.url,
        notes: metadata?.description ?? '',
      });
      setStatusMessage('Saved current page to workspace.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Failed to save page.');
    } finally {
      setSaving(false);
    }
  }

  async function handleOpenSidePanel() {
    await sendRuntimeMessage({
      type: 'OPEN_SIDEPANEL',
      payload: tab ? { windowId: tab.windowId } : undefined,
    });
    window.close();
  }

  async function handleOpenDashboard() {
    await sendRuntimeMessage({ type: 'OPEN_DASHBOARD' });
    window.close();
  }

  async function handleExtractBlinkit() {
    if (!tab || !isBlinkitPage) return;
    setExtractingBlinkit(true);
    setBlinkitError(null);
    logger.info('Triggering Blinkit extraction from popup', { tabId: tab.id, url: tab.url });
    try {
      const res = await extractBlinkitProductFromTab({ tabId: tab.id });
      if (!res.ok) {
        logger.warn('Blinkit extraction returned error', res.error);
        setBlinkitError(res.error.message);
        return;
      }
      const fastApiPayload = toFastApiPayload(res.data.data);
      logger.info(
        'Extracted Blinkit attributes JSON:\n' +
          JSON.stringify(res.data.data.attributes, null, 2),
      );
      logger.info('FastAPI-ready JSON payload:\n' + JSON.stringify(fastApiPayload, null, 2));
      setBlinkitAttributes(res.data.data.attributes);
      setStatusMessage(
        `Extracted ${res.data.meta.pairCount} Blinkit attributes and saved to workspace.`,
      );
    } catch (error) {
      logger.error('Popup Blinkit extraction threw error', error);
      setBlinkitError(error instanceof Error ? error.message : 'Blinkit extraction failed.');
    } finally {
      setExtractingBlinkit(false);
    }
  }

  return (
    <main className="popup-shell">
      <ExtensionHeader surface="Popup" />

      <Card>
        <div className="stack-sm">
          <div className="row-between">
            <span style={{ fontWeight: 600, fontSize: 13 }}>Active Page</span>
            <Badge tone={isScriptable ? 'success' : 'neutral'}>
              {tabLoading ? 'Checking...' : isScriptable ? 'Ready' : 'Restricted'}
            </Badge>
          </div>

          {tab ? (
            <div className="stack-xs" style={{ gap: 2 }}>
              <div className="truncate" style={{ fontWeight: 500 }}>
                {metadata?.title ?? tab.title}
              </div>
              <div className="muted truncate">{tab.url}</div>
            </div>
          ) : (
            <div className="muted">No active tab detected.</div>
          )}

          <Button
            variant="primary"
            disabled={!isScriptable || saving}
            onClick={() => void handleCapturePage()}
          >
            {saving ? 'Saving...' : 'Save Current Page'}
          </Button>

          {statusMessage ? (
            <div className="muted" style={{ color: 'var(--success)' }}>
              {statusMessage}
            </div>
          ) : null}
        </div>
      </Card>

      {isBlinkitPage ? (
        <Card>
          <div className="stack-sm">
            <div className="row-between">
              <span style={{ fontWeight: 600, fontSize: 13 }}>Blinkit Product Details</span>
              <Badge tone={blinkitAttributes ? 'success' : 'accent'}>
                {blinkitAttributes ? 'Auto-extracted' : 'Detecting'}
              </Badge>
            </div>
            <Button
              variant="secondary"
              disabled={extractingBlinkit}
              onClick={() => void handleExtractBlinkit()}
            >
              {extractingBlinkit
                ? 'Re-extracting...'
                : blinkitAttributes
                  ? 'Re-extract Details'
                  : 'Extract Now'}
            </Button>
            {blinkitError ? (
              <div className="muted" style={{ color: 'var(--danger)' }}>
                {blinkitError}
              </div>
            ) : null}
            {blinkitAttributes ? (
              <div className="stack-xs">
                <div className="muted">
                  Extracted {Object.keys(blinkitAttributes).length} fields (saved to workspace).
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: 8,
                    maxHeight: 140,
                    overflow: 'auto',
                    fontSize: 11,
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--bg-subtle)',
                  }}
                >
                  {JSON.stringify(blinkitAttributes, null, 2)}
                </pre>
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}

      <Card>
        <div className="stack-sm">
          <Toggle
            label="Auto-capture metadata"
            description="Read title and meta description from active pages"
            checked={settings.autoCaptureMetadata}
            onChange={(checked) => void updateSettings({ autoCaptureMetadata: checked })}
          />
          <Toggle
            label="Show page badge"
            description="Display subtle indicator on supported pages"
            checked={settings.showPageBadge}
            onChange={(checked) => void updateSettings({ showPageBadge: checked })}
          />
        </div>
      </Card>

      <div className="row-between" style={{ marginTop: 'auto', paddingTop: 4 }}>
        <span className="muted">{items.length} saved items</span>
        <div className="row">
          <Button size="sm" onClick={() => void handleOpenSidePanel()}>
            {capabilities.supportsSidePanel ? 'Side Panel' : 'Workspace Tab'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void handleOpenDashboard()}>
            Dashboard
          </Button>
        </div>
      </div>
    </main>
  );
}
