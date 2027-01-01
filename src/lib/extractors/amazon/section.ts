import { waitForDomCondition } from '@/lib/dom/observer';
import { getReadableText, isElementVisible } from '@/lib/dom/text';
import { createLogger } from '@/lib/logger';
import { cleanAmazonText } from './parser';

const logger = createLogger('amazon-section');

const EXPANDABLE_SECTION_PROMPT_RE =
  /^(top highlights|item details|measurements|product details|product specifications|technical details|additional information|features & specs|about this item|see more|show more|see more product details)$/i;

const RELEVANT_TAB_RE =
  /^(item details|measurements|product details|specifications|technical details|additional information|highlights)$/i;

const EXCLUDED_REGIONS_SELECTOR =
  'header, nav, footer, #navbar, #nav-main, #reviewsMedley, #cr-widget, #ask_feature_div, #sims-consolidated, #rhf, #anonCarousel';

const DETAIL_CONTAINER_SELECTORS = [
  '#productOverview_feature_div',
  '#prodDetails',
  '#productDetails_feature_div',
  '#detailBullets_feature_div',
  '#detailBulletsWrapper_feature_div',
  '#productDetails_techSpec_section_1',
  '#productDetails_techSpec_section_2',
  '#productDetails_detailBullets_sections1',
  '#productDetails_db_sections',
  '#itemDetails',
  '#measurements',
];

export interface AmazonDomReadyResult {
  status: 'ready' | 'title_not_found' | 'aborted';
  productTitle?: string;
  usedTitleFallback?: boolean;
  expandedSections: number;
  detailContainers: Element[];
  importantInfoContainer: Element | null;
  expanderTriggers: Element[];
}

function isInsideExcludedRegion(el: Element): boolean {
  return Boolean(el.closest(EXCLUDED_REGIONS_SELECTOR));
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
 * Extracts Amazon product title primarily from `#title_feature_div #productTitle`,
 * with semantic `#productTitle`, `<h1>`, and document/meta title fallbacks.
 */
export function extractAmazonProductTitle(root: Element): {
  title: string | null;
  usedFallback: boolean;
} {
  const primarySelectors = [
    '#title_feature_div #productTitle',
    '#titleSection #productTitle',
    '#productTitle',
  ];

  for (const selector of primarySelectors) {
    const el = root.querySelector(selector);
    if (el && isElementVisible(el)) {
      const text = cleanAmazonText(getReadableText(el));
      if (text) {
        return { title: text, usedFallback: false };
      }
    }
  }

  const h1Selectors = [
    '#title_feature_div h1',
    '#titleSection h1',
    '#centerCol h1',
    'main h1',
    'h1',
  ];
  for (const selector of h1Selectors) {
    for (const el of Array.from(root.querySelectorAll(selector))) {
      if (!isElementVisible(el) || isInsideExcludedRegion(el)) continue;
      const text = cleanAmazonText(getReadableText(el));
      if (text) {
        return { title: text, usedFallback: true };
      }
    }
  }

  const doc = root.ownerDocument;
  const ogTitle = doc?.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim();
  if (ogTitle) {
    return {
      title: cleanAmazonText(ogTitle.replace(/\s*:\s*Amazon\.in.*$/i, '')),
      usedFallback: true,
    };
  }

  if (doc?.title?.trim()) {
    const cleanedDocTitle = cleanAmazonText(doc.title.replace(/\s*[:|-]\s*Amazon\.in.*$/i, ''));
    if (cleanedDocTitle) {
      return { title: cleanedDocTitle, usedFallback: true };
    }
  }

  return { title: null, usedFallback: false };
}

function findCollapsedExpanders(root: Element): HTMLElement[] {
  const triggers: HTMLElement[] = [];
  const seen = new Set<HTMLElement>();

  const candidates = Array.from(
    root.querySelectorAll(
      'a[data-action="a-expander-toggle"][aria-expanded="false"], [role="button"][aria-expanded="false"], button[aria-expanded="false"]',
    ),
  );

  for (const el of candidates) {
    if (!(el instanceof HTMLElement) || !isElementVisible(el) || isInsideExcludedRegion(el)) {
      continue;
    }

    const promptEl = el.querySelector('.a-expander-prompt') ?? el;
    const label = cleanAmazonText(getReadableText(promptEl));

    const insideDetailsRegion = Boolean(
      el.closest(
        '#prodDetails, #productDetails_feature_div, #detailBullets_feature_div, #productOverview_feature_div, #important-information, #feature-bullets, #itemDetails, #measurements',
      ),
    );

    const generic = /^(see|show) more$/i.test(label);
    if (EXPANDABLE_SECTION_PROMPT_RE.test(label) && (!generic || insideDetailsRegion)) {
      if (!seen.has(el)) {
        seen.add(el);
        triggers.push(el);
      }
    }
  }

  return triggers;
}

function findUnselectedDetailTabs(root: Element): HTMLElement[] {
  const tabs: HTMLElement[] = [];
  const candidates = Array.from(
    root.querySelectorAll('[role="tab"][aria-selected="false"], .a-tabs [data-action="a-tab"]'),
  );

  for (const el of candidates) {
    if (!(el instanceof HTMLElement) || !isElementVisible(el) || isInsideExcludedRegion(el)) {
      continue;
    }
    const label = cleanAmazonText(getReadableText(el));
    if (label && RELEVANT_TAB_RE.test(label)) {
      tabs.push(el);
    }
  }

  return tabs;
}

function resolveExpanderContentElement(trigger: HTMLElement): Element | null {
  const doc = trigger.ownerDocument;
  const controlledId = trigger.getAttribute('aria-controls');
  if (controlledId && doc) {
    const controlled = doc.getElementById(controlledId);
    if (controlled) return controlled;
  }

  const container = trigger.closest('.a-expander-container, .a-expander-section-container');
  if (container) {
    const content = container.querySelector('.a-expander-content');
    if (content) return content;
  }

  return trigger.nextElementSibling ?? trigger.parentElement?.nextElementSibling ?? null;
}

async function expandTriggerAndWait(
  trigger: HTMLElement,
  root: Element,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<boolean> {
  const label = cleanAmazonText(
    getReadableText(trigger.querySelector('.a-expander-prompt') ?? trigger),
  );
  logger.info('Expanding Amazon collapsible section', { label });

  triggerClick(trigger);

  const waitRes = await waitForDomCondition(
    () => {
      if (trigger.getAttribute('aria-expanded') === 'true') {
        const content = resolveExpanderContentElement(trigger);
        if (!content || (isElementVisible(content) && getReadableText(content).length > 0)) {
          return true;
        }
      }
      const content = resolveExpanderContentElement(trigger);
      if (content && isElementVisible(content) && getReadableText(content).length > 0) {
        return true;
      }
      return false;
    },
    { root, timeoutMs: Math.min(timeoutMs, 2500), signal },
  );

  if (waitRes.status === 'matched') {
    logger.info('Expanded Amazon section rendered content', { label });
    return true;
  }

  logger.warn('Timed out waiting for Amazon section expansion', { label });
  return false;
}

/**
 * Collects Amazon detail containers (Item Details, Measurements, Product Overview,
 * Technical Details, Detail Bullets, and expanded `Top highlights` / `Item details` containers).
 */
export function collectAmazonDetailContainers(root: Element): Element[] {
  const seen = new Set<Element>();

  const addIfUnique = (el: Element | null) => {
    if (!el || !isElementVisible(el) || isInsideExcludedRegion(el)) return;
    // Skip if already covered by an ancestor container in `seen`, OR replace narrower children cleanly
    for (const existing of seen) {
      if (existing === el || existing.contains(el)) return;
    }
    for (const existing of Array.from(seen)) {
      if (el.contains(existing)) {
        seen.delete(existing);
      }
    }
    seen.add(el);
  };

  for (const selector of DETAIL_CONTAINER_SELECTORS) {
    for (const el of Array.from(root.querySelectorAll(selector))) {
      addIfUnique(el);
    }
  }

  // Include expanded `.a-expander-container` sections matching Item Details / Measurements / Top highlights
  for (const trigger of Array.from(
    root.querySelectorAll(
      'a[data-action="a-expander-toggle"], [role="button"][aria-expanded], button[aria-expanded]',
    ),
  )) {
    if (!(trigger instanceof HTMLElement) || isInsideExcludedRegion(trigger)) continue;
    const label = cleanAmazonText(
      getReadableText(trigger.querySelector('.a-expander-prompt') ?? trigger),
    );
    if (!label || !EXPANDABLE_SECTION_PROMPT_RE.test(label)) continue;

    const content = resolveExpanderContentElement(trigger);
    addIfUnique(content);
  }

  return Array.from(seen);
}

/**
 * Locates `#important-information` or a visible heading matching "Important information".
 */
export function findImportantInformationContainer(root: Element): Element | null {
  const byId = root.querySelector('#important-information');
  if (byId && isElementVisible(byId)) {
    return byId;
  }

  for (const heading of Array.from(root.querySelectorAll('h1, h2, h3, [role="heading"]'))) {
    if (!isElementVisible(heading) || isInsideExcludedRegion(heading)) continue;
    const text = cleanAmazonText(getReadableText(heading));
    if (/^important information$/i.test(text)) {
      return heading.parentElement;
    }
  }

  return null;
}

/**
 * Waits for Amazon product title (`#title_feature_div #productTitle`), expands collapsed
 * Item Details / Measurements / Highlights tabs and sections via MutationObserver,
 * and returns all detail containers plus `#important-information`.
 */
export async function prepareAmazonDomSections(options: {
  root: Element;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<AmazonDomReadyResult> {
  const { root, timeoutMs, signal } = options;
  const deadline = Date.now() + timeoutMs;
  const remaining = () => Math.max(0, deadline - Date.now());

  // 1. Wait for product title to render
  const titleWait = await waitForDomCondition(
    () => {
      const resolved = extractAmazonProductTitle(root);
      return resolved.title ? resolved : null;
    },
    { root, timeoutMs, signal },
  );

  if (titleWait.status === 'aborted') {
    return {
      status: 'aborted',
      expandedSections: 0,
      detailContainers: [],
      importantInfoContainer: null,
      expanderTriggers: [],
    };
  }

  if (titleWait.status !== 'matched' || !titleWait.value.title) {
    logger.warn('Could not locate Amazon product title (#title_feature_div #productTitle)');
    return {
      status: 'title_not_found',
      expandedSections: 0,
      detailContainers: [],
      importantInfoContainer: null,
      expanderTriggers: [],
    };
  }

  // 2. Expand collapsed accordion sections (e.g., Top highlights, Item details, Measurements)
  let expandedSections = 0;
  const expanderTriggers = findCollapsedExpanders(root);
  for (const trigger of expanderTriggers) {
    if (!remaining()) break;
    if (!root.contains(trigger) || trigger.getAttribute('aria-expanded') !== 'false') continue;
    if (signal?.aborted) {
      return {
        status: 'aborted',
        expandedSections,
        detailContainers: [],
        importantInfoContainer: null,
        expanderTriggers,
      };
    }
    const expanded = await expandTriggerAndWait(trigger, root, remaining(), signal);
    if (expanded) expandedSections += 1;
  }

  // 3. Activate unselected Item details / Measurements tabs if present
  const unselectedTabs = findUnselectedDetailTabs(root);
  for (const tab of unselectedTabs) {
    if (signal?.aborted || !remaining()) break;
    const tabLabel = cleanAmazonText(getReadableText(tab));
    logger.info('Activating Amazon detail tab', { tabLabel });
    triggerClick(tab);
    const tabRes = await waitForDomCondition(
      () => tab.getAttribute('aria-selected') === 'true' || tab.classList.contains('a-active'),
      { root, timeoutMs: Math.min(remaining(), 2000), signal },
    );
    if (tabRes.status === 'matched') {
      expandedSections += 1;
    }
  }

  // Re-check for any nested expanders revealed inside newly opened tabs
  const nestedExpanders = findCollapsedExpanders(root);
  for (const trigger of nestedExpanders) {
    if (expanderTriggers.includes(trigger)) continue;
    if (signal?.aborted || !remaining()) break;
    const expanded = await expandTriggerAndWait(trigger, root, remaining(), signal);
    if (expanded) expandedSections += 1;
  }

  // A title may hydrate well before any detail rows. Keep the same overall deadline.
  const sections = () => {
    const detailContainers = collectAmazonDetailContainers(root);
    const importantInfoContainer = findImportantInformationContainer(root);
    return { detailContainers, importantInfoContainer };
  };
  const ready = await waitForDomCondition(
    () => {
      const current = sections();
      const hasInfo = current.importantInfoContainer?.querySelector('p, li, h4 + *, h3 + *');
      const hasDetails = current.detailContainers.some(
        (container) =>
          container.querySelector('tr, dt, li, .a-expander-content') || getReadableText(container),
      );
      return hasInfo || hasDetails ? current : null;
    },
    { root, timeoutMs: remaining(), signal },
  );
  if (ready.status === 'aborted') {
    return {
      status: 'aborted',
      expandedSections,
      detailContainers: [],
      importantInfoContainer: null,
      expanderTriggers,
    };
  }
  const { detailContainers, importantInfoContainer } =
    ready.status === 'matched' ? ready.value : sections();

  return {
    status: 'ready',
    productTitle: titleWait.value.title,
    usedTitleFallback: titleWait.value.usedFallback,
    expandedSections,
    detailContainers,
    importantInfoContainer,
    expanderTriggers: [
      ...Array.from(
        root.querySelectorAll(
          'a[data-action="a-expander-toggle"], [role="button"][aria-expanded], button[aria-expanded]',
        ),
      ),
    ],
  };
}
