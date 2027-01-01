import { LabelFields } from '@/components/ProductFields';
import { ExtensionHeader } from '@/components/ExtensionHeader';
import { Icon } from '@/components/ui/Icon';
import { AnalysisLoading, ProductOverview, Sprig } from '@/components/ProductOverview';
import { watchStoredValue } from '@/hooks/watchStoredValue';
import { useEffect, useState } from 'react';
import { ProductAnalysis } from '@/components/ProductAnalysis';
import type { TabAnalysis } from '@/schemas/analysis';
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
import { sendRuntimeMessage } from '@/lib/messaging';
import { analysisStorage, amazonStorage, blinkitStorage, zeptoStorage } from '@/lib/storage';
import { extractAmazonProductFromTab } from '@/services/amazonService';
import { extractBlinkitProductFromTab } from '@/services/blinkitService';
import { extractZeptoProductFromTab } from '@/services/zeptoService';
import { toFlatProductJson, type ProductPayloadShape } from '@/services/productPayload';

const sites = [
  {
    label: 'Blinkit',
    marketplace: 'blinkit',
    parse: parseBlinkitProductUrl,
    store: blinkitStorage,
    extract: extractBlinkitProductFromTab,
  },
  {
    label: 'Zepto',
    marketplace: 'zepto',
    parse: parseZeptoProductUrl,
    store: zeptoStorage,
    extract: extractZeptoProductFromTab,
  },
  {
    label: 'Amazon',
    marketplace: 'amazon',
    parse: parseAmazonProductUrl,
    store: amazonStorage,
    extract: extractAmazonProductFromTab,
  },
];

function findProduct(url: string) {
  for (const site of sites) {
    const info = site.parse(url);
    if (info) return { site, productId: info.productId };
  }
}

function ProductCard({
  site,
  productId,
  tabId,
}: {
  site: (typeof sites)[number];
  productId: string;
  tabId: number;
}) {
  const [product, setProduct] = useState<ProductPayloadShape | null>();
  const [analysis, setAnalysis] = useState<TabAnalysis | null>();
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const stopProduct = watchStoredValue<{ productsById: Record<string, ProductPayloadShape> }>(
      site.store,
      ({ productsById }) =>
        setProduct(
          Object.hasOwn(productsById, productId) ? (productsById[productId] ?? null) : null,
        ),
      () => {
        setProduct(null);
        setError('Could not read the cached product.');
      },
    );
    const stopAnalysis = watchStoredValue(
      analysisStorage,
      (entries) =>
        setAnalysis(
          entries.find(
            (entry) =>
              entry.tabId === tabId &&
              entry.marketplace === site.marketplace &&
              entry.productId === productId,
          ) ?? null,
        ),
      () => {
        setAnalysis(null);
        setError('Could not read the product analysis.');
      },
    );
    return () => {
      stopProduct();
      stopAnalysis();
    };
  }, [tabId, site, productId]);

  async function extract() {
    if (extracting || pending) return;
    setExtracting(true);
    setError(null);
    try {
      const response = await site.extract({ tabId });
      if (!response.ok) setError(response.error.message);
      else if (response.data.data.productId === productId) setProduct(response.data.data);
    } catch {
      setError('Extraction failed. Refresh the page and try again.');
    } finally {
      setExtracting(false);
    }
  }

  const name =
    product?.productName ||
    product?.productTitle ||
    product?.productSlug ||
    site.label + ' product';
  const state = analysis?.state;
  const pending = state?.status === 'pending' || state?.status === 'submitting';
  const failed = state?.status === 'failed';
  const retry = (
    <Button disabled={extracting || pending} variant="primary" onClick={() => void extract()}>
      {extracting ? (
        'Extracting…'
      ) : failed ? (
        <>
          <Icon name="retry" size={16} />
          Try again
        </>
      ) : product ? (
        'Re-extract Details'
      ) : (
        'Extract Now'
      )}
    </Button>
  );

  if (analysis === undefined || product === undefined) return <AnalysisLoading reading />;
  return (
    <>
      {state?.status === 'complete' || state?.status === 'partial' ? (
        <ProductAnalysis
          key={analysis?.runId}
          report={state}
          fallbackName={name}
          fields={product?.attributes}
        />
      ) : (
        <>
          <ProductOverview
            fallbackName={name}
            fields={product?.attributes}
            report={failed ? state : undefined}
          />
          {pending ? (
            <AnalysisLoading />
          ) : (
            <section
              className={`card stack-sm status-card ${failed ? 'failure' : ''}`}
              role={failed ? 'alert' : 'status'}
            >
              <h2>
                {failed ? (
                  <>
                    <Icon name="alert" size={22} />
                    Analysis unavailable
                  </>
                ) : (
                  <>
                    <Icon name="scan" />
                    Product details
                  </>
                )}
              </h2>
              <p>
                {failed
                  ? 'We couldn’t get an analysis for this product. Try again in a moment.'
                  : 'We read the label automatically. If analysis hasn’t started, you can extract the details here.'}
              </p>
              {retry}
            </section>
          )}
        </>
      )}
      {error && <div role="alert">{error}</div>}
      {product && (
        <LabelFields fields={toFlatProductJson(product)} title={site.label + ' product details'}>
          {analysis && !pending && !failed && retry}
        </LabelFields>
      )}
    </>
  );
}

export function App() {
  const { settings, updateSettings, loading, error: settingsError } = useExtensionSettings();
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const {
    tab,
    metadata,
    isScriptable,
    loading: tabLoading,
  } = useActiveTab(workspaceOpen && !loading && settings.autoCaptureMetadata);
  const { items, capturePage, error: workspaceError } = usePageItems();
  const current = tab && findProduct(tab.url);
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const failure = error || settingsError || workspaceError;
  const capabilities = getBrowserCapabilities();

  async function save() {
    if (!tab || !isScriptable) return;
    setSaving(true);
    setSavedUrl(null);
    setError(null);
    try {
      if (
        await capturePage({
          title: metadata?.title ?? tab.title,
          url: tab.url,
          notes: metadata?.description,
        })
      ) {
        setSavedUrl(tab.url);
      }
    } finally {
      setSaving(false);
    }
  }

  async function open(type: 'OPEN_SIDEPANEL' | 'OPEN_DASHBOARD') {
    const result = await sendRuntimeMessage(
      type === 'OPEN_DASHBOARD' ? { type } : { type, payload: { windowId: tab?.windowId } },
    );
    if (result.ok) window.close();
    else setError(result.error.message);
  }

  return (
    <main className="popup-shell">
      <ExtensionHeader>
        <Button
          size="sm"
          className="workspace-toggle"
          aria-expanded={workspaceOpen}
          aria-controls="workspace"
          onClick={() => setWorkspaceOpen(!workspaceOpen)}
        >
          <Icon name={workspaceOpen ? 'back' : 'grid'} size={16} />
          {workspaceOpen ? 'Back' : 'Workspace'}
        </Button>
      </ExtensionHeader>
      <div className="popup-content">
        {!workspaceOpen &&
          (tabLoading && !tab ? (
            <AnalysisLoading reading />
          ) : current && tab ? (
            <ProductCard
              key={current.site.label + current.productId + ':' + tab.id}
              site={current.site}
              productId={current.productId}
              tabId={tab.id}
            />
          ) : (
            <section className="explore">
              <Sprig />
              <div className="eyebrow">Food intelligence</div>
              <h2>Explore a product</h2>
              <p>
                Open a product on Blinkit, Zepto or Amazon India to see its summary and ingredient
                analysis.
              </p>
            </section>
          ))}
        <div id="workspace" className="stack-md" hidden={!workspaceOpen}>
          <h1>Workspace</h1>
          {failure && <div role="alert">{failure}</div>}
          <Card>
            <div className="stack-sm">
              <div className="row-between">
                <strong>Active page</strong>
                <Badge tone={isScriptable ? 'success' : 'neutral'}>
                  {tabLoading ? 'Checking…' : isScriptable ? 'Ready' : 'Restricted'}
                </Badge>
              </div>
              {tab ? (
                <div className="stack-xs">
                  <div className="truncate">{metadata?.title ?? tab.title}</div>
                  <div className="muted truncate">{tab.url}</div>
                </div>
              ) : (
                <div className="muted">No active tab detected.</div>
              )}
              <Button
                variant="primary"
                disabled={!isScriptable || saving}
                onClick={() => void save()}
              >
                {saving ? 'Saving…' : 'Save current page'}
              </Button>
              {savedUrl === tab?.url && <div role="status">Saved current page to workspace.</div>}
            </div>
          </Card>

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
                description="Display a yoursPurely indicator on product pages"
                checked={settings.showPageBadge}
                onChange={(checked) => void updateSettings({ showPageBadge: checked })}
              />
            </div>
          </Card>
          <div className="row-between" style={{ marginTop: 'auto', paddingTop: 4 }}>
            <span className="muted">
              {items.length} saved {items.length === 1 ? 'item' : 'items'}
            </span>
            <div className="row">
              <Button
                size="sm"
                variant={settings.preferredSurface === 'sidepanel' ? 'primary' : 'secondary'}
                onClick={() => void open('OPEN_SIDEPANEL')}
              >
                {capabilities.supportsSidePanel ? 'Side Panel' : 'Workspace Tab'}
              </Button>
              <Button
                size="sm"
                variant={settings.preferredSurface === 'dashboard' ? 'primary' : 'secondary'}
                onClick={() => void open('OPEN_DASHBOARD')}
              >
                Dashboard
              </Button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
