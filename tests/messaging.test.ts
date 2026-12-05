import { describe, expect, it, vi } from 'vitest';
import { dispatchMessage, type RuntimeMessageSender } from '@/lib/messaging';
import { createSuccessResponse } from '@/schemas/messages';

const mockSender = {} as RuntimeMessageSender;

describe('dispatchMessage', () => {
  it('returns VALIDATION_ERROR for malformed messages', async () => {
    const res = await dispatchMessage({ type: 'INVALID' }, mockSender, {});
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('returns NOT_FOUND when no handler is registered', async () => {
    const res = await dispatchMessage({ type: 'PING' }, mockSender, {});
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('NOT_FOUND');
    }
  });

  it('dispatches valid messages to matching handlers', async () => {
    const pingHandler = vi.fn(() => createSuccessResponse({ pong: true }));
    const res = await dispatchMessage({ type: 'PING' }, mockSender, {
      PING: pingHandler,
    });

    expect(pingHandler).toHaveBeenCalledTimes(1);
    expect(res).toEqual({ ok: true, data: { pong: true } });
  });

  it('catches handler exceptions and returns INTERNAL_ERROR', async () => {
    const res = await dispatchMessage({ type: 'OPEN_DASHBOARD' }, mockSender, {
      OPEN_DASHBOARD: () => {
        throw new Error('Tab creation failed');
      },
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('INTERNAL_ERROR');
      expect(res.error.message).toBe('Tab creation failed');
    }
  });
});
