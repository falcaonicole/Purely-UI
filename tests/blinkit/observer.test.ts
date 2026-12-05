// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { waitForDomCondition } from '@/lib/dom/observer';

describe('waitForDomCondition', () => {
  it('resolves immediately when predicate already matches', async () => {
    document.body.innerHTML = '<div id="ready">Loaded</div>';

    const result = await waitForDomCondition(() => document.getElementById('ready'), {
      root: document.body,
      timeoutMs: 500,
    });

    expect(result.status).toBe('matched');
    if (result.status === 'matched') {
      expect(result.value.textContent).toBe('Loaded');
    }
  });

  it('waits via MutationObserver until dynamic element is inserted', async () => {
    document.body.innerHTML = '<div id="host"></div>';

    setTimeout(() => {
      const host = document.getElementById('host');
      const child = document.createElement('span');
      child.id = 'async-node';
      child.textContent = 'Ready';
      host?.appendChild(child);
    }, 20);

    const result = await waitForDomCondition(() => document.getElementById('async-node'), {
      root: document.body,
      timeoutMs: 1000,
    });

    expect(result.status).toBe('matched');
  });

  it('returns timeout when condition is never satisfied', async () => {
    document.body.innerHTML = '<div id="empty"></div>';

    const result = await waitForDomCondition(() => document.getElementById('missing'), {
      root: document.body,
      timeoutMs: 40,
    });

    expect(result).toEqual({ status: 'timeout' });
  });

  it('supports early cancellation with AbortSignal', async () => {
    document.body.innerHTML = '<div></div>';
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 15);

    const result = await waitForDomCondition(() => document.getElementById('missing'), {
      root: document.body,
      timeoutMs: 1000,
      signal: controller.signal,
    });

    expect(result).toEqual({ status: 'aborted' });
  });
});
