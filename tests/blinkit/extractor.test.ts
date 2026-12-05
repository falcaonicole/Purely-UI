// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { extractBlinkitProduct, parseBlinkitDetailsContainer } from '@/lib/extractors/blinkit';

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
