import { waitForDomCondition } from '@/lib/dom/observer';
import { getReadableText, isElementVisible } from '@/lib/dom/text';
import { createLogger } from '@/lib/logger';
import { parseBlinkitDetailsContainer } from './parser';

const logger = createLogger('blinkit-section');

const EXPAND_TRIGGER_PATTERNS = [
  /^view more details$/i,
  /^view all details$/i,
  /^show more details$/i,
  /^more details$/i,
];

const COLLAPSE_TRIGGER_PATTERNS = [
  /^view less details$/i,
  /^hide details$/i,
  /^show less details$/i,
  /^view less$/i,
];

const DETAILS_HEADING_PATTERNS = [
  /^product details$/i,
  /^highlights$/i,
  /^specifications$/i,
  /^more details$/i,
];

const INTERACTIVE_SELECTOR = 'button, [role="button"], a, summary, [tabindex], [aria-expanded]';

export interface LocatedDetailsTrigger {
  element: HTMLElement;
  isExpanded: boolean;
}

export interface EnsureExpandedOptions {
  root?: Element | null;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type EnsureExpandedResult =
  | {
      status: 'ready';
      container: Element;
      trigger: HTMLElement | null;
      expandedSection: boolean;
      alreadyExpanded: boolean;
    }
  | { status: 'section_not_found' }
  | { status: 'expansion_timeout' }
  | { status: 'aborted' };

function matchesAnyPattern(text: string, patterns: RegExp[]): boolean {
  return patterns.some((re) => re.test(text));
}

function resolveInteractiveElement(el: Element): HTMLElement {
  const interactiveAncestor = el.closest(INTERACTIVE_SELECTOR);
  if (interactiveAncestor && interactiveAncestor instanceof HTMLElement) {
    return interactiveAncestor;
  }
  return el as HTMLElement;
}

function isTriggerExpanded(trigger: HTMLElement, label: string): boolean {
  if (matchesAnyPattern(label, COLLAPSE_TRIGGER_PATTERNS)) {
    return true;
  }

  const ariaExpanded = trigger.getAttribute('aria-expanded');
  if (ariaExpanded === 'true') {
    return true;
  }

  const detailsParent = trigger.closest('details');
  if (detailsParent?.hasAttribute('open')) {
    return true;
  }

  return false;
}

/**
 * Finds the semantic "View more details" (or already-expanded "View less details") trigger.
 * Picks the deepest matching visible element to avoid selecting broad wrapper nodes.
 */
export function findDetailsTrigger(root: ParentNode): LocatedDetailsTrigger | null {
  const allElements = Array.from(root.querySelectorAll('*'));
  let bestExpandMatch: { element: HTMLElement; depth: number; exact: boolean } | null = null;
  let bestCollapseMatch: { element: HTMLElement; depth: number } | null = null;

  const getDepth = (el: Element): number => {
    let d = 0;
    let curr: Element | null = el;
    while (curr) {
      d += 1;
      curr = curr.parentElement;
    }
    return d;
  };

  for (const el of allElements) {
    if (!(el instanceof HTMLElement) || !isElementVisible(el)) continue;

    const text = getReadableText(el);
    if (!text || text.length > 50) continue;

    if (matchesAnyPattern(text, EXPAND_TRIGGER_PATTERNS)) {
      const interactive = resolveInteractiveElement(el);
      const depth = getDepth(el);
      const exact = /^view more details$/i.test(text);

      if (
        !bestExpandMatch ||
        (exact && !bestExpandMatch.exact) ||
        (exact === bestExpandMatch.exact && depth > bestExpandMatch.depth)
      ) {
        bestExpandMatch = { element: interactive, depth, exact };
      }
    } else if (matchesAnyPattern(text, COLLAPSE_TRIGGER_PATTERNS)) {
      const interactive = resolveInteractiveElement(el);
      const depth = getDepth(el);
      if (!bestCollapseMatch || depth > bestCollapseMatch.depth) {
        bestCollapseMatch = { element: interactive, depth };
      }
    }
  }

  if (bestExpandMatch) {
    const label = getReadableText(bestExpandMatch.element);
    return {
      element: bestExpandMatch.element,
      isExpanded: isTriggerExpanded(bestExpandMatch.element, label),
    };
  }

  if (bestCollapseMatch) {
    return {
      element: bestCollapseMatch.element,
      isExpanded: true,
    };
  }

  return null;
}

/**
 * Finds a semantic "Product Details" heading section if no toggle trigger exists
 * (e.g., when a product has few attributes and renders uncollapsed).
 */
function findSemanticDetailsSection(root: ParentNode): Element | null {
  for (const el of Array.from(
    root.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"], div, p, span'),
  )) {
    if (!isElementVisible(el)) continue;
    const text = getReadableText(el);
    if (!text || text.length > 40) continue;
    if (!matchesAnyPattern(text, DETAILS_HEADING_PATTERNS)) continue;

    let candidate: Element | null = el.parentElement;
    for (let step = 0; step < 4 && candidate; step += 1) {
      if (candidate.tagName === 'BODY' || candidate.tagName === 'HTML') break;
      const parsed = parseBlinkitDetailsContainer(candidate);
      if (parsed.rawPairCount > 0) {
        return candidate;
      }
      candidate = candidate.parentElement;
    }
  }

  return null;
}

/**
 * Resolves the DOM container that holds the product details pairs associated with `trigger`.
 */
export function resolveDetailsContainer(
  trigger: HTMLElement,
  root: Document | Element,
): Element | null {
  const doc = root instanceof Document ? root : root.ownerDocument;

  // 1. Explicit aria-controls reference
  const controlledId = trigger.getAttribute('aria-controls');
  if (controlledId && doc) {
    const controlled = doc.getElementById(controlledId);
    if (controlled && isElementVisible(controlled)) {
      const parsed = parseBlinkitDetailsContainer(controlled, { excludeElements: [trigger] });
      if (parsed.rawPairCount > 0) {
        return controlled;
      }
    }
  }

  // 2. Native <details> disclosure element
  const detailsEl = trigger.closest('details');
  if (detailsEl && detailsEl.open) {
    const parsed = parseBlinkitDetailsContainer(detailsEl, { excludeElements: [trigger] });
    if (parsed.rawPairCount > 0) {
      return detailsEl;
    }
  }

  // 3. Immediate next sibling of the trigger (accordion header -> panel body)
  if (trigger.nextElementSibling && isElementVisible(trigger.nextElementSibling)) {
    const parsed = parseBlinkitDetailsContainer(trigger.nextElementSibling, {
      excludeElements: [trigger],
    });
    if (parsed.rawPairCount > 0) {
      return trigger.nextElementSibling;
    }
  }

  // 4. Direct parent if trigger lives alongside the details list (avoid jumping out to sibling sections)
  if (
    trigger.parentElement &&
    trigger.parentElement.tagName.toUpperCase() !== 'BODY' &&
    trigger.parentElement.tagName.toUpperCase() !== 'HTML' &&
    isElementVisible(trigger.parentElement)
  ) {
    const parsed = parseBlinkitDetailsContainer(trigger.parentElement, {
      excludeElements: [trigger],
    });
    if (parsed.rawPairCount > 0) {
      return trigger.parentElement;
    }
  }

  // 5. Parent's next sibling (wrapped trigger header -> panel body)
  const parentSibling = trigger.parentElement?.nextElementSibling;
  if (parentSibling && isElementVisible(parentSibling)) {
    const parsed = parseBlinkitDetailsContainer(parentSibling, { excludeElements: [trigger] });
    if (parsed.rawPairCount > 0) {
      return parentSibling;
    }
  }

  // 6. Walk up remaining ancestors from the trigger to find the tightest section holding pairs
  let ancestor: Element | null = trigger.parentElement?.parentElement ?? null;
  for (let depth = 0; depth < 5 && ancestor; depth += 1) {
    const tag = ancestor.tagName.toUpperCase();
    if (tag === 'BODY' || tag === 'HTML') break;

    const parsed = parseBlinkitDetailsContainer(ancestor, { excludeElements: [trigger] });
    if (parsed.rawPairCount > 0) {
      return ancestor;
    }

    ancestor = ancestor.parentElement;
  }

  return null;
}

function triggerClick(element: HTMLElement): void {
  if (typeof element.click === 'function') {
    element.click();
    return;
  }

  element.dispatchEvent(
    new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      view: typeof window !== 'undefined' ? window : undefined,
    }),
  );
}

/**
 * Locates the "View more details" section, expands it if collapsed, and waits reliably
 * via MutationObserver until dynamically rendered attribute pairs are available.
 */
export async function ensureBlinkitDetailsExpanded(
  options: EnsureExpandedOptions = {},
): Promise<EnsureExpandedResult> {
  const root =
    options.root ??
    (typeof document !== 'undefined' ? (document.body ?? document.documentElement) : null);

  if (!root) {
    return { status: 'section_not_found' };
  }

  const timeoutMs = options.timeoutMs ?? 5000;
  const deadline = Date.now() + timeoutMs;
  logger.info('Searching for "View more details" section', { timeoutMs });

  // Step 1: Wait for either the "View more details" trigger or an uncollapsed details heading
  const locateResult = await waitForDomCondition(
    () => {
      const trigger = findDetailsTrigger(root);
      if (trigger) {
        return { kind: 'trigger' as const, trigger };
      }

      const fallbackSection = findSemanticDetailsSection(root);
      if (fallbackSection) {
        return { kind: 'section' as const, section: fallbackSection };
      }

      return null;
    },
    { root, timeoutMs, signal: options.signal },
  );

  if (locateResult.status === 'aborted') {
    logger.warn('Section lookup aborted');
    return { status: 'aborted' };
  }

  if (locateResult.status !== 'matched') {
    logger.warn('Timed out locating "View more details" section', {
      status: locateResult.status,
      timeoutMs,
    });
    return { status: 'section_not_found' };
  }

  if (locateResult.value.kind === 'section') {
    logger.info('Found uncollapsed semantic product details section without toggle trigger');
    return {
      status: 'ready',
      container: locateResult.value.section,
      trigger: null,
      expandedSection: false,
      alreadyExpanded: true,
    };
  }

  const { trigger } = locateResult.value;
  const triggerLabel = getReadableText(trigger.element);
  logger.info('Located details trigger element', {
    tag: trigger.element.tagName.toLowerCase(),
    label: triggerLabel,
    isExpanded: trigger.isExpanded,
    ariaExpanded: trigger.element.getAttribute('aria-expanded'),
  });

  // Check if details are already expanded before clicking
  const existingContainer = resolveDetailsContainer(trigger.element, root);
  if (trigger.isExpanded && existingContainer) {
    logger.info('Details section is already expanded; skipping click');
    return {
      status: 'ready',
      container: existingContainer,
      trigger: trigger.element,
      expandedSection: false,
      alreadyExpanded: true,
    };
  }

  const beforeCount = existingContainer
    ? parseBlinkitDetailsContainer(existingContainer, { excludeElements: [trigger.element] })
        .rawPairCount
    : 0;
  const fallbackAnchor = existingContainer ?? trigger.element.parentElement;

  // Step 2: Expand the collapsed section
  if (!trigger.isExpanded) {
    logger.info('Expanding collapsed details section via click', {
      existingPairsBeforeClick: beforeCount,
    });
    triggerClick(trigger.element);
  }

  // Step 3: Observe DOM mutations until newly rendered pairs appear (or expanded pairs resolve)
  logger.info('Waiting via MutationObserver for dynamically rendered details', { timeoutMs });
  const waitExpanded = await waitForDomCondition(
    () => {
      // Re-resolve trigger in case React replaced or removed the button node
      const located = findDetailsTrigger(root);
      const currentTrigger =
        located?.element ?? (trigger.element.isConnected ? trigger.element : null);
      const container =
        (currentTrigger ? resolveDetailsContainer(currentTrigger, root) : null) ??
        (fallbackAnchor?.isConnected ? fallbackAnchor : null) ??
        (fallbackAnchor?.nextElementSibling && isElementVisible(fallbackAnchor.nextElementSibling)
          ? fallbackAnchor.nextElementSibling
          : null) ??
        findSemanticDetailsSection(root);

      if (!container) return null;

      const parsed = parseBlinkitDetailsContainer(container, {
        excludeElements: currentTrigger ? [currentTrigger] : [],
      });

      if (parsed.rawPairCount > beforeCount) {
        return { container, trigger: currentTrigger };
      }

      // If section already had pairs and trigger transitioned to expanded state (or disappeared), accept it
      if (parsed.rawPairCount > 0) {
        if (!currentTrigger) {
          return { container, trigger: null };
        }
        const currentLabel = getReadableText(currentTrigger);
        if (isTriggerExpanded(currentTrigger, currentLabel)) {
          return { container, trigger: currentTrigger };
        }
      }

      return null;
    },
    { root, timeoutMs: Math.max(0, deadline - Date.now()), signal: options.signal },
  );

  if (waitExpanded.status === 'aborted') {
    logger.warn('MutationObserver wait aborted during section expansion');
    return { status: 'aborted' };
  }

  if (waitExpanded.status !== 'matched') {
    // Graceful fallback: if pairs existed prior to click (e.g., partial details without extra rows)
    if (existingContainer && beforeCount > 0) {
      logger.warn('No additional rows appeared after click; falling back to pre-existing pairs', {
        beforeCount,
      });
      return {
        status: 'ready',
        container: existingContainer,
        trigger: trigger.element,
        expandedSection: true,
        alreadyExpanded: false,
      };
    }
    logger.warn('Timed out waiting for dynamic content after clicking "View more details"', {
      timeoutMs,
    });
    return { status: 'expansion_timeout' };
  }

  logger.info('Details section expanded and dynamic content rendered');
  return {
    status: 'ready',
    container: waitExpanded.value.container,
    trigger: waitExpanded.value.trigger,
    expandedSection: !trigger.isExpanded,
    alreadyExpanded: trigger.isExpanded,
  };
}
