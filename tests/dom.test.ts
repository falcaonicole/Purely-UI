// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { extractAmazonProduct, parseAmazonImportantInformation } from '@/lib/extractors/amazon';
import { extractBlinkitProduct } from '@/lib/extractors/blinkit';
import { parseKeyValueContainer } from '@/lib/dom/kvParser';
const url = 'https://www.amazon.in/dp/B00U7GDO14';

describe('dynamic product sections', () => {
  it('waits for Amazon details rendered after the title', async () => {
    document.body.innerHTML = '<h1>Oats</h1><div id="important-information"></div>';
    const info = document.querySelector('#important-information')!;
    const pending = extractAmazonProduct({ url, timeoutMs: 300 });
    setTimeout(() => {
      info.innerHTML = '<h4>Ingredients:</h4><p>Oats</p>';
    }, 10);
    expect(await pending).toMatchObject({
      ok: true,
      data: { attributes: { Ingredients: 'Oats' } },
    });
  });

  it('does not click unrelated expanders or generic See more links', async () => {
    document.body.innerHTML =
      '<h1>Oats</h1><div id="prodDetails"><button aria-expanded="false">Delivery address</button></div><button aria-expanded="false">See more</button>';
    const click = vi.fn();
    document
      .querySelectorAll('button')
      .forEach((button) => button.addEventListener('click', click));
    await extractAmazonProduct({ url, timeoutMs: 30 });
    expect(click).not.toHaveBeenCalled();
  });

  it('reads Amazon headings inside nested wrappers', () => {
    document.body.innerHTML =
      '<div><div><h4>Ingredients:</h4><p>Oats</p></div><div><h4>Directions:</h4><p>Cook</p></div></div>';
    expect(parseAmazonImportantInformation(document.body).attributes).toEqual({
      Ingredients: 'Oats',
      Directions: 'Cook',
    });
  });

  it('ignores rows inside hidden containers', () => {
    document.body.innerHTML =
      '<div hidden><table><tr><th>Ingredients</th><td>Old</td></tr></table></div><div><span>Ingredients</span><span>Oats</span></div>';
    expect(parseKeyValueContainer(document.body).attributes).toEqual({ Ingredients: 'Oats' });
  });

  it('waits without collapsing an already expanded Blinkit section', async () => {
    document.body.innerHTML =
      '<h1>Oats</h1><section><button aria-expanded="true">View less details</button></section>';
    const button = document.querySelector('button')!;
    const click = vi.fn();
    button.addEventListener('click', click);
    setTimeout(
      () =>
        button.insertAdjacentHTML(
          'beforebegin',
          '<div><div>Ingredients</div><div>Oats</div></div>',
        ),
      10,
    );
    const result = await extractBlinkitProduct({
      url: 'https://blinkit.com/prn/oats/prid/10',
      timeoutMs: 300,
    });
    expect(click).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true, data: { attributes: { Ingredients: 'Oats' } } });
  });
});
