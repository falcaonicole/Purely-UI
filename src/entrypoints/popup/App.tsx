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
import { parseAmazonProductUrl } from '@/lib/extractors/amazon/url';
import { parseBlinkitProductUrl } from '@/lib/extractors/blinkit/url';
import { parseZeptoProductUrl } from '@/lib/extractors/zepto/url';
import { createLogger } from '@/lib/logger';
import { sendRuntimeMessage } from '@/lib/messaging';
import { amazonStorage, blinkitStorage, zeptoStorage } from '@/lib/storage';
import type { AmazonProductPayload } from '@/schemas/amazon';
import type { BlinkitProductPayload } from '@/schemas/blinkit';
import type { ZeptoProductPayload } from '@/schemas/zepto';
import {
  extractAmazonProductFromTab,
  getStoredAmazonProduct,
  toAmazonFlatJson,
} from '@/services/amazonService';
import {
  extractBlinkitProductFromTab,
  getStoredBlinkitProduct,
  toBlinkitFlatJson,
} from '@/services/blinkitService';
import {
  extractZeptoProductFromTab,
  getStoredZeptoProduct,
  toZeptoFlatJson,
} from '@/services/zeptoService';

const logger = createLogger('popup');

export function App() {
  const { settings, updateSettings } = useExtensionSettings();
  const { tab, metadata, isScriptable, loading: tabLoading } = useActiveTab();
  const { items, saveItem } = usePageItems();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [extractingBlinkit, setExtractingBlinkit] = useState(false);
  const [blinkitProduct, setBlinkitProduct] = useState<BlinkitProductPayload | null>(null);
  const [blinkitError, setBlinkitError] = useState<string | null>(null);
  const [extractingZepto, setExtractingZepto] = useState(false);
  const [zeptoProduct, setZeptoProduct] = useState<ZeptoProductPayload | null>(null);
  const [zeptoError, setZeptoError] = useState<string | null>(null);
  const [extractingAmazon, setExtractingAmazon] = useState(false);
  const [amazonProduct, setAmazonProduct] = useState<AmazonProductPayload | null>(null);
  const [amazonError, setAmazonError] = useState<string | null>(null);

  const capabilities = getBrowserCapabilities();
  const blinkitUrlInfo = tab?.url ? parseBlinkitProductUrl(tab.url) : null;
  const isBlinkitPage = Boolean(blinkitUrlInfo);
  const zeptoUrlInfo = tab?.url ? parseZeptoProductUrl(tab.url) : null;
  const isZeptoPage = Boolean(zeptoUrlInfo);
  const amazonUrlInfo = tab?.url ? parseAmazonProductUrl(tab.url) : null;
  const isAmazonPage = Boolean(amazonUrlInfo);

  useEffect(() => {
    const productId = blinkitUrlInfo?.productId;
    if (!productId) {
      setBlinkitProduct(null);
      return;
    }

    let active = true;
    void getStoredBlinkitProduct(productId).then((stored) => {
      if (active && stored) {
        setBlinkitProduct(stored);
      }
    });

    const unwatch = blinkitStorage.watch((store) => {
      const updated = store.productsById[productId];
      if (active && updated) {
        setBlinkitProduct(updated);
      }
    });

    return () => {
      active = false;
      unwatch();
    };
  }, [blinkitUrlInfo?.productId]);

  useEffect(() => {
    const productId = zeptoUrlInfo?.productId;
    if (!productId) {
      setZeptoProduct(null);
      return;
    }

    let active = true;
    void getStoredZeptoProduct(productId).then((stored) => {
      if (active && stored) {
        setZeptoProduct(stored);
      }
    });

    const unwatch = zeptoStorage.watch((store) => {
      const updated = store.productsById[productId];
      if (active && updated) {
        setZeptoProduct(updated);
      }
    });

    return () => {
      active = false;
      unwatch();
    };
  }, [zeptoUrlInfo?.productId]);

  useEffect(() => {
    const productId = amazonUrlInfo?.productId;
    if (!productId) {
      setAmazonProduct(null);
      return;
    }

    let active = true;
    void getStoredAmazonProduct(productId).then((stored) => {
      if (active && stored) {
        setAmazonProduct(stored);
      }
    });

    const unwatch = amazonStorage.watch((store) => {
      const updated = store.productsById[productId];
      if (active && updated) {
        setAmazonProduct(updated);
      }
    });

    return () => {
      active = false;
      unwatch();
    };
  }, [amazonUrlInfo?.productId]);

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
      const flatJson = toBlinkitFlatJson(res.data.data);
      logger.info('Extracted Blinkit JSON:\n' + JSON.stringify(flatJson, null, 2));
      setBlinkitProduct(res.data.data);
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

  async function handleExtractZepto() {
    if (!tab || !isZeptoPage) return;
    setExtractingZepto(true);
    setZeptoError(null);
    logger.info('Triggering Zepto extraction from popup', { tabId: tab.id, url: tab.url });
    try {
      const res = await extractZeptoProductFromTab({ tabId: tab.id });
      if (!res.ok) {
        logger.warn('Zepto extraction returned error', res.error);
        setZeptoError(res.error.message);
        return;
      }
      const flatJson = toZeptoFlatJson(res.data.data);
      logger.info('Extracted Zepto JSON:\n' + JSON.stringify(flatJson, null, 2));
      setZeptoProduct(res.data.data);
      setStatusMessage(
        `Extracted ${res.data.meta.pairCount} Zepto highlights and saved to workspace.`,
      );
    } catch (error) {
      logger.error('Popup Zepto extraction threw error', error);
      setZeptoError(error instanceof Error ? error.message : 'Zepto extraction failed.');
    } finally {
      setExtractingZepto(false);
    }
  }

  async function handleExtractAmazon() {
    if (!tab || !isAmazonPage) return;
    setExtractingAmazon(true);
    setAmazonError(null);
    logger.info('Triggering Amazon extraction from popup', { tabId: tab.id, url: tab.url });
    try {
      const res = await extractAmazonProductFromTab({ tabId: tab.id });
      if (!res.ok) {
        logger.warn('Amazon extraction returned error', res.error);
        setAmazonError(res.error.message);
        return;
      }
      const flatJson = toAmazonFlatJson(res.data.data);
      logger.info('Extracted Amazon JSON:\n' + JSON.stringify(flatJson, null, 2));
      setAmazonProduct(res.data.data);
      setStatusMessage(
        `Extracted ${res.data.meta.pairCount} Amazon attributes and saved to workspace.`,
      );
    } catch (error) {
      logger.error('Popup Amazon extraction threw error', error);
      setAmazonError(error instanceof Error ? error.message : 'Amazon extraction failed.');
    } finally {
      setExtractingAmazon(false);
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
              <Badge tone={blinkitProduct ? 'success' : 'accent'}>
                {blinkitProduct ? 'Auto-extracted' : 'Detecting'}
              </Badge>
            </div>
            <Button
              variant="secondary"
              disabled={extractingBlinkit}
              onClick={() => void handleExtractBlinkit()}
            >
              {extractingBlinkit
                ? 'Re-extracting...'
                : blinkitProduct
                  ? 'Re-extract Details'
                  : 'Extract Now'}
            </Button>
            {blinkitError ? (
              <div className="muted" style={{ color: 'var(--danger)' }}>
                {blinkitError}
              </div>
            ) : null}
            {blinkitProduct ? (
              <div className="stack-xs">
                {blinkitProduct.productName ?? blinkitProduct.productTitle ? (
                  <div className="truncate" style={{ fontWeight: 500, fontSize: 12 }}>
                    {blinkitProduct.productName ?? blinkitProduct.productTitle}
                  </div>
                ) : null}
                <div className="muted">
                  Extracted {Object.keys(blinkitProduct.attributes).length} fields (saved to
                  workspace).
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: 8,
                    maxHeight: 160,
                    overflow: 'auto',
                    fontSize: 11,
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--bg-subtle)',
                  }}
                >
                  {JSON.stringify(toBlinkitFlatJson(blinkitProduct), null, 2)}
                </pre>
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}

      {isZeptoPage ? (
        <Card>
          <div className="stack-sm">
            <div className="row-between">
              <span style={{ fontWeight: 600, fontSize: 13 }}>Zepto Product Details</span>
              <Badge tone={zeptoProduct ? 'success' : 'accent'}>
                {zeptoProduct ? 'Auto-extracted' : 'Detecting'}
              </Badge>
            </div>
            <Button
              variant="secondary"
              disabled={extractingZepto}
              onClick={() => void handleExtractZepto()}
            >
              {extractingZepto
                ? 'Re-extracting...'
                : zeptoProduct
                  ? 'Re-extract Details'
                  : 'Extract Now'}
            </Button>
            {zeptoError ? (
              <div className="muted" style={{ color: 'var(--danger)' }}>
                {zeptoError}
              </div>
            ) : null}
            {zeptoProduct ? (
              <div className="stack-xs">
                <div className="truncate" style={{ fontWeight: 500, fontSize: 12 }}>
                  {zeptoProduct.productTitle}
                </div>
                <div className="muted">
                  Extracted {Object.keys(zeptoProduct.highlights).length} highlights &amp;{' '}
                  {Object.keys(zeptoProduct.information).length} info fields (saved to workspace).
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: 8,
                    maxHeight: 160,
                    overflow: 'auto',
                    fontSize: 11,
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--bg-subtle)',
                  }}
                >
                  {JSON.stringify(toZeptoFlatJson(zeptoProduct), null, 2)}
                </pre>
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}

      {isAmazonPage ? (
        <Card>
          <div className="stack-sm">
            <div className="row-between">
              <span style={{ fontWeight: 600, fontSize: 13 }}>Amazon Product Details</span>
              <Badge tone={amazonProduct ? 'success' : 'accent'}>
                {amazonProduct ? 'Auto-extracted' : 'Detecting'}
              </Badge>
            </div>
            <Button
              variant="secondary"
              disabled={extractingAmazon}
              onClick={() => void handleExtractAmazon()}
            >
              {extractingAmazon
                ? 'Re-extracting...'
                : amazonProduct
                  ? 'Re-extract Details'
                  : 'Extract Now'}
            </Button>
            {amazonError ? (
              <div className="muted" style={{ color: 'var(--danger)' }}>
                {amazonError}
              </div>
            ) : null}
            {amazonProduct ? (
              <div className="stack-xs">
                <div className="truncate" style={{ fontWeight: 500, fontSize: 12 }}>
                  {amazonProduct.productTitle}
                </div>
                <div className="muted">
                  Extracted {Object.keys(amazonProduct.itemDetails).length} details &amp;{' '}
                  {Object.keys(amazonProduct.importantInformation).length} info fields (saved to
                  workspace).
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: 8,
                    maxHeight: 160,
                    overflow: 'auto',
                    fontSize: 11,
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--bg-subtle)',
                  }}
                >
                  {JSON.stringify(toAmazonFlatJson(amazonProduct), null, 2)}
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
