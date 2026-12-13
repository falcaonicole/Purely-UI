// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AmazonAutoExtractor } from '@/lib/extractors/amazon/autoRunner';
import type { AmazonExtractionResult } from '@/schemas/amazon';

const URL_A = 'https://www.amazon.in/dp/B00U7GDO14';
const URL_B = 'https://www.amazon.in/maggi-pack/dp/B08XYZ1234/';

describe('AmazonAutoExtractor', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('automatically extracts Amazon product details and deduplicates same ASIN', async () => {
    document.body.innerHTML = `
      <main>
        <div id="title_feature_div"><h1 id="title"><span id="productTitle">MAGGI Noodles</span></h1></div>
        <div id="important-information">
          <div class="a-section"><h4>Ingredients:</h4><p>Wheat flour</p></div>
        </div>
      </main>
    `;

    const onResult = vi.fn();
    const runner = new AmazonAutoExtractor({ timeoutMs: 300, onResult });

    const first = await runner.handleUrlChange(URL_A);
    expect(first?.ok).toBe(true);
    expect(onResult).toHaveBeenCalledTimes(1);

    const duplicate = await runner.handleUrlChange(`${URL_A}#important-information`);
    expect(duplicate).toBeNull();
    expect(onResult).toHaveBeenCalledTimes(1);

    await runner.handleUrlChange('https://www.amazon.in/s?k=maggi');
    const second = await runner.handleUrlChange(URL_A);
    expect(second?.ok).toBe(true);
    expect(onResult).toHaveBeenCalledTimes(2);
  });

  it('aborts stale in-flight extraction when switching ASINs', async () => {
    document.body.innerHTML = '<main><h1 id="title"><span id="productTitle">Item A</span></h1></main>';

    const onResult = vi.fn();
    const mockExtractor = vi.fn(
      ({ url, signal }: { url?: string; signal?: AbortSignal }) =>
        new Promise<AmazonExtractionResult>((resolve) => {
          const isA = url === URL_A;
          const delay = isA ? 80 : 10;
          const timer = setTimeout(() => {
            resolve({
              ok: true,
              data: {
                productId: isA ? 'B00U7GDO14' : 'B08XYZ1234',
                productSlug: isA ? 'b00u7gdo14' : 'maggi-pack',
                url: url!,
                productTitle: isA ? 'Item A' : 'Item B',
                itemDetails: { Brand: 'MAGGI' },
                importantInformation: {},
                attributes: { Brand: 'MAGGI' },
                extractedAt: new Date().toISOString(),
              },
              warnings: [],
              meta: {
                expandedSections: 0,
                durationMs: delay,
                pairCount: 1,
                itemDetailsCount: 1,
                importantInfoCount: 0,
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

    const runner = new AmazonAutoExtractor({
      timeoutMs: 300,
      extractor: mockExtractor,
      onResult,
    });

    const p1 = runner.handleUrlChange(URL_A);
    document.body.innerHTML = '<main><h1 id="title"><span id="productTitle">Item B</span></h1></main>';
    const p2 = runner.handleUrlChange(URL_B, URL_A);

    const [res1, res2] = await Promise.all([p1, p2]);
    expect(res1).toBeNull();
    expect(res2?.ok).toBe(true);
    expect(onResult).toHaveBeenCalledTimes(1);
    if (res2?.ok) {
      expect(res2.data.productId).toBe('B08XYZ1234');
      expect(res2.data.productTitle).toBe('Item B');
    }
  });
});
