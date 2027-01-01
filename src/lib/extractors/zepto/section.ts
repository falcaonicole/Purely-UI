import { waitForDomCondition } from '@/lib/dom/observer';
import { getReadableText, isElementVisible } from '@/lib/dom/text';
import { createLogger } from '@/lib/logger';
import { parseZeptoHighlightsContainer } from './parser';

const logger = createLogger('zepto-section');

const HIGHLIGHTS_HEADING_RE = /^highlights$/i;
const INFORMATION_HEADING_RE = /^(information|product information)$/i;
const EXPAND_TRIGGER_RE = /^(view|see|show)\s+(more|all)(\s+(highlights|information|details))?$/i;
const COLLAPSE_TRIGGER_RE = /^(view|see|show)\s+less(\s+(highlights|information|details))?$/i;
const MAJOR_SECTION_HEADINGS_RE =
  /^(highlights|information|product information|about product|ratings & reviews|reviews|similar products|you might also like|frequently bought together)$/i;

export interface ZeptoSectionReady {
  status: 'ready';
  container: Element;
  heading: HTMLElement;
  trigger: HTMLElement | null;
  informationContainer: Element | null;
  informationHeading: HTMLElement | null;
  productTitle: string;
  expandedSection: boolean;
  alreadyExpanded: boolean;
}

export type ZeptoSectionResult =
  | ZeptoSectionReady
  | { status: 'section_not_found' }
  | { status: 'title_not_found' }
  | { status: 'expansion_timeout' }
  | { status: 'aborted' };

export interface EnsureZeptoHighlightsOptions {
  root?: Element | null;
  timeoutMs?: number;
  signal?: AbortSignal;
}

function isInChromeRegion(el: Element): boolean {
  return Boolean(el.closest('header, nav, footer'));
}

function getDomDepth(el: Element): number {
  let depth = 0;
  let curr: Element | null = el;
  while (curr) {
    depth += 1;
    curr = curr.parentElement;
  }
  return depth;
}

/**
 * Extracts the product name from the product page's `<h1>` inside the product
 * information title section, preferring semantic product-info landmarks and `<main>`.
 */
export function extractZeptoProductTitle(
  root: Element,
  highlightsContainer?: Element | null,
): { title: string | null; usedFallback: boolean } {
  // 1. Semantic product-info testid container if present
  const pdpInfoH1 = root.querySelector('[data-testid="pdp-product-info"] h1');
  if (pdpInfoH1 && isElementVisible(pdpInfoH1)) {
    const text = getReadableText(pdpInfoH1);
    if (text) {
      return { title: text, usedFallback: false };
    }
  }

  // 2. Visible <h1> elements outside header/nav/footer
  const h1Candidates = Array.from(root.querySelectorAll('h1')).filter(
    (el) => isElementVisible(el) && getReadableText(el).length > 0,
  );

  const contentH1s = h1Candidates.filter((el) => !isInChromeRegion(el));
  const pool = contentH1s.length > 0 ? contentH1s : h1Candidates;

  if (pool.length === 1 && pool[0]) {
    return { title: getReadableText(pool[0]), usedFallback: false };
  }

  if (pool.length > 1) {
    const mainEl = root.querySelector('main, [role="main"]');
    const mainScoped = mainEl ? pool.filter((el) => mainEl.contains(el)) : pool;
    const narrowed = mainScoped.length > 0 ? mainScoped : pool;

    if (highlightsContainer) {
      let best: { el: Element; ancestorDepth: number } | null = null;
      for (const h1 of narrowed) {
        const precedesHighlights = Boolean(
          h1.compareDocumentPosition(highlightsContainer) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
        if (!precedesHighlights) continue;

        let ancestor: Element | null = h1.parentElement;
        while (ancestor && !ancestor.contains(highlightsContainer)) {
          ancestor = ancestor.parentElement;
        }
        const depth = ancestor ? getDomDepth(ancestor) : 0;
        if (!best || depth > best.ancestorDepth) {
          best = { el: h1, ancestorDepth: depth };
        }
      }
      if (best) {
        return { title: getReadableText(best.el), usedFallback: false };
      }
    }

    if (narrowed[0]) {
      return { title: getReadableText(narrowed[0]), usedFallback: false };
    }
  }

  // 3. Semantic ARIA heading fallback
  const ariaH1 = Array.from(root.querySelectorAll('[role="heading"][aria-level="1"]')).find(
    (el) => isElementVisible(el) && !isInChromeRegion(el) && getReadableText(el).length > 0,
  );
  if (ariaH1) {
    return { title: getReadableText(ariaH1), usedFallback: true };
  }

  // 4. Document/meta title fallback if <h1> is absent
  const doc = root.ownerDocument;
  const ogTitle = doc?.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim();
  if (ogTitle) {
    return { title: ogTitle, usedFallback: true };
  }

  if (doc?.title?.trim()) {
    return { title: doc.title.trim(), usedFallback: true };
  }

  return { title: null, usedFallback: false };
}

/**
 * Locates a visible section heading matching `pattern` outside page chrome.
 */
function findSectionHeading(root: ParentNode, pattern: RegExp): HTMLElement | null {
  const candidates = Array.from(
    root.querySelectorAll(
      'h1, h2, h3, h4, h5, h6, [role="heading"], button, summary, p, span, div',
    ),
  );

  let best: { element: HTMLElement; isSemanticHeading: boolean; depth: number } | null = null;

  for (const el of candidates) {
    if (!(el instanceof HTMLElement) || !isElementVisible(el)) continue;
    if (isInChromeRegion(el)) continue;

    const text = getReadableText(el);
    if (!text || text.length > 35 || !pattern.test(text)) continue;

    const tag = el.tagName.toUpperCase();
    const isSemanticHeading =
      /^H[1-6]$/.test(tag) || el.getAttribute('role') === 'heading' || tag === 'BUTTON';
    const depth = getDomDepth(el);

    if (
      !best ||
      (isSemanticHeading && !best.isSemanticHeading) ||
      (isSemanticHeading === best.isSemanticHeading && depth > best.depth)
    ) {
      best = { element: el, isSemanticHeading, depth };
    }
  }

  return best?.element ?? null;
}

export function findHighlightsHeading(root: ParentNode): HTMLElement | null {
  return findSectionHeading(root, HIGHLIGHTS_HEADING_RE);
}

export function findInformationHeading(root: ParentNode): HTMLElement | null {
  return findSectionHeading(root, INFORMATION_HEADING_RE);
}

/**
 * Checks whether `ancestor` contains another top-level section heading
 * (same heading level as `sectionHeading`, e.g., `<h2>Information</h2>` alongside `<h2>Highlights</h2>`)
 * without mistaking nested row keys (`<h3>...</h3>`) for competing sections.
 */
function hasCompetingSectionHeading(ancestor: Element, sectionHeading: Element): boolean {
  const headingTag = sectionHeading.tagName.toUpperCase();
  const selector =
    headingTag === 'H1' || headingTag === 'H2'
      ? 'h1, h2, [role="heading"]'
      : 'h1, h2, h3, [role="heading"]';

  for (const el of Array.from(ancestor.querySelectorAll(selector))) {
    if (el === sectionHeading || sectionHeading.contains(el) || el.contains(sectionHeading)) {
      continue;
    }
    if (!isElementVisible(el)) continue;
    const text = getReadableText(el);
    if (text && text.length <= 45 && MAJOR_SECTION_HEADINGS_RE.test(text)) {
      return true;
    }
  }
  return false;
}

function isOtherSectionContainer(el: Element, sectionHeading: Element): boolean {
  return hasCompetingSectionHeading(el, sectionHeading);
}

/**
 * Resolves the DOM container holding the key-value pairs under a section heading
 * (used for both "Highlights" and "Information").
 */
export function resolveSectionContainer(
  heading: HTMLElement,
  root: Document | Element,
): Element | null {
  const doc = root instanceof Document ? root : root.ownerDocument;

  // 1. Explicit aria-controls target
  const controlledId = heading.getAttribute('aria-controls');
  if (controlledId && doc) {
    const controlled = doc.getElementById(controlledId);
    if (controlled && isElementVisible(controlled)) {
      const parsed = parseZeptoHighlightsContainer(controlled, { excludeElements: [heading] });
      if (parsed.rawPairCount > 0) {
        return controlled;
      }
    }
  }

  // 2. Native <details> disclosure element
  const detailsEl = heading.closest('details');
  if (detailsEl && detailsEl.open) {
    const parsed = parseZeptoHighlightsContainer(detailsEl, { excludeElements: [heading] });
    if (parsed.rawPairCount > 0) {
      return detailsEl;
    }
  }

  // 3. Sibling container right after the heading (or its immediate wrapper)
  const siblingCandidates = [heading.nextElementSibling, heading.parentElement?.nextElementSibling];
  for (const sibling of siblingCandidates) {
    if (!sibling || !isElementVisible(sibling)) continue;
    if (isOtherSectionContainer(sibling, heading)) continue;
    const parsed = parseZeptoHighlightsContainer(sibling, { excludeElements: [heading] });
    if (parsed.rawPairCount > 0) {
      return sibling;
    }
  }

  // 4. Walk up ancestors for the tightest container wrapping heading + key-value grid
  let ancestor: Element | null = heading.parentElement;
  for (let depth = 0; depth < 4 && ancestor; depth += 1) {
    const tag = ancestor.tagName.toUpperCase();
    if (tag === 'BODY' || tag === 'HTML' || tag === 'MAIN') break;
    if (hasCompetingSectionHeading(ancestor, heading)) break;

    const parsed = parseZeptoHighlightsContainer(ancestor, { excludeElements: [heading] });
    if (parsed.rawPairCount > 0) {
      return ancestor;
    }

    ancestor = ancestor.parentElement;
  }

  return null;
}

export const resolveHighlightsContainer = resolveSectionContainer;

function findExpandTriggerForSection(
  heading: HTMLElement,
  container: Element | null,
): HTMLElement | null {
  if (heading.getAttribute('aria-expanded') === 'false') {
    return heading;
  }

  const interactiveHeading = heading.closest('button, [role="button"], summary, [aria-expanded]');
  if (
    interactiveHeading instanceof HTMLElement &&
    interactiveHeading.getAttribute('aria-expanded') === 'false'
  ) {
    return interactiveHeading;
  }

  const scopes: Element[] = [];
  if (container) scopes.push(container);
  if (heading.parentElement && !scopes.includes(heading.parentElement)) {
    scopes.push(heading.parentElement);
  }
  const sectionScope = container?.parentElement;
  if (
    sectionScope &&
    sectionScope.tagName !== 'MAIN' &&
    sectionScope.tagName !== 'BODY' &&
    !hasCompetingSectionHeading(sectionScope, heading) &&
    !scopes.includes(sectionScope)
  ) {
    scopes.push(sectionScope);
  }

  for (const scope of scopes) {
    for (const el of Array.from(
      scope.querySelectorAll('button, [role="button"], a, [aria-expanded]'),
    )) {
      if (!(el instanceof HTMLElement) || !isElementVisible(el)) continue;
      const label = getReadableText(el);
      if (!label) continue;
      if (COLLAPSE_TRIGGER_RE.test(label) || el.getAttribute('aria-expanded') === 'true') {
        return null;
      }
      if (EXPAND_TRIGGER_RE.test(label)) {
        return el;
      }
    }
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
 * Waits reliably via `MutationObserver` for Zepto's product title (`<h1>`),
 * "Highlights", and optional "Information" sections to render, expanding a collapsed toggle if present.
 */
export async function ensureZeptoHighlightsReady(
  options: EnsureZeptoHighlightsOptions = {},
): Promise<ZeptoSectionResult> {
  const root =
    options.root ??
    (typeof document !== 'undefined' ? (document.body ?? document.documentElement) : null);

  if (!root) {
    return { status: 'section_not_found' };
  }

  const timeoutMs = options.timeoutMs ?? 5000;
  const deadline = Date.now() + timeoutMs;
  const remaining = () => Math.max(0, deadline - Date.now());
  logger.info('Searching for Zepto "Highlights", "Information", and product title', { timeoutMs });

  const locateResult = await waitForDomCondition(
    () => {
      const heading = findHighlightsHeading(root);
      if (!heading) return null;

      const container = resolveSectionContainer(heading, root);
      const trigger = findExpandTriggerForSection(heading, container);

      if (container || trigger) {
        return { heading, container, trigger };
      }

      return null;
    },
    { root, timeoutMs, signal: options.signal },
  );

  if (locateResult.status === 'aborted') {
    logger.warn('Zepto Highlights lookup aborted');
    return { status: 'aborted' };
  }

  if (locateResult.status !== 'matched') {
    logger.warn('Timed out locating Zepto "Highlights" section', { timeoutMs });
    return { status: 'section_not_found' };
  }

  const { heading, container: initialContainer, trigger } = locateResult.value;
  let activeContainer = initialContainer;
  let expandedSection = false;
  let alreadyExpanded = true;

  if (trigger) {
    const beforeCount = initialContainer
      ? parseZeptoHighlightsContainer(initialContainer, { excludeElements: [heading, trigger] })
          .rawPairCount
      : 0;

    logger.info('Expanding collapsed Zepto Highlights trigger', {
      label: getReadableText(trigger),
      beforeCount,
    });
    triggerClick(trigger);

    const expandResult = await waitForDomCondition(
      () => {
        const currentHeading = findHighlightsHeading(root) ?? heading;
        const resolved = resolveSectionContainer(currentHeading, root);
        if (!resolved) return null;

        const parsed = parseZeptoHighlightsContainer(resolved, {
          excludeElements: [currentHeading, trigger],
        });

        if (parsed.rawPairCount > beforeCount) {
          return resolved;
        }
        return null;
      },
      { root, timeoutMs: remaining(), signal: options.signal },
    );

    if (expandResult.status === 'aborted') {
      return { status: 'aborted' };
    }

    if (expandResult.status === 'matched') {
      activeContainer = expandResult.value;
      expandedSection = true;
      alreadyExpanded = false;
      logger.info('Zepto Highlights expanded and dynamic pairs rendered');
    } else if (initialContainer && beforeCount > 0) {
      activeContainer = initialContainer;
      expandedSection = true;
      alreadyExpanded = false;
      logger.warn('No additional pairs rendered after expanding Highlights; using existing pairs', {
        beforeCount,
      });
    } else {
      logger.warn('Timed out waiting for Zepto Highlights details after click', { timeoutMs });
      return { status: 'expansion_timeout' };
    }
  }

  if (!activeContainer) {
    return { status: 'section_not_found' };
  }

  // Wait for product <h1> title if it hydrates slightly after Highlights
  const titleWait = await waitForDomCondition(
    () => {
      const resolved = extractZeptoProductTitle(root, activeContainer);
      return resolved.title ? resolved : null;
    },
    { root, timeoutMs: Math.min(remaining(), 2000), signal: options.signal },
  );

  if (titleWait.status === 'aborted') {
    return { status: 'aborted' };
  }

  if (titleWait.status !== 'matched' || !titleWait.value.title) {
    logger.warn('Could not extract Zepto product title from <h1> or semantic fallbacks');
    return { status: 'title_not_found' };
  }

  if (titleWait.value.usedFallback) {
    logger.warn('Used fallback selector for Zepto product title because <h1> was unavailable');
  }

  // Resolve optional "Information" section (e.g. #productInformationL4)
  const informationHeading = findInformationHeading(root);
  const informationContainer = informationHeading
    ? resolveSectionContainer(informationHeading, root)
    : null;

  return {
    status: 'ready',
    container: activeContainer,
    heading,
    trigger,
    informationContainer,
    informationHeading,
    productTitle: titleWait.value.title,
    expandedSection,
    alreadyExpanded,
  };
}
