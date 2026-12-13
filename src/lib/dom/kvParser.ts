import { getReadableText, isElementVisible, normalizeAttributeKey, normalizeText } from '@/lib/dom/text';
import { createLogger } from '@/lib/logger';

export type DuplicateKeyStrategy = 'suffix' | 'first' | 'last' | 'join';

export interface ParseKeyValueOptions {
  /** Elements (such as toggle buttons or section headings) to exclude from parsing. */
  excludeElements?: Element[];
  /** Lowercase normalized titles/labels to ignore when extracting pairs. */
  ignoredTitles?: ReadonlySet<string>;
  /** Strategy when distinct non-empty values share the same attribute title. Defaults to `'suffix'`. */
  duplicateStrategy?: DuplicateKeyStrategy;
  /** Format `<ul>`/`<ol>` list elements inside a value cell as comma-separated items. */
  formatListValues?: boolean;
  /** Emit info/warn logs for this parse pass. Set false for internal DOM probes. Defaults to `false`. */
  logResults?: boolean;
  /** Logger scope name when `logResults` is true. */
  loggerScope?: string;
}

export interface RawAttributePair {
  title: string;
  value: string;
}

export interface ParseKeyValueResult {
  attributes: Record<string, string>;
  warnings: string[];
  rawPairCount: number;
}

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

function extractValueText(valueEl: Element, formatListValues: boolean): string {
  if (formatListValues) {
    const listEl =
      valueEl.tagName === 'UL' || valueEl.tagName === 'OL'
        ? valueEl
        : valueEl.querySelector('ul, ol');

    if (listEl && isElementVisible(listEl)) {
      const items = Array.from(listEl.children)
        .filter((child) => child.tagName === 'LI' && isElementVisible(child))
        .map((li) => normalizeText(getReadableText(li)))
        .filter((text) => text.length > 0);

      if (items.length > 1) {
        return items.join(', ');
      }
    }
  }

  return normalizeText(getReadableText(valueEl));
}

function extractPairText(
  titleEl: Element,
  valueEl: Element,
  warnings: string[],
  ignoredTitles: ReadonlySet<string>,
  formatListValues: boolean,
): RawAttributePair | null {
  const title = normalizeAttributeKey(getReadableText(titleEl));
  const value = extractValueText(valueEl, formatListValues);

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

  if (ignoredTitles.has(title.toLowerCase()) || ignoredTitles.has(value.toLowerCase())) {
    return null;
  }

  if (title.length > MAX_KEY_LENGTH) {
    return null;
  }

  return { title, value };
}

function extractSemanticPairs(
  container: Element,
  excludedSet: Set<Element>,
  warnings: string[],
  ignoredTitles: ReadonlySet<string>,
  formatListValues: boolean,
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
        const pair = extractPairText(
          currentTerm,
          child,
          warnings,
          ignoredTitles,
          formatListValues,
        );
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
      const pair = extractPairText(
        cells[0],
        cells[1],
        warnings,
        ignoredTitles,
        formatListValues,
      );
      if (pair) pairs.push(pair);
    }
  }

  return pairs;
}

function containsNestedRowPairs(el: Element, excludedSet: Set<Element>, threshold = 2): boolean {
  let nestedTwoChildCount = 0;
  for (const node of [el, ...Array.from(el.querySelectorAll('*'))]) {
    if (isExcluded(node, excludedSet)) continue;
    if (getVisibleContentChildren(node, excludedSet).length === 2) {
      nestedTwoChildCount += 1;
      if (nestedTwoChildCount >= threshold) {
        return true;
      }
    }
  }
  return false;
}

function extractTwoChildRowPairs(
  container: Element,
  excludedSet: Set<Element>,
  warnings: string[],
  ignoredTitles: ReadonlySet<string>,
  formatListValues: boolean,
): RawAttributePair[] {
  const pairs: RawAttributePair[] = [];
  const candidates = [container, ...Array.from(container.querySelectorAll('*'))];
  const matchedNodes = new Set<Element>();

  for (const row of candidates) {
    if (isExcluded(row, excludedSet) || !isElementVisible(row)) continue;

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

    // Skip outer wrappers when either side holds multiple sub-rows or both sides are themselves 2-child rows
    const threshold = visibleChildren.length === 1 ? 1 : 2;
    const bothAreRowPairs =
      containsNestedRowPairs(first, excludedSet, 1) &&
      containsNestedRowPairs(second, excludedSet, 1);

    if (
      bothAreRowPairs ||
      containsNestedRowPairs(first, excludedSet, threshold) ||
      containsNestedRowPairs(second, excludedSet, threshold)
    ) {
      continue;
    }

    const pair = extractPairText(first, second, warnings, ignoredTitles, formatListValues);
    if (pair) {
      pairs.push(pair);
      matchedNodes.add(row);
    }
  }

  return pairs;
}

function extractSequentialSiblingPairs(
  container: Element,
  excludedSet: Set<Element>,
  warnings: string[],
  ignoredTitles: ReadonlySet<string>,
  formatListValues: boolean,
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
      const pair = extractPairText(titleEl, valueEl, warnings, ignoredTitles, formatListValues);
      if (pair) pairs.push(pair);
    }

    if (pairs.length >= 2) {
      return pairs;
    }
  }

  return [];
}

function buildAttributesRecord(
  pairs: RawAttributePair[],
  strategy: DuplicateKeyStrategy,
  warnings: string[],
): Record<string, string> {
  const attributes: Record<string, string> = {};

  for (const { title, value } of pairs) {
    const existing = attributes[title];

    if (existing === undefined) {
      attributes[title] = value;
      continue;
    }

    if (existing === value) {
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
 * Class-agnostic DOM parser that extracts `Title -> Value` attribute pairs from a
 * product details container using semantic lists/tables, two-child rows, and sequential siblings.
 */
export function parseKeyValueContainer(
  container: Element,
  options: ParseKeyValueOptions = {},
): ParseKeyValueResult {
  const warnings: string[] = [];
  const excludedSet = new Set<Element>(options.excludeElements ?? []);
  const ignoredTitles = options.ignoredTitles ?? new Set<string>();
  const duplicateStrategy = options.duplicateStrategy ?? 'suffix';
  const formatListValues = options.formatListValues ?? false;

  for (const btn of Array.from(container.querySelectorAll('button, [role="button"]'))) {
    const label = getReadableText(btn).toLowerCase();
    if (ignoredTitles.has(label)) {
      excludedSet.add(btn);
    }
  }

  let strategyUsed: 'semantic' | 'two-child-rows' | 'sequential-siblings' | 'none' = 'none';
  let pairs = extractSemanticPairs(
    container,
    excludedSet,
    warnings,
    ignoredTitles,
    formatListValues,
  );
  if (pairs.length > 0) {
    strategyUsed = 'semantic';
  }

  if (pairs.length === 0) {
    pairs = extractTwoChildRowPairs(
      container,
      excludedSet,
      warnings,
      ignoredTitles,
      formatListValues,
    );
    if (pairs.length > 0) {
      strategyUsed = 'two-child-rows';
    }
  }

  if (pairs.length === 0) {
    pairs = extractSequentialSiblingPairs(
      container,
      excludedSet,
      warnings,
      ignoredTitles,
      formatListValues,
    );
    if (pairs.length > 0) {
      strategyUsed = 'sequential-siblings';
    }
  }

  const attributes = buildAttributesRecord(pairs, duplicateStrategy, warnings);

  if (options.logResults) {
    const logger = createLogger(options.loggerScope ?? 'kv-parser');
    logger.info('Parsed details container', {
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
