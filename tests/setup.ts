import { vi } from 'vitest';

// Provide a deterministic crypto.randomUUID fallback if needed in older test runners
if (!globalThis.crypto?.randomUUID) {
  Object.defineProperty(globalThis, 'crypto', {
    value: {
      randomUUID: () => '00000000-0000-4000-8000-000000000000',
    },
  });
}

vi.stubGlobal('console', {
  ...console,
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
});
