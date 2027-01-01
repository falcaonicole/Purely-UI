const IGNORED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG']);

/**
 * Normalizes whitespace and trims surrounding space.
 */
export function normalizeText(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace(/\s+/g, ' ').trim();
}

/**
 * Checks element visibility without relying on layout-engine-only properties
 * (like `offsetParent`), keeping behavior consistent across Chrome, Safari, and jsdom.
 */
export function isElementVisible(el: Element): boolean {
  if (IGNORED_TAGS.has(el.tagName.toUpperCase())) {
    return false;
  }

  // querySelectorAll can return descendants of hidden accordion panels.
  if (el.closest('[hidden], [aria-hidden="true"]')) {
    return false;
  }

  const inlineStyle = (el as HTMLElement).style;
  if (inlineStyle?.display === 'none' || inlineStyle?.visibility === 'hidden') {
    return false;
  }

  if (typeof getComputedStyle === 'function') {
    try {
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        if (parent.style.display === 'none' || parent.style.visibility === 'hidden') return false;
      }
      const computed = getComputedStyle(el);
      if (computed.display === 'none' || computed.visibility === 'hidden') {
        return false;
      }
    } catch {
      // Ignore detached or synthetic element style lookup failures
    }
  }

  return true;
}

/**
 * Extracts normalized readable text from a DOM subtree while skipping
 * hidden elements, scripts, styles, and decorative SVGs.
 */
export function getReadableText(node: Node | null | undefined): string {
  if (!node) return '';

  if (node.nodeType === Node.TEXT_NODE) {
    return normalizeText(node.textContent);
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as Element;
  if (!isElementVisible(el)) {
    return '';
  }

  const parts: string[] = [];
  for (const child of Array.from(el.childNodes)) {
    const chunk = getReadableText(child);
    if (chunk) {
      parts.push(chunk);
    }
  }

  return normalizeText(parts.join(' '));
}

/**
 * Normalizes an attribute key by stripping trailing colons and collapsing whitespace.
 */
export function normalizeAttributeKey(rawKey: string): string {
  return normalizeText(rawKey).replace(/:+$/, '').trim();
}
