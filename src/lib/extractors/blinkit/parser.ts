import { getReadableText, isElementVisible, normalizeAttributeKey, normalizeText } from '@/lib/dom/text';
import { createLogger } from '@/lib/logger';
import type { BlinkitProductAttributes } from '@/schemas/blinkit';

const logger = createLogger('blinkit-parser');

export type DuplicateKeyStrategy = 'suffix' | 'first' | 'last' | 'join';

export interface ParseAttributesOptions {
  /** Elements (such as the "View more details" toggle button) to exclude from parsing. */
  excludeElements?: Element[];
  /** Strategy when distinct non-empty values share the same attribute title. Defaults to `'suffix'`. */
  duplicateStrategy?: DuplicateKeyStrategy;
  /** Emit info/warn logs for this parse pass. Set false for internal DOM probes. Defaults to `false`. */
  logResults?: boolean;
}

export interface RawAttributePair {
  title: string;
  value: string;
}

export interface ParseAttributesResult {
  attributes: BlinkitProductAttributes;
  warnings: string[];
  rawPairCount: number;
}

const IGNORED_TITLES = new Set([
  'view more details',
  'view less details',
  'show more details',
  'show less details',
  'more details',
  'hide details',
  'product details',
]);

const MAX_KEY_LENGTH = 100;

function isExcluded(el: Element, excludedSet: Set<Element>): boolean {
  for (const excluded of excludedSet) {
    if (el === excluded || excluded.contains(el)) {
      return true;
    }
  }
  return false;
}

function getVisibleElements(el: Element, excludedSet: Set<Element>): Element[] {
  return Array.from(el.children).filter(
    (child) => !isExcluded(child, excludedSet) && isElementVisible(child),
  );
}

function getVisibleContentChildren(el: Element, excludedSet: Set<Element>): Element[] {
  return getVisibleElements(el, excludedSet).filter(
    (child) => getReadableText(child).length > 0,
  );
}

function extractPairText(
  titleEl: Element,
  valueEl: Element,
  warnings: string[],
): RawAttributePair | null {
  const title = normalizeAttributeKey(getReadableText(titleEl));
  const value = normalizeText(getReadableText(valueEl));

  if (!title && !value) {
    return null;
  }

  if (!title) {
    warnings.push(`Skipped value "${value.slice(0, 60)}" with missing title`);
    return null;
  }

  if (!value) {
    warnings.push(`Skipped attribute "${title}" with missing value`);
    return null;
  }

  if (IGNORED_TITLES.has(title.toLowerCase()) || IGNORED_TITLES.has(value.toLowerCase())) {
    return null;
  }

  if (title.length > MAX_KEY_LENGTH) {
    return null;
  }

  return { title, value };
}

/**
 * Strategy 1: Semantic definition lists (`<dl>` -> `<dt>`/`<dd>`) and 2-cell table rows (`<tr>`).
 */
function extractSemanticPairs(
  container: Element,
  excludedSet: Set<Element>,
  warnings: string[],
): RawAttributePair[] {
  const pairs: RawAttributePair[] = [];

  for (const dl of Array.from(container.querySelectorAll('dl'))) {
    if (isExcluded(dl, excludedSet) || !isElementVisible(dl)) continue;
    const children = getVisibleElements(dl, excludedSet);
    let currentTerm: Element | null = null;

    for (const child of children) {
      const tag = child.tagName.toUpperCase();
      if (tag === 'DT') {
        currentTerm = child;
      } else if (tag === 'DD' && currentTerm) {
        const pair = extractPairText(currentTerm, child, warnings);
        if (pair) pairs.push(pair);
        currentTerm = null;
      }
    }
  }

  for (const tr of Array.from(container.querySelectorAll('tr'))) {
    if (isExcluded(tr, excludedSet) || !isElementVisible(tr)) continue;
    const cells = getVisibleElements(tr, excludedSet).filter((c) => {
      const tag = c.tagName.toUpperCase();
      return tag === 'TH' || tag === 'TD';
    });
    if (cells.length === 2 && cells[0] && cells[1]) {
      const pair = extractPairText(cells[0], cells[1], warnings);
      if (pair) pairs.push(pair);
    }
  }

  return pairs;
}

/**
 * Checks whether an element contains nested 2-element row structures,
 * preventing outer layout wrappers from being misread as a single Title or Value cell.
 */
function containsNestedRowPairs(el: Element, excludedSet: Set<Element>, threshold = 2): boolean {
  let nestedTwoChildCount = 0;
  for (const descendant of Array.from(el.querySelectorAll('*'))) {
    if (isExcluded(descendant, excludedSet)) continue;
    if (getVisibleContentChildren(descendant, excludedSet).length === 2) {
      nestedTwoChildCount += 1;
      if (nestedTwoChildCount >= threshold) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Strategy 2: Two-child row elements (e.g., `<div><span>Type</span><span>Chips</span></div>`
 * or stacked two-element blocks `<div class="row"><p>Type</p><p>Chips</p></div>`).
 */
function extractTwoChildRowPairs(
  container: Element,
  excludedSet: Set<Element>,
  warnings: string[],
): RawAttributePair[] {
  const pairs: RawAttributePair[] = [];
  const candidates = [container, ...Array.from(container.querySelectorAll('*'))];
  const matchedNodes = new Set<Element>();

  for (const row of candidates) {
    if (isExcluded(row, excludedSet) || !isElementVisible(row)) continue;

    // Skip descendants of an already matched pair row
    let insideMatched = false;
    for (const matched of matchedNodes) {
      if (matched.contains(row)) {
        insideMatched = true;
        break;
      }
    }
    if (insideMatched) continue;

    const visibleElements = getVisibleElements(row, excludedSet);
    const visibleChildren = visibleElements.filter((child) => getReadableText(child).length > 0);

    // Handle standard 2-content-child rows, as well as 2-cell rows where one cell is empty
    const candidatePair =
      visibleChildren.length === 2
        ? visibleChildren
        : visibleElements.length === 2 && visibleChildren.length === 1
          ? visibleElements
          : null;

    if (!candidatePair) continue;

    const [first, second] = candidatePair;
    if (!first || !second) continue;

    // If one side is empty, require neither side to contain nested 2-child rows so outer layout spacers are skipped
    const threshold = visibleChildren.length === 1 ? 1 : 2;
    if (
      containsNestedRowPairs(first, excludedSet, threshold) ||
      containsNestedRowPairs(second, excludedSet, threshold)
    ) {
      continue;
    }

    const pair = extractPairText(first, second, warnings);
    if (pair) {
      pairs.push(pair);
      matchedNodes.add(row);
    }
  }

  return pairs;
}

/**
 * Strategy 3: Sequential sibling pairs inside a flat container
 * (e.g., `<div><span>Type</span><span>Chips</span><span>Unit</span><span>50g</span></div>`).
 */
function extractSequentialSiblingPairs(
  container: Element,
  excludedSet: Set<Element>,
  warnings: string[],
): RawAttributePair[] {
  const candidates = [container, ...Array.from(container.querySelectorAll('*'))];

  for (const el of candidates) {
    if (isExcluded(el, excludedSet) || !isElementVisible(el)) continue;
    const children = getVisibleContentChildren(el, excludedSet);
    if (children.length < 4 || children.length % 2 !== 0) continue;

    const leafChildren = children.every(
      (child) => !containsNestedRowPairs(child, excludedSet),
    );
    if (!leafChildren) continue;

    const pairs: RawAttributePair[] = [];
    for (let i = 0; i < children.length; i += 2) {
      const titleEl = children[i];
      const valueEl = children[i + 1];
      if (!titleEl || !valueEl) continue;
      const pair = extractPairText(titleEl, valueEl, warnings);
      if (pair) pairs.push(pair);
    }

    if (pairs.length >= 2) {
      return pairs;
    }
  }

  return [];
}

/**
 * Deduplicates and resolves colliding keys according to `duplicateStrategy`.
 */
function buildAttributesRecord(
  pairs: RawAttributePair[],
  strategy: DuplicateKeyStrategy,
  warnings: string[],
): BlinkitProductAttributes {
  const attributes: BlinkitProductAttributes = {};

  for (const { title, value } of pairs) {
    const existing = attributes[title];

    if (existing === undefined) {
      attributes[title] = value;
      continue;
    }

    if (existing === value) {
      // Identical duplicate (e.g. responsive DOM node) — deduplicate cleanly
      continue;
    }

    warnings.push(`Duplicate title "${title}" encountered with differing value`);

    switch (strategy) {
      case 'first':
        break;
      case 'last':
        attributes[title] = value;
        break;
      case 'join':
        attributes[title] = `${existing}; ${value}`;
        break;
      case 'suffix': {
        let index = 2;
        let candidateKey = `${title} (${index})`;
        while (attributes[candidateKey] !== undefined) {
          if (attributes[candidateKey] === value) {
            candidateKey = '';
            break;
          }
          index += 1;
          candidateKey = `${title} (${index})`;
        }
        if (candidateKey) {
          attributes[candidateKey] = value;
        }
        break;
      }
    }
  }

  return attributes;
}

/**
 * Extracts structured `Title -> Value` product attributes from a Blinkit details container.
 */
export function parseBlinkitDetailsContainer(
  container: Element,
  options: ParseAttributesOptions = {},
): ParseAttributesResult {
  const warnings: string[] = [];
  const excludedSet = new Set<Element>(options.excludeElements ?? []);
  const duplicateStrategy = options.duplicateStrategy ?? 'suffix';

  // Ignore interactive toggle buttons inside the container
  for (const btn of Array.from(container.querySelectorAll('button, [role="button"]'))) {
    const label = getReadableText(btn).toLowerCase();
    if (IGNORED_TITLES.has(label)) {
      excludedSet.add(btn);
    }
  }

  let strategyUsed: 'semantic' | 'two-child-rows' | 'sequential-siblings' | 'none' = 'none';
  let pairs = extractSemanticPairs(container, excludedSet, warnings);
  if (pairs.length > 0) {
    strategyUsed = 'semantic';
  }

  if (pairs.length === 0) {
    pairs = extractTwoChildRowPairs(container, excludedSet, warnings);
    if (pairs.length > 0) {
      strategyUsed = 'two-child-rows';
    }
  }

  if (pairs.length === 0) {
    pairs = extractSequentialSiblingPairs(container, excludedSet, warnings);
    if (pairs.length > 0) {
      strategyUsed = 'sequential-siblings';
    }
  }

  const attributes = buildAttributesRecord(pairs, duplicateStrategy, warnings);

  if (options.logResults) {
    logger.info('Parsed Blinkit details container', {
      strategyUsed,
      rawPairCount: pairs.length,
      uniqueAttributeCount: Object.keys(attributes).length,
      warningCount: warnings.length,
    });

    if (warnings.length > 0) {
      logger.warn('Parser warnings encountered', warnings);
    }
  }

  return {
    attributes,
    warnings,
    rawPairCount: pairs.length,
  };
}
