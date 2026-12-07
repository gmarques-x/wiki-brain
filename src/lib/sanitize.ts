const ALLOWED_ELEMENTS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'br', 'hr', 'blockquote', 'aside', 'div', 'span',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'a', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'mark', 'code', 'pre', 'kbd',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'figure', 'figcaption', 'img', 'button', 'input', 'details', 'summary',
];

const ALLOWED_ATTRIBUTES = [
  'id', 'class', 'href', 'title', 'target', 'rel',
  'src', 'alt', 'loading', 'type', 'checked', 'disabled',
  'data-article-path', 'data-copy-code',
];

let domPurifyPromise: Promise<{ sanitize: (html: string, cfg: Record<string, unknown>) => string }> | null = null;

function loadDomPurify() {
  domPurifyPromise ??= import('dompurify').then((m) => m.default ?? m);
  return domPurifyPromise;
}

export async function safeSetArticleHtml(el: HTMLElement, html: string): Promise<void> {
  const proto = Element.prototype as unknown as Record<string, unknown>;
  if ('setHTML' in proto && typeof proto.setHTML === 'function') {
    (el as unknown as { setHTML: (h: string, opts?: unknown) => void }).setHTML(html, {
      sanitizer: {
        elements: ALLOWED_ELEMENTS,
        attributes: ALLOWED_ATTRIBUTES,
      },
    });
    return;
  }

  const DOMPurify = await loadDomPurify();
  el.innerHTML = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [...ALLOWED_ELEMENTS, '#text'],
    ALLOWED_ATTR: ALLOWED_ATTRIBUTES,
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: true,
    KEEP_CONTENT: false,
  });
}
