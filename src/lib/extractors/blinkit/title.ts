import { getReadableText, isElementVisible, normalizeText } from '@/lib/dom/text';

export interface ExtractBlinkitTitleOptions {
  /** Located product details section container used to avoid picking below-the-fold cards. */
  detailsContainer?: Element | null;
  /** Product URL slug (used strictly as a tie-breaker when multiple candidates exist). */
  productSlug?: string;
}

const CHROME_EXCLUSION_SELECTOR = 'header, nav, footer, aside, [role="dialog"]';
const DIETARY_ICON_SELECTOR =
  '[role="img"][aria-label="Veg" i], [role="img"][aria-label="Non-Veg" i], [role="img"][aria-label="Non Veg" i], [role="img"][aria-label="Vegan" i], [role="img"][aria-label="Egg" i]';

const TITLE_CANDIDATE_SELECTORS = [
  '[role="button"][data-pf="reset"] [class*="tw-font-extrabold"]',
  '[role="button"][data-pf="reset"] [class*="tw-text-500"]',
  '[role="button"][data-pf="reset"] [class*="tw-text-600"]',
  '[role="button"][data-pf="reset"] [class*="tw-line-clamp"]',
  '[data-pf="reset"][class*="tw-text-500"][class*="tw-font-extrabold"]',
  '[data-pf="reset"][class*="tw-text-600"][class*="tw-font-extrabold"]',
  '[class*="tw-text-500"][class*="tw-font-extrabold"]',
  '[class*="tw-text-600"][class*="tw-font-extrabold"]',
].join(', ');

const NON_TITLE_PATTERNS = [
  /^(?:view\s+(?:more|less|all)\s+details?|hide\s+details?|show\s+(?:more|less)\s+details?)$/i,
  /^(?:add(?:\s+to\s+cart)?|buy\s+now|select\s+unit|notify\s+me|out\s+of\s+stock)$/i,
  /^(?:product\s+details|highlights|specifications|information|reviews|similar\s+products|people\s+also\s+bought|frequently\s+bought\s+together)$/i,
  /^(?:see|view|explore|shop)\s+all\b/i,
  /^(?:delivery\s+in\s+|groceries\s+delivered\s+in\s+)?\d+\s*(?:min|mins|minute|minutes|hr|hrs|hour|hours)$/i,
  /^(?:₹|rs\.?|inr|mrp|save)\b[\s:]*[\d,.]*/i,
  /^\d+(?:\.\d+)?\s*(?:%|off)$/i,
  /^\d+$/,
];

function isLikelyNonTitleText(text: string): boolean {
  if (!text || text.length < 2 || text.length > 250) {
    return true;
  }
  return NON_TITLE_PATTERNS.some((pattern) => pattern.test(text));
}

function isExcludedElement(el: Element, detailsContainer?: Element | null): boolean {
  if (!isElementVisible(el)) {
    return true;
  }
  if (el.closest(CHROME_EXCLUSION_SELECTOR)) {
    return true;
  }
  if (detailsContainer && (el === detailsContainer || detailsContainer.contains(el))) {
    return true;
  }
  return false;
}

function isPrecedingElement(el: Element, detailsContainer?: Element | null): number {
  if (!detailsContainer) {
    return 0;
  }
  const pos = detailsContainer.compareDocumentPosition(el);
  if (pos & Node.DOCUMENT_POSITION_PRECEDING) {
    return 4;
  }
  if (pos & Node.DOCUMENT_POSITION_FOLLOWING) {
    return -6;
  }
  return 0;
}

function hasNearbyDietaryBadge(
  el: Element,
  root: Element,
  detailsContainer?: Element | null,
): boolean {
  let ancestor: Element | null = el.parentElement;
  for (let depth = 0; depth < 5 && ancestor; depth += 1) {
    if (
      ancestor === root ||
      ancestor.tagName === 'BODY' ||
      ancestor.tagName === 'MAIN' ||
      (detailsContainer && ancestor.contains(detailsContainer))
    ) {
      break;
    }

    const icon = ancestor.querySelector(DIETARY_ICON_SELECTOR);
    if (icon && isElementVisible(icon) && !el.contains(icon)) {
      return true;
    }

    ancestor = ancestor.parentElement;
  }
  return false;
}

function computeSlugMatchBonus(text: string, productSlug?: string): number {
  if (!productSlug) {
    return 0;
  }
  const lowerText = text.toLowerCase();
  const tokens = productSlug
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3);

  if (tokens.length === 0) {
    return 0;
  }

  let matched = 0;
  for (const token of tokens) {
    if (lowerText.includes(token)) {
      matched += 1;
    }
  }

  return matched > 0 ? Math.min(4, matched * 2) : 0;
}

function collectDietarySiblingCandidates(
  root: Element,
  detailsContainer?: Element | null,
): Element[] {
  const candidates: Element[] = [];
  const icons = Array.from(root.querySelectorAll(DIETARY_ICON_SELECTOR));

  for (const icon of icons) {
    if (isExcludedElement(icon, detailsContainer)) {
      continue;
    }

    let wrapper = icon.parentElement;
    for (let step = 0; step < 3 && wrapper; step += 1) {
      if (wrapper === root || wrapper.tagName === 'BODY') break;
      const children = Array.from(wrapper.children).filter(
        (child) => isElementVisible(child) && child !== icon && !child.contains(icon),
      );
      if (children.length > 0) {
        for (const sibling of children) {
          const nestedTarget = sibling.querySelector(
            '[class*="tw-font-extrabold"], [class*="tw-text-500"], [class*="tw-line-clamp"], [data-pf="reset"]',
          );
          if (nestedTarget) {
            candidates.push(nestedTarget);
          }
          candidates.push(sibling);
        }
        break;
      }
      wrapper = wrapper.parentElement;
    }
  }

  return candidates;
}

function scoreTitleCandidate(
  el: Element,
  root: Element,
  options: ExtractBlinkitTitleOptions,
): { text: string; score: number } | null {
  if (isExcludedElement(el, options.detailsContainer)) {
    return null;
  }

  // Anchor tags on Blinkit PDP are typically brand/category navigation links rather than the product H1 block
  if (el.tagName === 'A' || el.closest('a')) {
    return null;
  }

  const text = getReadableText(el);
  if (isLikelyNonTitleText(text)) {
    return null;
  }

  const classAttr = el.getAttribute('class') ?? '';
  let score = 0;

  if (el.closest('[role="button"][data-pf="reset"]')) {
    score += 5;
  }
  if (/\btw-font-extrabold\b|\bfont-extrabold\b/.test(classAttr)) {
    score += 4;
  }
  if (/\btw-text-(?:500|600|700)\b/.test(classAttr)) {
    score += 3;
  } else if (/\btw-text-400\b/.test(classAttr)) {
    score += 1;
  }
  if (/\btw-line-clamp-/.test(classAttr)) {
    score += 3;
  }
  if (el.getAttribute('data-pf') === 'reset') {
    score += 2;
  }
  if (el.children.length === 0) {
    score += 1;
  }
  if (hasNearbyDietaryBadge(el, root, options.detailsContainer)) {
    score += 5;
  }

  score += isPrecedingElement(el, options.detailsContainer);
  score += computeSlugMatchBonus(text, options.productSlug);

  return score >= 4 ? { text, score } : null;
}

function cleanDocumentTitle(rawTitle: string): string {
  const normalized = normalizeText(rawTitle);
  if (!normalized) {
    return '';
  }
  return normalized
    .replace(/\s*[|\-–]\s*blinkit(?:\s+.*)?$/i, '')
    .replace(/^buy\s+(.+?)\s+online(?:\s+at\s+best\s+price.*)?$/i, '$1')
    .trim();
}

/**
 * Extracts the Blinkit product name using semantic headings first, followed by
 * Blinkit's PDP title structure (`role="button"][data-pf="reset"]` + extrabold/line-clamp
 * typography + dietary badge siblings) and document metadata fallbacks.
 */
export function extractBlinkitProductTitle(
  root: Element,
  options: ExtractBlinkitTitleOptions = {},
): string | undefined {
  // 1. Standard semantic headings outside navigation chrome and the details container
  const headings = Array.from(root.querySelectorAll('h1, [role="heading"][aria-level="1"]'));
  for (const heading of headings) {
    if (isExcludedElement(heading, options.detailsContainer)) {
      continue;
    }
    const text = getReadableText(heading);
    if (!isLikelyNonTitleText(text)) {
      return text;
    }
  }

  // 2. Blinkit PDP title elements (`data-pf="reset"` + extrabold/text-500/dietary badge sibling)
  const candidatePool = new Set<Element>([
    ...Array.from(root.querySelectorAll(TITLE_CANDIDATE_SELECTORS)),
    ...collectDietarySiblingCandidates(root, options.detailsContainer),
  ]);

  let bestCandidate: { text: string; score: number } | null = null;
  for (const candidate of candidatePool) {
    const scored = scoreTitleCandidate(candidate, root, options);
    if (!scored) {
      continue;
    }
    if (!bestCandidate || scored.score > bestCandidate.score) {
      bestCandidate = scored;
    }
  }

  if (bestCandidate) {
    return bestCandidate.text;
  }

  // 3. OpenGraph / document.title fallback
  if (typeof document !== 'undefined') {
    const ogTitle = document
      .querySelector('meta[property="og:title"], meta[name="twitter:title"]')
      ?.getAttribute('content');
    const cleanedOg = ogTitle ? cleanDocumentTitle(ogTitle) : '';
    if (cleanedOg && !isLikelyNonTitleText(cleanedOg)) {
      return cleanedOg;
    }

    if (document.title) {
      const cleanedDocTitle = cleanDocumentTitle(document.title);
      if (cleanedDocTitle && !isLikelyNonTitleText(cleanedDocTitle)) {
        return cleanedDocTitle;
      }
    }
  }

  return undefined;
}
