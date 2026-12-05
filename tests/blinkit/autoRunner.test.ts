// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BlinkitAutoExtractor } from '@/lib/extractors/blinkit/autoRunner';
import type { BlinkitExtractionResult } from '@/schemas/blinkit';

const URL_A = 'https://blinkit.com/prn/classic-chips/prid/101';
const URL_B = 'https://blinkit.com/prn/almond-milk/prid/202';

describe('BlinkitAutoExtractor', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('automatically extracts Blinkit product details on load and deduplicates same product', async () => {
    document.body.innerHTML = `
      <main>
        <h1>Classic Chips</h1>
        <section>
          <div><div>Type</div><div>Chips</div></div>
          <button type="button" aria-expanded="true">View less details</button>
        </section>
      </main>
    `;

    const onResult = vi.fn();
    const runner = new BlinkitAutoExtractor({ timeoutMs: 300, onResult });

    const first = await runner.handleUrlChange(URL_A);
    expect(first?.ok).toBe(true);
    expect(onResult).toHaveBeenCalledTimes(1);

    // Same product URL should be skipped automatically
    const duplicate = await runner.handleUrlChange(`${URL_A}#details`);
    expect(duplicate).toBeNull();
    expect(onResult).toHaveBeenCalledTimes(1);

    // Navigating away and back resets dedupe and extracts again
    await runner.handleUrlChange('https://blinkit.com/cn/snacks/cid/1');
    const second = await runner.handleUrlChange(URL_A);
    expect(second?.ok).toBe(true);
    expect(onResult).toHaveBeenCalledTimes(2);
  });

  it('aborts stale in-flight extraction when navigating to another product', async () => {
    document.body.innerHTML = '<main><h1>Product A</h1></main>';

    const onResult = vi.fn();
    const mockExtractor = vi.fn(
      ({ url, signal }: { url?: string; signal?: AbortSignal }) =>
        new Promise<BlinkitExtractionResult>((resolve) => {
          const delay = url === URL_A ? 80 : 10;
          const timer = setTimeout(() => {
            resolve({
              ok: true,
              data: {
                productId: url === URL_A ? '101' : '202',
                productSlug: url === URL_A ? 'classic-chips' : 'almond-milk',
                url: url!,
                attributes: { Type: url === URL_A ? 'Chips' : 'Milk' },
                extractedAt: new Date().toISOString(),
              },
              warnings: [],
              meta: {
                expandedSection: false,
                alreadyExpanded: true,
                durationMs: delay,
                pairCount: 1,
              },
            });
          }, delay);

          signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            resolve({
              ok: false,
              error: { code: 'EXTRACTION_FAILED', message: 'Aborted' },
              warnings: [],
            });
          });
        }),
    );

    const runner = new BlinkitAutoExtractor({
      timeoutMs: 300,
      extractor: mockExtractor,
      onResult,
    });

    const p1 = runner.handleUrlChange(URL_A);

    // Immediately navigate via SPA to Product B and swap DOM
    document.body.innerHTML = '<main><h1>Product B</h1></main>';
    const p2 = runner.handleUrlChange(URL_B, URL_A);

    const [res1, res2] = await Promise.all([p1, p2]);
    expect(res1).toBeNull();
    expect(res2?.ok).toBe(true);
    expect(onResult).toHaveBeenCalledTimes(1);
    if (res2?.ok) {
      expect(res2.data.productId).toBe('202');
      expect(res2.data.attributes).toEqual({ Type: 'Milk' });
    }
  });
});
