// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { SpaProductAutoExtractor } from '@/lib/extractors/shared/autoRunner';
import { parseBlinkitProductUrl } from '@/lib/extractors/blinkit/url';

const a = 'https://blinkit.com/prn/oats/prid/10';
const b = 'https://blinkit.com/prn/milk/prid/11';
function setup() {
  document.body.innerHTML = '<h1>Oats</h1>';
  const extractor = vi.fn(async () => ({ ok: true }));
  const onResult = vi.fn();
  const runner = new SpaProductAutoExtractor({
    parseUrl: parseBlinkitProductUrl,
    extractor,
    onResult,
    timeoutMs: 50,
    scope: 'test',
  });
  return { runner, extractor, onResult };
}

describe('SPA state', () => {
  it('allows retry after a failed extraction', async () => {
    const { runner, extractor } = setup();
    extractor.mockResolvedValueOnce({ ok: false });
    await runner.handleUrlChange(a);
    expect(await runner.handleUrlChange(a)).toEqual({ ok: true });
  });
  it('allows retry after a storage error', async () => {
    const { runner, onResult } = setup();
    onResult.mockRejectedValueOnce(new Error('Quota'));
    await expect(runner.handleUrlChange(a)).rejects.toThrow('Quota');
    expect(await runner.handleUrlChange(a)).toEqual({ ok: true });
  });
  it('skips unchanged DOM instead of recording old fields under the new ID', async () => {
    const { runner, extractor } = setup();
    await runner.handleUrlChange(a);
    expect(await runner.handleUrlChange(b, a)).toBeNull();
    expect(extractor).toHaveBeenCalledTimes(1);
  });
  it('waits for the new heading when navigation precedes rendering', async () => {
    const { runner, extractor } = setup();
    await runner.handleUrlChange(a);
    const pending = runner.handleUrlChange(b, a);
    expect(extractor).toHaveBeenCalledTimes(1);
    document.querySelector('h1')!.textContent = 'Milk';
    expect(await pending).toEqual({ ok: true });
    expect(extractor).toHaveBeenCalledTimes(2);
  });
});
