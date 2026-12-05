export interface WaitForDomOptions {
  /** Root node to observe for DOM mutations. Defaults to `document.body ?? document.documentElement`. */
  root?: Node | null;
  /** Maximum wait duration in milliseconds before timing out. Defaults to `5000`. */
  timeoutMs?: number;
  /** Optional abort signal to cancel waiting early. */
  signal?: AbortSignal;
  /** Custom MutationObserver options. */
  observerInit?: MutationObserverInit;
}

export type WaitForDomResult<T> =
  | { status: 'matched'; value: T }
  | { status: 'timeout' }
  | { status: 'aborted' }
  | { status: 'error'; error: unknown };

const DEFAULT_TIMEOUT_MS = 5000;

const DEFAULT_OBSERVER_INIT: MutationObserverInit = {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
};

/**
 * Waits reliably for a DOM condition using `MutationObserver` with a bounded timeout.
 * Evaluates `predicate` immediately before observing, and always cleans up observers/timers.
 */
export function waitForDomCondition<T>(
  predicate: () => T | null | undefined | false,
  options: WaitForDomOptions = {},
): Promise<WaitForDomResult<T>> {
  const {
    root = typeof document !== 'undefined' ? (document.body ?? document.documentElement) : null,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal,
    observerInit = DEFAULT_OBSERVER_INIT,
  } = options;

  if (signal?.aborted) {
    return Promise.resolve({ status: 'aborted' });
  }

  try {
    const immediate = predicate();
    if (immediate !== null && immediate !== undefined && immediate !== false) {
      return Promise.resolve({ status: 'matched', value: immediate });
    }
  } catch (error) {
    return Promise.resolve({ status: 'error', error });
  }

  if (!root || typeof MutationObserver === 'undefined') {
    return Promise.resolve({ status: 'timeout' });
  }

  return new Promise<WaitForDomResult<T>>((resolve) => {
    let settled = false;
    let observer: MutationObserver | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    };

    const finish = (result: WaitForDomResult<T>) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const evaluate = () => {
      try {
        const match = predicate();
        if (match !== null && match !== undefined && match !== false) {
          finish({ status: 'matched', value: match });
        }
      } catch (error) {
        finish({ status: 'error', error });
      }
    };

    const onAbort = () => finish({ status: 'aborted' });

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    observer = new MutationObserver(() => {
      evaluate();
    });

    observer.observe(root, observerInit);

    timerId = setTimeout(() => {
      // One final check at timeout boundary in case a mutation was queued right before expiry
      try {
        const finalMatch = predicate();
        if (finalMatch !== null && finalMatch !== undefined && finalMatch !== false) {
          finish({ status: 'matched', value: finalMatch });
          return;
        }
      } catch (error) {
        finish({ status: 'error', error });
        return;
      }
      finish({ status: 'timeout' });
    }, Math.max(0, timeoutMs));
  });
}
