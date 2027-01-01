// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { extractZeptoProduct, parseZeptoHighlightsContainer } from '@/lib/extractors/zepto';
import { listPageItems } from '@/services/workspaceService';
import {
  getStoredZeptoProduct,
  recordExtractedZeptoProduct,
  toZeptoFlatJson,
} from '@/services/zeptoService';

const SAMPLE_URL =
  'https://www.zepto.com/pn/bingo-mad-angles-achaari-masti-crisps-crunchy-tasty/pvid/28239b4b-a028-4ccb-b8dd-62de1006b208';

describe('extractZeptoProduct', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.title = '';
  });

  it('extracts product title from <h1> and all key-value pairs under Highlights without leaking sibling sections', async () => {
    document.body.innerHTML = `
      <header>
        <h1>Zepto Store</h1>
      </header>
      <main>
        <div id="product-title-block">
          <h1>  Bingo! Mad Angles Achaari Masti Crisps  </h1>
          <div><span>₹20</span></div>
        </div>
        <div id="details-wrapper">
          <section>
            <h2>Highlights</h2>
            <div>
              <div><div>Brand</div><div>Bingo!</div></div>
              <div><div>Product Type</div><div><span>Crisps</span></div></div>
              <div><div>Dietary Preference</div><div>Vegetarian</div></div>
              <div><div>Flavour</div><div>Achaari Masti</div></div>
              <div>
                <div>Key Features</div>
                <div><ul><li>Crunchy</li><li>Tangy pickle spice</li></ul></div>
              </div>
              <div><div>Weight</div><div>60 g</div></div>
              <div><div>Packaging Type</div><div>Pouch</div></div>
              <div><div>Unit</div><div>60 g</div></div>
            </div>
          </section>
          <section>
            <h2>Information</h2>
            <div>
              <div><div>Manufacturer</div><div>ITC Limited</div></div>
              <div><div>Shelf Life</div><div>6 months</div></div>
            </div>
          </section>
        </div>
      </main>
    `;

    const result = await extractZeptoProduct({
      url: SAMPLE_URL,
      root: document.body,
      timeoutMs: 500,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.productId).toBe('28239b4b-a028-4ccb-b8dd-62de1006b208');
      expect(result.data.productSlug).toBe('bingo-mad-angles-achaari-masti-crisps-crunchy-tasty');
      expect(result.data.productTitle).toBe('Bingo! Mad Angles Achaari Masti Crisps');
      expect(result.data.highlights).toEqual({
        Brand: 'Bingo!',
        'Product Type': 'Crisps',
        'Dietary Preference': 'Vegetarian',
        Flavour: 'Achaari Masti',
        'Key Features': 'Crunchy, Tangy pickle spice',
        Weight: '60 g',
        'Packaging Type': 'Pouch',
        Unit: '60 g',
      });
      expect(result.data.information).toEqual({
        Manufacturer: 'ITC Limited',
        'Shelf Life': '6 months',
      });
      expect(result.data.attributes).toEqual({
        ...result.data.highlights,
        ...result.data.information,
      });

      // Verify clean JSON serialization
      const roundTripped = JSON.parse(JSON.stringify(result.data));
      expect(roundTripped.productTitle).toBe('Bingo! Mad Angles Achaari Masti Crisps');
      expect(roundTripped.highlights.Brand).toBe('Bingo!');
      expect(roundTripped.information['Shelf Life']).toBe('6 months');
    }
  });

  it('extracts Product Title, all 15 Highlights fields (including nutrition information), and all 9 Information fields from real Zepto DOM', async () => {
    document.body.innerHTML = `
      <div class="relative flex flex-col GHZYvG_desktop-layout__features-section">
        <div class="relative GHZYvG_desktop-layout__features-wrapper pt-4" id="product-features-wrapper">
          <div>
            <div class="UAihQa_product-information" data-testid="pdp-product-info">
              <div class="flex items-center justify-between UAihQa_product-information__title-section">
                <h1 class="cp62rX c9OiKy c7CsPX">Kinder Joy Pink | Chocolate | Assorted</h1>
              </div>
            </div>
          </div>
          <div>
            <div class="GHZYvG_desktop-layout__spacing-top-6">
              <div>
                <div class="" id="productHighlights">
                  <div class="_5p_v_q_highlights-and-information">
                    <h2 class="_5p_v_q_highlights-and-information__title">Highlights</h2>
                    <div class="_5p_v_q_highlights-and-information__content">
                      <div class="flex flex-col _5p_v_q_highlights-and-information__list">
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>brand</h3></div><div class="w-1/2"><p><span>Kinder Joy</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>product type</h3></div><div class="w-1/2"><p><span>Chocolate Confectioner</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>dietary preference</h3></div><div class="w-1/2"><p><span>Veg</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>flavour</h3></div><div class="w-1/2"><p><span>Chocolate</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>key features</h3></div><div class="w-1/2"><p><span>A delicious treat for your little ones. With the goodness of milk solids. Crisp wafer balls enveloped in luscious cream. Smooth, crunchy, and chocolatey delight</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>weight</h3></div><div class="w-1/2"><p><span>20 g</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>packaging type</h3></div><div class="w-1/2"><p><span>Box</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>unit</h3></div><div class="w-1/2"><p><span>1 pack (20 g)</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>ingredients</h3></div><div class="w-1/2"><p><span>Sugar, Palmolein, Skimmed Cow Milk Powder, Palm Oil, Low Fat Cocoa Powder, Refined Wheat Flour, Refined Salseed Fat, Wheat Starch, Powdered Barley Malt Extract, Emulsifier (Lecithin - Ins 322), Whey Protein Concentrate, Sunflowerseed Oil, Raising Agents (Ins 503Ii, Ins 500Ii), Nature-Identical Flavouring Substances, and Lodized Salt</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>allergen information</h3></div><div class="w-1/2"><p><span>Contains: Barley, Milk, Soy, Wheat</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>fssai license</h3></div><div class="w-1/2"><p><span>10013022002189</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>nutrition information</h3></div><div class="w-1/2"><p><span>Energy (kcal) 550.0 (RDA 6.0%), Protein (g) 8.2 (RDA 3.0%), Carbohydrates (g) 56.5, Total Sugars (g) 51.0, Added Sugars (g) 39.5 (RDA 16.0%), Total Fat (g) 32.0 (RDA 10.0%), Trans Fat (g) 0.3 (RDA 5.0%), Saturated Fat (g) 15.4 (RDA 14.0%), Cholesterol (mg) 4.0, Sodium (mg) 125.0 (RDA 1.0%)</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>storage instruction</h3></div><div class="w-1/2"><p><span>Store in a cool, hygienic and dry place</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>item included</h3></div><div class="w-1/2"><p><span>1 x Kinder Joy</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>speciality</h3></div><div class="w-1/2"><p><span>Vegetarian</span></p></div></div>
                      </div>
                    </div>
                  </div>
                </div>
                <div class="mt-6" id="productInformationL4">
                  <div class="_5p_v_q_highlights-and-information">
                    <h2 class="_5p_v_q_highlights-and-information__title">Information</h2>
                    <div class="_5p_v_q_highlights-and-information__content">
                      <div class="flex flex-col _5p_v_q_highlights-and-information__list">
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>disclaimer</h3></div><div class="w-1/2"><p><span>All images are for representational purposes only. It is advised that you read the batch and manufacturing details, directions for use, allergen information, health and nutritional claims (wherever applicable), and other details mentioned on the label before consuming the product. For combo items, individual prices can be viewed on the page.</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>customer care details</h3></div><div class="w-1/2"><p><span>In case of any issue, contact us<br></span><span>E-mail address: support@zeptonow.com</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>Seller Name</h3></div><div class="w-1/2"><p><span>Commodum Groceries Private Limited</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>Seller Address</h3></div><div class="w-1/2"><p><span>Fourth Floor, Unit No. 442, JMD Megapolis, Village Tikri, Tehsil Badshahpur Sohna Road, Sector 48, Gurgaon, Gurgaon, Gurgaon- 122018, Haryana, India.</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>Seller License No.</h3></div><div class="w-1/2"><p><span>12822999000310</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>Manufacturer or Marketer Name</h3></div><div class="w-1/2"><p><span>Ferrero Ind</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>Manufacturer or Marketer Address</h3></div><div class="w-1/2"><p><span>Ferrero Ind</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>Country of Origin</h3></div><div class="w-1/2"><p><span>India</span></p></div></div>
                        <div class="flex items-start _5p_v_q_highlights-and-information__item"><div class="w-1/2 capitalize"><h3>Shelf Life</h3></div><div class="w-1/2"><p><span>7 months</span></p></div></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const result = await extractZeptoProduct({
      url: 'https://www.zepto.com/pn/kinder-joy-pink-chocolate-assorted/pvid/635d89ea-5075-4dc9-bc5a-79f3bb9a2340',
      root: document.body,
      timeoutMs: 500,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.productTitle).toBe('Kinder Joy Pink | Chocolate | Assorted');
      expect(Object.keys(result.data.highlights)).toHaveLength(15);
      expect(result.data.highlights['brand']).toBe('Kinder Joy');
      expect(result.data.highlights['nutrition information']).toContain('Energy (kcal) 550.0');
      expect(result.data.highlights['speciality']).toBe('Vegetarian');

      expect(Object.keys(result.data.information)).toHaveLength(9);
      expect(result.data.information['customer care details']).toBe(
        'In case of any issue, contact us E-mail address: support@zeptonow.com',
      );
      expect(result.data.information['Seller Name']).toBe('Commodum Groceries Private Limited');
      expect(result.data.information['Country of Origin']).toBe('India');
      expect(result.data.information['Shelf Life']).toBe('7 months');

      expect(Object.keys(result.data.attributes)).toHaveLength(24);

      const flatJson = toZeptoFlatJson(result.data);
      expect(flatJson.productName).toBe('Kinder Joy Pink | Chocolate | Assorted');
      expect(flatJson['brand']).toBe('Kinder Joy');
      expect(flatJson['Seller Name']).toBe('Commodum Groceries Private Limited');
      expect('highlights' in flatJson).toBe(false);
      expect('information' in flatJson).toBe(false);
      expect(Object.keys(flatJson)).toHaveLength(25);

      // The real label used to exceed the 2,000-character notes limit.
      expect(JSON.stringify(flatJson, null, 2).length).toBeGreaterThan(2000);
      await recordExtractedZeptoProduct(result);
      expect(await getStoredZeptoProduct(result.data.productId)).toEqual(result.data);
      const saved = (await listPageItems()).find((item) => item.url === result.data.url);
      expect(saved?.product?.fields).toEqual(flatJson);
      expect(saved?.notes).toBe('');
    }
  });

  it('waits via MutationObserver for dynamically rendered Highlights and expands collapsed toggle if present', async () => {
    document.body.innerHTML = `<main><div id="mount"></div></main>`;

    setTimeout(() => {
      const mount = document.getElementById('mount')!;
      mount.innerHTML = `
        <h1>Amul Taaza Toned Milk</h1>
        <section>
          <div>
            <h2>Highlights</h2>
            <button id="see-more-btn" type="button" aria-expanded="false">See more</button>
          </div>
          <div id="highlights-body">
            <div><p>Brand</p><p>Amul</p></div>
          </div>
        </section>
      `;

      const btn = document.getElementById('see-more-btn')!;
      const body = document.getElementById('highlights-body')!;
      btn.addEventListener('click', () => {
        setTimeout(() => {
          btn.textContent = 'See less';
          btn.setAttribute('aria-expanded', 'true');
          body.innerHTML = `
            <div><p>Brand</p><p>Amul</p></div>
            <div><p>Unit</p><p>500 ml</p></div>
            <div><p>Packaging Type</p><p>Tetra Pack</p></div>
          `;
        }, 15);
      });
    }, 15);

    const result = await extractZeptoProduct({
      url: SAMPLE_URL,
      root: document.body,
      timeoutMs: 1000,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.meta.expandedSection).toBe(true);
      expect(result.data.productTitle).toBe('Amul Taaza Toned Milk');
      expect(result.data.attributes).toEqual({
        Brand: 'Amul',
        Unit: '500 ml',
        'Packaging Type': 'Tetra Pack',
      });
    }
  });

  it('handles duplicate labels, missing fields, and semantic tables/lists gracefully', () => {
    const container = document.createElement('div');
    container.innerHTML = `
      <table>
        <tbody>
          <tr><th>Brand:</th><td>  Bingo!  </td></tr>
          <tr><th>Brand</th><td>Bingo!</td></tr>
          <tr><th>Flavour</th><td>Achaari</td></tr>
          <tr><th>Flavour</th><td>Masala</td></tr>
          <tr><th>Missing Value</th><td>   </td></tr>
          <tr><th></th><td>Orphan</td></tr>
        </tbody>
      </table>
    `;

    const parsed = parseZeptoHighlightsContainer(container, { duplicateStrategy: 'suffix' });
    expect(parsed.attributes).toEqual({
      Brand: 'Bingo!',
      Flavour: 'Achaari',
      'Flavour (2)': 'Masala',
    });
    expect(parsed.warnings.length).toBeGreaterThanOrEqual(3);
  });

  it('returns INVALID_URL for non-Zepto product URLs', async () => {
    const result = await extractZeptoProduct({
      url: 'https://www.zepto.com/cn/snacks/cid/123',
      root: document.body,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_URL');
    }
  });

  it('returns SECTION_NOT_FOUND when Highlights section is missing', async () => {
    document.body.innerHTML = '<main><h1>Some Product</h1><p>No highlights</p></main>';

    const result = await extractZeptoProduct({
      url: SAMPLE_URL,
      root: document.body,
      timeoutMs: 40,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('SECTION_NOT_FOUND');
    }
  });

  it('returns TITLE_NOT_FOUND when product title is missing everywhere', async () => {
    document.body.innerHTML = `
      <main>
        <section>
          <h2>Highlights</h2>
          <div><div>Brand</div><div>Bingo!</div></div>
        </section>
      </main>
    `;

    const result = await extractZeptoProduct({
      url: SAMPLE_URL,
      root: document.body,
      timeoutMs: 40,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('TITLE_NOT_FOUND');
    }
  });
});
