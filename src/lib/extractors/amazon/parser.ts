import { parseKeyValueContainer, type DuplicateKeyStrategy } from '@/lib/dom/kvParser';
import {
  getReadableText,
  isElementVisible,
  normalizeAttributeKey,
  normalizeText,
} from '@/lib/dom/text';
import { createLogger } from '@/lib/logger';
import type { AmazonProductAttributes } from '@/schemas/amazon';

export type { DuplicateKeyStrategy };

const logger = createLogger('amazon-parser');

const BIDI_AND_INVISIBLE_RE = /(?:\u200e|\u200f|\u200b|\u200c|\u200d|\ufeff)/g;

const AMAZON_IGNORED_TITLES = new Set([
  'top highlights',
  'item details',
  'measurements',
  'product details',
  'technical details',
  'additional information',
  'important information',
  'see more',
  'see less',
  'show more',
  'show less',
  'customer reviews',
]);

export function cleanAmazonText(raw: string, preserveNewlines = false): string {
  const withoutBidi = raw.replace(BIDI_AND_INVISIBLE_RE, '');
  if (!preserveNewlines) {
    return normalizeText(withoutBidi);
  }
  return withoutBidi
    .split('\n')
    .map((line) => normalizeText(line))
    .filter((line) => line.length > 0)
    .join('\n');
}

export function cleanAmazonKey(raw: string): string {
  return normalizeAttributeKey(raw.replace(BIDI_AND_INVISIBLE_RE, ''));
}

function recordAttributePair(
  attributes: AmazonProductAttributes,
  rawKey: string,
  rawValue: string,
  strategy: DuplicateKeyStrategy,
  warnings: string[],
  preserveNewlines = false,
): boolean {
  const key = cleanAmazonKey(rawKey);
  const value = cleanAmazonText(rawValue, preserveNewlines);

  if (!key && !value) return false;
  if (!key) {
    warnings.push(`Skipped value "${value.slice(0, 60)}" with missing key`);
    return false;
  }
  if (!value) {
    warnings.push(`Skipped attribute "${key}" with missing value`);
    return false;
  }
  if (AMAZON_IGNORED_TITLES.has(key.toLowerCase())) {
    return false;
  }

  const existing = attributes[key];
  if (existing === undefined) {
    attributes[key] = value;
    return true;
  }
  if (existing === value) {
    return false;
  }

  warnings.push(`Duplicate Amazon field "${key}" encountered with differing value`);
  switch (strategy) {
    case 'first':
      return false;
    case 'last':
      attributes[key] = value;
      return true;
    case 'join':
      attributes[key] = `${existing}; ${value}`;
      return true;
    case 'suffix': {
      let idx = 2;
      let candidate = `${key} (${idx})`;
      while (attributes[candidate] !== undefined) {
        if (attributes[candidate] === value) return false;
        idx += 1;
        candidate = `${key} (${idx})`;
      }
      attributes[candidate] = value;
      return true;
    }
  }
}

/**
 * Extracts Amazon `#detailBullets_feature_div` style `<li>` items where the label is in a
 * bold `<span>` followed by either a sibling `<span>` or direct text nodes.
 */
function extractDetailBulletsPairs(
  container: Element,
  attributes: AmazonProductAttributes,
  strategy: DuplicateKeyStrategy,
  warnings: string[],
): number {
  let count = 0;

  for (const li of Array.from(container.querySelectorAll('li'))) {
    if (!isElementVisible(li)) continue;
    const itemWrapper = li.querySelector('.a-list-item') ?? li;
    if (!isElementVisible(itemWrapper)) continue;

    const boldLabel = itemWrapper.querySelector('.a-text-bold, strong, b');
    if (!boldLabel || !isElementVisible(boldLabel)) continue;

    const rawKey = getReadableText(boldLabel);
    if (!rawKey) continue;

    const fullText = cleanAmazonText(getReadableText(itemWrapper));
    const cleanedKeyText = cleanAmazonText(rawKey);
    if (!fullText.startsWith(cleanedKeyText)) continue;

    const remainder = fullText
      .slice(cleanedKeyText.length)
      .replace(/^[\s:]+/, '')
      .trim();
    if (remainder && recordAttributePair(attributes, rawKey, remainder, strategy, warnings)) {
      count += 1;
    }
  }

  return count;
}

/**
 * Parses one or more Amazon Item Details / Measurements / Highlights containers
 * into a unified `Record<string, string>`.
 */
export function parseAmazonItemDetails(
  containers: Element[],
  options: { duplicateStrategy?: DuplicateKeyStrategy; excludeElements?: Element[] } = {},
): { attributes: AmazonProductAttributes; warnings: string[] } {
  const attributes: AmazonProductAttributes = Object.create(null);
  const warnings: string[] = [];
  const strategy = options.duplicateStrategy ?? 'suffix';
  const excludeElements = options.excludeElements ?? [];

  for (const container of containers) {
    if (!isElementVisible(container)) continue;

    const kv = parseKeyValueContainer(container, {
      excludeElements,
      ignoredTitles: AMAZON_IGNORED_TITLES,
      duplicateStrategy: strategy,
      formatListValues: true,
    });

    warnings.push(...kv.warnings);
    for (const [k, v] of Object.entries(kv.attributes)) {
      recordAttributePair(attributes, k, v, strategy, warnings);
    }

    // Fallback/supplement for Amazon `#detailBullets_feature_div` inline-text bullets
    if (
      container.id.includes('detailBullets') ||
      container.querySelector('.a-list-item .a-text-bold')
    ) {
      extractDetailBulletsPairs(container, attributes, strategy, warnings);
    }
  }

  logger.info('Parsed Amazon Item Details & Measurements', {
    containerCount: containers.length,
    attributeCount: Object.keys(attributes).length,
    warningCount: warnings.length,
  });

  return { attributes, warnings };
}

function isHeadingElement(el: Element): boolean {
  const tag = el.tagName.toUpperCase();
  if (/^H[3-6]$/.test(tag)) return true;
  if (tag === 'STRONG' || tag === 'B' || el.classList.contains('a-text-bold')) {
    const text = cleanAmazonText(getReadableText(el));
    return text.endsWith(':') && text.length <= 80;
  }
  return false;
}

/**
 * Parses `#important-information` blocks (`<h4>Heading:</h4>` followed by one or more `<p>` paragraphs).
 */
export function parseAmazonImportantInformation(
  container: Element,
  options: { duplicateStrategy?: DuplicateKeyStrategy } = {},
): { attributes: AmazonProductAttributes; warnings: string[] } {
  const attributes: AmazonProductAttributes = Object.create(null);
  const warnings: string[] = [];
  const strategy = options.duplicateStrategy ?? 'suffix';

  if (!isElementVisible(container)) {
    return { attributes, warnings };
  }

  // Walk heading and value blocks in document order, including nested wrappers.
  let key = '';
  let paragraphs: string[] = [];
  function flush() {
    if (key && paragraphs.length) {
      recordAttributePair(attributes, key, paragraphs.join('\n'), strategy, warnings, true);
    } else if (key) {
      warnings.push(`Important Information field "${key}" has empty content`);
    }
    key = '';
    paragraphs = [];
  }
  function visit(parent: Element) {
    for (const node of Array.from(parent.childNodes)) {
      if (node instanceof Element) {
        if (!isElementVisible(node)) continue;
        if (/^H[1-2]$/.test(node.tagName)) {
          flush();
          continue;
        }
        if (isHeadingElement(node)) {
          flush();
          key = cleanAmazonKey(getReadableText(node));
          continue;
        }
        if (node.querySelector('h1,h2,h3,h4,h5,h6,p,li,b,strong,.a-text-bold')) {
          visit(node);
          continue;
        }
      }
      if (key) {
        const text = cleanAmazonText(getReadableText(node));
        if (text) paragraphs.push(text);
      }
    }
  }
  visit(container);
  flush();

  logger.info('Parsed Amazon Important Information', {
    attributeCount: Object.keys(attributes).length,
    warningCount: warnings.length,
  });

  return { attributes, warnings };
}
