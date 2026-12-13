// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZeptoAutoExtractor } from '@/lib/extractors/zepto/autoRunner';
import type { ZeptoExtractionResult } from '@/schemas/zepto';

const UUID_A = '28239b4b-a028-4ccb-b8dd-62de1006b208';
const UUID_B = '9f1c2d3e-4a5b-4c6d-8e9f-0123456789ab';
const URL_A = `https://www.zepto.com/pn/bingo-mad-angles/pvid/${UUID_A}`;
const URL_B = `https://www.zepto.com/pn/amul-milk/pvid/${UUID_B}`;

describe('ZeptoAutoExtractor', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('automatically extracts Zepto product details and deduplicates same product', async () => {
    document.body.innerHTML = `
      <main>
        <h1>Bingo! Mad Angles</h1>
        <section>
          <h2>Highlights</h2>
          <div><div>Brand</div><div>Bingo!</div></div>
        </section>
      </main>
    `;

    const onResult = vi.fn();
    const runner = new ZeptoAutoExtractor({ timeoutMs: 300, onResult });

    const first = await runner.handleUrlChange(URL_A);
    expect(first?.ok).toBe(true);
    expect(onResult).toHaveBeenCalledTimes(1);

    const duplicate = await runner.handleUrlChange(`${URL_A}#highlights`);
    expect(duplicate).toBeNull();
    expect(onResult).toHaveBeenCalledTimes(1);

    await runner.handleUrlChange('https://www.zepto.com/cn/snacks/cid/1');
    const second = await runner.handleUrlChange(URL_A);
    expect(second?.ok).toBe(true);
    expect(onResult).toHaveBeenCalledTimes(2);
  });

  it('aborts stale in-flight extraction when navigating to another Zepto product', async () => {
    document.body.innerHTML = '<main><h1>Product A</h1></main>';

    const onResult = vi.fn();
    const mockExtractor = vi.fn(
      ({ url, signal }: { url?: string; signal?: AbortSignal }) =>
        new Promise<ZeptoExtractionResult>((resolve) => {
          const isA = url === URL_A;
          const delay = isA ? 80 : 10;
          const timer = setTimeout(() => {
            resolve({
              ok: true,
              data: {
                productId: isA ? UUID_A : UUID_B,
                productSlug: isA ? 'bingo-mad-angles' : 'amul-milk',
                url: url!,
                productTitle: isA ? 'Bingo! Mad Angles' : 'Amul Milk',
                highlights: { Brand: isA ? 'Bingo!' : 'Amul' },
                information: {},
                attributes: { Brand: isA ? 'Bingo!' : 'Amul' },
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

    const runner = new ZeptoAutoExtractor({
      timeoutMs: 300,
      extractor: mockExtractor,
      onResult,
    });

    const p1 = runner.handleUrlChange(URL_A);
    document.body.innerHTML = '<main><h1>Amul Milk</h1></main>';
    const p2 = runner.handleUrlChange(URL_B, URL_A);

    const [res1, res2] = await Promise.all([p1, p2]);
    expect(res1).toBeNull();
    expect(res2?.ok).toBe(true);
    expect(onResult).toHaveBeenCalledTimes(1);
    if (res2?.ok) {
      expect(res2.data.productId).toBe(UUID_B);
      expect(res2.data.productTitle).toBe('Amul Milk');
      expect(res2.data.attributes).toEqual({ Brand: 'Amul' });
    }
  });
});
