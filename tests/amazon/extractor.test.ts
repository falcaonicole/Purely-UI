// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  extractAmazonProduct,
  parseAmazonImportantInformation,
} from '@/lib/extractors/amazon';
import { toAmazonFlatJson } from '@/services/amazonService';

const TEST_URL = 'https://www.amazon.in/dp/B00U7GDO14';

describe('extractAmazonProduct', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.title = '';
  });

  it('extracts product title, expands collapsible sections & tabs, parses Item Details & Measurements, and extracts multi-paragraph Important Information', async () => {
    document.body.innerHTML = `
      <header id="navbar"><h1>Amazon.in</h1></header>
      <main id="dp-container">
        <div id="title_feature_div">
          <h1 id="title">
            <span id="productTitle">
              MAGGI 2-Minute Instant Noodles 420g
            </span>
          </h1>
        </div>

        <div id="productOverview_feature_div">
          <table>
            <tbody>
              <tr><td><span>Brand</span></td><td><span>MAGGI</span></td></tr>
              <tr><td><span>Flavour</span></td><td><span>Masala</span></td></tr>
            </tbody>
          </table>
        </div>

        <div id="prodDetails">
          <div class="a-expander-container a-expander-section-container">
            <a id="top-highlights-toggle" aria-expanded="false" role="button"
               data-action="a-expander-toggle"
               class="a-expander-header a-declarative a-expander-section-header">
              <i class="a-icon a-icon-section-expand"></i>
              <span class="a-expander-prompt">Top highlights</span>
            </a>
            <div id="top-highlights-content" class="a-expander-content" style="display: none;"></div>
          </div>

          <ul class="a-tabs" role="tablist">
            <li role="tab" id="tab-measurements" aria-selected="false">Measurements</li>
          </ul>
          <div id="measurements" style="display: none;">
            <table>
              <tbody>
                <tr><th>Item Weight</th><td>420 Grams</td></tr>
                <tr><th>Net Quantity</th><td>420.0 gram</td></tr>
              </tbody>
            </table>
          </div>

          <div id="detailBullets_feature_div">
            <ul>
              <li>
                <span class="a-list-item">
                  <span class="a-text-bold">Manufacturer &rlm; : &lrm; </span>
                  <span>Nestle India Ltd</span>
                </span>
              </li>
              <li>
                <span class="a-list-item">
                  <span class="a-text-bold">ASIN &#x200F; : &#x200E; </span>B00U7GDO14
                </span>
              </li>
            </ul>
          </div>
        </div>

        <div id="important-information">
          <h2>Important information</h2>
          <div class="a-section content">
            <h4>Ingredients:</h4>
            <p>NOODLES: Refined wheat flour (Maida), Palm oil, Iodised salt.</p>
          </div>
          <div class="a-section content">
            <h4>Directions:</h4>
            <p>Step 1: Break the noodle cake into 4 parts.</p>
            <p>Step 2: Cook in 210 ml boiling water with Tastemaker for 2 minutes.</p>
          </div>
          <div class="a-section content">
            <h4>Legal Disclaimer:</h4>
            <p>Actual product packaging and materials may contain more information.</p>
          </div>
        </div>
      </main>
    `;

    const toggle = document.getElementById('top-highlights-toggle')!;
    const highlightsContent = document.getElementById('top-highlights-content')!;
    toggle.addEventListener('click', () => {
      setTimeout(() => {
        toggle.setAttribute('aria-expanded', 'true');
        highlightsContent.style.display = 'block';
        highlightsContent.innerHTML = `
          <table>
            <tbody>
              <tr><th>Diet Type</th><td>Vegetarian</td></tr>
              <tr><th>Item Form</th><td>Noodles</td></tr>
            </tbody>
          </table>
        `;
      }, 15);
    });

    const measurementsTab = document.getElementById('tab-measurements')!;
    const measurementsPanel = document.getElementById('measurements')!;
    measurementsTab.addEventListener('click', () => {
      setTimeout(() => {
        measurementsTab.setAttribute('aria-selected', 'true');
        measurementsPanel.style.display = 'block';
      }, 10);
    });

    const result = await extractAmazonProduct({
      url: TEST_URL,
      root: document.body,
      timeoutMs: 1000,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.productId).toBe('B00U7GDO14');
      expect(result.data.productTitle).toBe('MAGGI 2-Minute Instant Noodles 420g');
      expect(result.meta.expandedSections).toBeGreaterThanOrEqual(2);

      expect(result.data.itemDetails).toEqual({
        Brand: 'MAGGI',
        Flavour: 'Masala',
        'Item Weight': '420 Grams',
        'Net Quantity': '420.0 gram',
        Manufacturer: 'Nestle India Ltd',
        ASIN: 'B00U7GDO14',
        'Diet Type': 'Vegetarian',
        'Item Form': 'Noodles',
      });

      expect(result.data.importantInformation).toEqual({
        Ingredients: 'NOODLES: Refined wheat flour (Maida), Palm oil, Iodised salt.',
        Directions:
          'Step 1: Break the noodle cake into 4 parts.\nStep 2: Cook in 210 ml boiling water with Tastemaker for 2 minutes.',
        'Legal Disclaimer':
          'Actual product packaging and materials may contain more information.',
      });

      expect(result.data.attributes).toEqual({
        ...result.data.itemDetails,
        ...result.data.importantInformation,
      });

      // Verify flat JSON structure (productName + all fields, no attributes key)
      const flatJson = JSON.parse(JSON.stringify(toAmazonFlatJson(result.data)));
      expect(flatJson).not.toHaveProperty('attributes');
      expect(flatJson.productName).toBe('MAGGI 2-Minute Instant Noodles 420g');
      expect(flatJson.Brand).toBe('MAGGI');
      expect(flatJson.Directions).toContain('Step 2:');
    }
  });

  it('handles sequential headings and empty blocks in #important-information gracefully', () => {
    const container = document.createElement('div');
    container.id = 'important-information';
    container.innerHTML = `
      <h2>Important information</h2>
      <div class="a-section content">
        <h4>Safety Information:</h4>
        <p>Keep in a cool dry place.</p>
        <h4>Empty Section:</h4>
        <p>   </p>
        <h4>Directions:</h4>
        <p>Boil water.</p>
        <p>Stir well.</p>
      </div>
    `;

    const parsed = parseAmazonImportantInformation(container);
    expect(parsed.attributes).toEqual({
      'Safety Information': 'Keep in a cool dry place.',
      Directions: 'Boil water.\nStir well.',
    });
    expect(parsed.warnings).toHaveLength(1);
  });

  it('returns INVALID_URL for non-Amazon India product URLs', async () => {
    const result = await extractAmazonProduct({
      url: 'https://www.amazon.in/s?k=noodles',
      root: document.body,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_URL');
    }
  });

  it('returns TITLE_NOT_FOUND when product title is absent', async () => {
    document.body.innerHTML = '<main><div id="prodDetails"></div></main>';

    const result = await extractAmazonProduct({
      url: TEST_URL,
      root: document.body,
      timeoutMs: 40,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('TITLE_NOT_FOUND');
    }
  });

  it('returns NO_DETAILS_FOUND when title exists but no details or important info are present', async () => {
    document.body.innerHTML = `
      <main>
        <div id="title_feature_div">
          <h1 id="title"><span id="productTitle">MAGGI Noodles</span></h1>
        </div>
      </main>
    `;

    const result = await extractAmazonProduct({
      url: TEST_URL,
      root: document.body,
      timeoutMs: 40,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('NO_DETAILS_FOUND');
    }
  });
});
