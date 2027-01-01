import { useEffect, useState, useRef } from 'react';
import { analysisStorage } from '@/lib/storage';
import type { TabAnalysis } from '@/schemas/analysis';
import type { PageItem } from '@/schemas/workspace';
import { watchStoredValue } from './watchStoredValue';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';
import { ProductAnalysis } from '@/components/ProductAnalysis';

// Reports follow the lifetime of the originating tab. Never resubmit a saved page.
export function useWorkspaceReport(items: PageItem[]) {
  const [entries, setEntries] = useState<TabAnalysis[]>([]);
  const [selected, setSelected] = useState<string>();
  const previous = useRef<{ id: string; scroll: number } | null>(null);
  useEffect(() => {
    if (selected || !previous.current) return;
    document.getElementById(previous.current.id)?.focus({ preventScroll: true });
    window.scrollTo(0, previous.current.scroll);
    previous.current = null;
  }, [selected]);
  const [error, setError] = useState(false);
  useEffect(
    () =>
      watchStoredValue(
        analysisStorage,
        (value) => {
          setEntries(value);
          setError(false);
        },
        () => setError(true),
      ),
    [],
  );
  function match(item: PageItem) {
    const product = item.product;
    if (!product) return;
    const entry = entries.findLast(
      (e) => e.marketplace === product.marketplace && e.productId === product.productId,
    );
    if (entry && (entry.state.status === 'complete' || entry.state.status === 'partial'))
      return { report: entry.state, runId: entry.runId };
  }
  const item = items.find((item) => item.id === selected);
  const current = item && match(item);
  const close = () => {
    previous.current = null;
    setSelected(undefined);
  };
  return {
    error: error ? 'Could not read product reports.' : null,
    close,
    action: (item: PageItem) =>
      match(item) && (
        <Button
          size="sm"
          className="report-link"
          id={'view-' + item.id}
          aria-label={'View analysis for ' + item.title}
          onClick={(event) => {
            previous.current = { id: event.currentTarget.id, scroll: window.scrollY };
            setSelected(item.id);
            window.scrollTo(0, 0);
          }}
        >
          <Icon name="report" size={16} />
          View analysis
        </Button>
      ),
    view: selected && (
      <div className="stack-md">
        <Button autoFocus size="sm" className="report-back" onClick={() => setSelected(undefined)}>
          <Icon name="back" size={16} />
          Back to library
        </Button>
        {current && item ? (
          <ProductAnalysis
            key={current.runId}
            report={current.report}
            fallbackName={item.title}
            fields={item.product?.fields}
          />
        ) : (
          <p role="status">
            This analysis is no longer available. Reopen the product page to check its status.
          </p>
        )}
      </div>
    ),
  };
}
