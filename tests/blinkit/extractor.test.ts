// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { extractBlinkitProduct, parseBlinkitDetailsContainer } from '@/lib/extractors/blinkit';
import { toBlinkitFlatJson } from '@/services/blinkitService';

const SAMPLE_URL = 'https://blinkit.com/prn/crispy-potato-chips/prid/445566';

describe('extractBlinkitProduct', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('expands collapsed "View more details", waits for async DOM render, and extracts Title -> Value pairs', async () => {
    document.body.innerHTML = `
      <main>
        <h1>Crispy Potato Chips</h1>
        <section id="details-section">
          <h2>Product Details</h2>
          <div id="details-list">
            <div><div>Type</div><div>Chips</div></div>
          </div>
          <button id="toggle-btn" type="button" aria-expanded="false">View more details</button>
        </section>
      </main>
    `;

    const toggleBtn = document.getElementById('toggle-btn')!;
    const detailsList = document.getElementById('details-list')!;

    toggleBtn.addEventListener('click', () => {
      // Simulate async React render after clicking "View more details"
      setTimeout(() => {
        toggleBtn.textContent = 'View less details';
        toggleBtn.setAttribute('aria-expanded', 'true');
        detailsList.innerHTML = `
          <div><div>Type</div><div>Chips</div></div>
          <div><div>Protein</div><div>20g</div></div>
          <div><div>Ingredients</div><div>Oil, Sugar</div></div>
          <div><div>Unit</div><div>50g</div></div>
        `;
      }, 15);
    });

    const result = await extractBlinkitProduct({
      url: SAMPLE_URL,
      root: document.body,
      timeoutMs: 1000,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.meta.expandedSection).toBe(true);
      expect(result.meta.alreadyExpanded).toBe(false);
      expect(result.data.productId).toBe('445566');
      expect(result.data.productSlug).toBe('crispy-potato-chips');
      expect(result.data.productTitle).toBe('Crispy Potato Chips');
      expect(result.data.attributes).toEqual({
        Type: 'Chips',
        Protein: '20g',
        Ingredients: 'Oil, Sugar',
        Unit: '50g',
      });
      // Ensure clean JSON serialization for FastAPI ingestion
      const roundTripped = JSON.parse(JSON.stringify(result.data));
      expect(roundTripped.attributes).toEqual({
        Type: 'Chips',
        Protein: '20g',
        Ingredients: 'Oil, Sugar',
        Unit: '50g',
      });
    }
  });

  it('extracts already-expanded sections without collapsing them', async () => {
    document.body.innerHTML = `
      <section>
        <button id="toggle-btn" type="button" aria-expanded="true">View less details</button>
        <div>
          <dl>
            <dt>Type</dt><dd>Chips</dd>
            <dt>Unit</dt><dd>50g</dd>
          </dl>
        </div>
      </section>
    `;

    let clicked = false;
    document.getElementById('toggle-btn')?.addEventListener('click', () => {
      clicked = true;
    });

    const result = await extractBlinkitProduct({
      url: SAMPLE_URL,
      root: document.body,
      timeoutMs: 200,
    });

    expect(clicked).toBe(false);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.meta.alreadyExpanded).toBe(true);
      expect(result.data.attributes).toEqual({
        Type: 'Chips',
        Unit: '50g',
      });
    }
  });

  it('extracts productName from Blinkit tw-font-extrabold outerHTML without h1 and ignores chrome/recommendations', async () => {
    document.body.innerHTML = `
      <header>
        <h1>Blinkit</h1>
      </header>
      <main>
        <div role="button" data-pf="reset"><div class="tw-text-500 tw-font-extrabold">8 minutes</div></div>
        <div class="tw-flex tw-w-full tw-gap-20 tw-align-top" tabindex="0" role="button" data-pf="reset" style="padding: 10px 12px 0px; background-color: rgb(255, 255, 255); border-top-right-radius: 12px;"><div class="tw-flex tw-flex-1 tw-flex-col tw-gap-2 tw-self-center" data-pf="reset"><div class="tw-text-500 tw-font-extrabold tw-line-clamp-50" data-pf="reset" style="color: var(--colors-black-700);">Slurrp Farm Chocolate Pancake Mix</div></div></div>
        <section id="details-section">
          <h2>Product Details</h2>
          <div id="details-rows">
            <div><div>Type</div><div>Pancake Mix</div></div>
            <div><div>Weight</div><div>150 g</div></div>
          </div>
          <button type="button" aria-expanded="true">View less details</button>
        </section>
        <section>
          <h2>Similar Products</h2>
          <div role="button" data-pf="reset">
            <div class="tw-text-500 tw-font-extrabold tw-line-clamp-50" data-pf="reset">Other Brand Pancake Mix</div>
          </div>
        </section>
      </main>
    `;

    const result = await extractBlinkitProduct({
      url: 'https://blinkit.com/prn/slurrp-farm-chocolate-pancake-mix/prid/556677',
      root: document.body,
      timeoutMs: 300,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.productName).toBe('Slurrp Farm Chocolate Pancake Mix');
      expect(result.data.productTitle).toBe('Slurrp Farm Chocolate Pancake Mix');
      expect(toBlinkitFlatJson(result.data)).toEqual({
        productName: 'Slurrp Farm Chocolate Pancake Mix',
        Type: 'Pancake Mix',
        Weight: '150 g',
      });
    }
  });

  it('extracts productName paired with a Veg dietary icon sibling', async () => {
    document.body.innerHTML = `
      <main>
        <div style="width: 100%; display: flex; align-items: flex-start; gap: 8px; padding-right: 12px;">
          <div style="flex: 1 1 0%; min-width: 0px;">
            <div data-pf="reset">
              <div class="tw-flex tw-w-full tw-gap-20 tw-align-top" tabindex="0" role="button" data-pf="reset">
                <div class="tw-flex tw-flex-1 tw-flex-col tw-gap-2 tw-self-center" data-pf="reset">
                  <div class="tw-text-500 tw-font-extrabold tw-line-clamp-50" data-pf="reset">Bingo Mad Angles Achaari Masti Crisps / Chips</div>
                </div>
              </div>
            </div>
          </div>
          <span role="img" aria-label="Veg" title="Veg"><span class="icon-food-icon tw-inline-flex" role="img" data-pf="reset"></span></span>
        </div>
        <section>
          <div><div>Flavour</div><div>Achaari Masti</div></div>
          <button type="button" aria-expanded="true">View less details</button>
        </section>
      </main>
    `;

    const result = await extractBlinkitProduct({
      url: 'https://blinkit.com/prn/bingo-mad-angles-achaari-masti/prid/998877',
      root: document.body,
      timeoutMs: 300,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.productName).toBe('Bingo Mad Angles Achaari Masti Crisps / Chips');
      expect(result.data.attributes).toEqual({ Flavour: 'Achaari Masti' });
    }
  });

  it('handles duplicate titles and missing fields gracefully', () => {
    const container = document.createElement('div');
    container.innerHTML = `
      <div><span>Type:</span><span>Chips</span></div>
      <div><span>Type</span><span>Chips</span></div>
      <div><span>Seller</span><span>Blinkit Retail</span></div>
      <div><span>Seller</span><span>SuperMart</span></div>
      <div><span>Empty Value</span><span>   </span></div>
      <div><span></span><span>Orphan Value</span></div>
    `;

    const suffixResult = parseBlinkitDetailsContainer(container, { duplicateStrategy: 'suffix' });
    expect(suffixResult.attributes).toEqual({
      Type: 'Chips',
      Seller: 'Blinkit Retail',
      'Seller (2)': 'SuperMart',
    });
    expect(suffixResult.warnings.length).toBeGreaterThanOrEqual(3);

    const joinResult = parseBlinkitDetailsContainer(container, { duplicateStrategy: 'join' });
    expect(joinResult.attributes.Seller).toBe('Blinkit Retail; SuperMart');
  });

  it('returns INVALID_URL for non-Blinkit product pages', async () => {
    const result = await extractBlinkitProduct({
      url: 'https://blinkit.com/cn/chips/cid/12',
      root: document.body,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_URL');
    }
  });

  it('returns SECTION_NOT_FOUND when "View more details" is absent', async () => {
    document.body.innerHTML = '<div><h1>Chips</h1><p>Price: ₹20</p></div>';

    const result = await extractBlinkitProduct({
      url: SAMPLE_URL,
      root: document.body,
      timeoutMs: 40,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('SECTION_NOT_FOUND');
    }
  });

  it('returns EXPANSION_TIMEOUT when clicking trigger renders no details before timeout', async () => {
    document.body.innerHTML = '<section><button type="button">View more details</button></section>';

    const result = await extractBlinkitProduct({
      url: SAMPLE_URL,
      root: document.body,
      timeoutMs: 40,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('EXPANSION_TIMEOUT');
    }
  });
});
