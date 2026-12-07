import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import matter from 'gray-matter';
import { Marked } from 'marked';
import MiniSearch from 'minisearch';

export type SectionId = 'wiki' | 'projects' | 'resources' | 'areas' | 'sessions' | 'inbox';

export interface TocItem {
  id: string;
  level: number;
  text: string;
}

export interface ArticleSummary {
  path: string;
  slug: string;
  title: string;
  section: SectionId;
  category: string;
  type: string;
  status: string;
  project: string;
  aliases: string[];
  tags: string[];
  created: string;
  updated: string;
  readingMinutes: number;
  excerpt: string;
  backlinkCount: number;
}

export interface ArticleDetail extends ArticleSummary {
  html: string;
  toc: TocItem[];
  sources: string[];
  backlinks: { path: string; title: string; section: SectionId }[];
  related: { path: string; title: string; section: SectionId; category: string }[];
}

export interface SearchHit extends ArticleSummary {
  score: number;
  snippet: string;
  matchedTerms: string[];
}

export interface GraphData {
  nodes: { id: string; title: string; section: SectionId; category: string; degree: number }[];
  edges: { source: string; target: string; kind: 'wikilink' | 'project' }[];
}

interface IndexedRecord extends ArticleSummary {
  body: string;
  headingsText: string;
  codeText: string;
  toc: TocItem[];
  sources: string[];
  rawLinks: string[];
  resolvedLinks: string[];
  mtimeMs: number;
}

const IGNORED_DIRS = new Set([
  '.git',
  '.obsidian',
  '.Trash',
  'node_modules',
  '_template',
  'templates',
]);

export function resolveVaultDir(explicit?: string): string {
  const candidates: string[] = [];
  if (explicit) candidates.push(explicit);
  if (process.env.WIKI_BRAIN_VAULT) candidates.push(process.env.WIKI_BRAIN_VAULT);

  const home = os.homedir();
  const sbConfig = path.join(home, '.config', 'second-brain', 'config');
  if (fs.existsSync(sbConfig)) {
    const raw = fs.readFileSync(sbConfig, 'utf8');
    const m = raw.match(/^\s*VAULT_DIR\s*=\s*["']?([^"'\n]+)["']?/m);
    if (m?.[1]) candidates.push(m[1].replace(/^~(?=\/|$)/, home));
  }

  candidates.push(path.join(home, 'Developer', 'second-brain', 'vault'));

  const dotsProfile = path.join(home, '.config', 'dotfiles', 'profile');
  if (fs.existsSync(dotsProfile)) {
    const raw = fs.readFileSync(dotsProfile, 'utf8');
    const m = raw.match(/^\s*CLOUD_ROOT\s*=\s*["']?([^"'\n]+)["']?/m);
    if (m?.[1]) candidates.push(path.join(m[1].replace(/^~(?=\/|$)/, home), 'second-brain'));
  }

  candidates.push(path.join(home, 'My Drive', 'second-brain'));

  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isDirectory()) {
        return fs.realpathSync(c);
      }
    } catch {
      // keep trying
    }
  }
  return candidates[0] ?? path.join(home, 'My Drive', 'second-brain');
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-') || 'section';
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeServerHtml(html: string): string {
  return html
    .replace(/<(script|iframe|object|embed|style|form|meta|base)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|iframe|object|embed|style|meta|base|link)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

function classifySection(relPath: string, fmType: string): SectionId {
  const norm = relPath.replace(/\\/g, '/');
  if (norm.startsWith('05-Wiki/') || fmType === 'wiki') return 'wiki';
  if (norm.startsWith('01-Projects/')) return 'projects';
  if (norm.startsWith('03-Resources/')) return 'resources';
  if (norm.startsWith('02-Areas/')) return 'areas';
  if (norm.startsWith('04-Sessions/')) return 'sessions';
  return 'inbox';
}

function deriveCategory(relPath: string, section: SectionId, fm: Record<string, unknown>): string {
  if (typeof fm.category === 'string' && fm.category.trim()) return fm.category.trim();
  const parts = relPath.split('/');
  if (section === 'projects' && parts.length >= 3) return parts[1];
  if (section === 'sessions' && parts.length >= 3) return parts[1];
  if (section === 'wiki') return 'General';
  if (section === 'resources') return 'Reference';
  if (section === 'areas') return 'Area';
  return 'Overview';
}

function asStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === 'string' && val.trim()) return val.split(',').map((s) => s.trim()).filter(Boolean);
  return [];
}

function formatDate(val: unknown, fallbackMs: number): string {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'string' && val.trim()) return val.trim().slice(0, 10);
  return new Date(fallbackMs).toISOString().slice(0, 10);
}

function stripMarkdownToPlain(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s*\[![A-Z]+\]\s*/gm, '')
    .replace(/^>\s*/gm, '')
    .replace(/[*_~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractExcerpt(body: string): string {
  const cleaned = body
    .replace(/```[\s\S]*?```/g, '')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter((block) => block && !block.startsWith('#') && !block.startsWith('|') && !block.startsWith('---'));
  const first = cleaned[0] ?? '';
  const plain = stripMarkdownToPlain(first);
  return plain.length > 180 ? `${plain.slice(0, 177).trimEnd()}...` : plain;
}

function extractCodeBlocks(body: string): string {
  const matches = [...body.matchAll(/```[^\n]*\n([\s\S]*?)```/g)];
  return matches.map((m) => m[1]).join('\n');
}

function extractHeadings(body: string): TocItem[] {
  const stripped = body.replace(/```[\s\S]*?```/g, '');
  const items: TocItem[] = [];
  const used = new Map<string, number>();
  for (const line of stripped.split('\n')) {
    const m = line.match(/^(#{2,3})\s+(.+?)\s*#*\s*$/);
    if (!m) continue;
    const text = stripMarkdownToPlain(m[2]);
    let base = slugifyHeading(text);
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    if (count > 0) base = `${base}-${count}`;
    items.push({ id: base, level: m[1].length, text });
  }
  return items;
}

function extractWikiLinks(body: string): string[] {
  const stripped = body.replace(/```[\s\S]*?```/g, '');
  const out: string[] = [];
  for (const m of stripped.matchAll(/\[\[([^\]]+)\]\]/g)) {
    const raw = m[1].split('|')[0].split('#')[0].trim();
    if (raw) out.push(raw);
  }
  return out;
}

function walkMarkdown(rootDir: string, currentDir: string, out: { relPath: string; absPath: string; mtimeMs: number }[]): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.md') continue;
    if (IGNORED_DIRS.has(entry.name)) continue;
    const abs = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkMarkdown(rootDir, abs, out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      try {
        const stat = fs.statSync(abs);
        const rel = path.relative(rootDir, abs).replace(/\\/g, '/');
        out.push({ relPath: rel, absPath: abs, mtimeMs: stat.mtimeMs });
      } catch {
        // skip unreadable file
      }
    }
  }
}

export class VaultIndex {
  readonly vaultDir: string;
  private records = new Map<string, IndexedRecord>();
  private lookup = new Map<string, string>();
  private backlinks = new Map<string, { path: string; title: string; section: SectionId }[]>();
  private searchEngine: MiniSearch<Record<string, unknown>> | null = null;
  private lastFingerprint = '';
  private lastCheckMs = 0;

  constructor(vaultDir: string) {
    this.vaultDir = vaultDir;
    this.refresh(true);
  }

  refresh(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastCheckMs < 1500) return;
    this.lastCheckMs = now;

    const files: { relPath: string; absPath: string; mtimeMs: number }[] = [];
    if (fs.existsSync(this.vaultDir)) {
      walkMarkdown(this.vaultDir, this.vaultDir, files);
    }
    files.sort((a, b) => a.relPath.localeCompare(b.relPath));

    const fingerprint = files.map((f) => `${f.relPath}:${Math.floor(f.mtimeMs)}`).join('|');
    if (!force && fingerprint === this.lastFingerprint) return;
    this.lastFingerprint = fingerprint;

    const records = new Map<string, IndexedRecord>();
    const lookup = new Map<string, string>();

    for (const file of files) {
      let raw = '';
      try {
        raw = fs.readFileSync(file.absPath, 'utf8');
      } catch {
        continue;
      }

      let fm: Record<string, unknown> = {};
      let body = raw;
      try {
        const parsed = matter(raw);
        fm = (parsed.data ?? {}) as Record<string, unknown>;
        body = parsed.content;
      } catch {
        // tolerate malformed frontmatter gracefully
      }

      const fmType = typeof fm.type === 'string' ? fm.type.trim().toLowerCase() : '';
      const section = classifySection(file.relPath, fmType);
      const basename = path.basename(file.relPath, '.md');
      const h1Match = body.match(/^#\s+(.+)$/m);
      const rawTitle =
        (typeof fm.title === 'string' && fm.title.trim()) ||
        (h1Match?.[1] ? stripMarkdownToPlain(h1Match[1]) : '') ||
        basename.replace(/[-_]+/g, ' ');
      const title = rawTitle
        .replace(/<\/?USER_REQUEST>/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

      const aliases = asStringArray(fm.aliases);
      const tags = asStringArray(fm.tags);
      const sources = asStringArray(fm.sources);
      const status = typeof fm.status === 'string' && fm.status.trim() ? fm.status.trim() : 'active';
      const project = typeof fm.project === 'string' ? fm.project.trim() : '';
      const category = deriveCategory(file.relPath, section, fm);
      const toc = extractHeadings(body);
      const codeText = extractCodeBlocks(body);
      const plain = stripMarkdownToPlain(body);
      const words = plain ? plain.split(/\s+/).length : 0;
      const readingMinutes = Math.max(1, Math.ceil(words / 220));
      const rawLinks = extractWikiLinks(body);

      const rec: IndexedRecord = {
        path: file.relPath,
        slug: basename,
        title,
        section,
        category,
        type: fmType || section,
        status,
        project,
        aliases,
        tags,
        created: formatDate(fm.created, file.mtimeMs),
        updated: formatDate(fm.updated, file.mtimeMs),
        readingMinutes,
        excerpt: extractExcerpt(body),
        backlinkCount: 0,
        body,
        headingsText: toc.map((t) => t.text).join(' '),
        codeText,
        toc,
        sources,
        rawLinks,
        resolvedLinks: [],
        mtimeMs: file.mtimeMs,
      };
      records.set(file.relPath, rec);

      const keys = [
        file.relPath.toLowerCase(),
        file.relPath.replace(/\.md$/i, '').toLowerCase(),
        basename.toLowerCase(),
        title.toLowerCase(),
        ...aliases.map((a) => a.toLowerCase()),
      ];
      for (const k of keys) {
        if (!lookup.has(k) || section === 'wiki') {
          lookup.set(k, file.relPath);
        }
      }
    }

    const backlinks = new Map<string, { path: string; title: string; section: SectionId }[]>();
    for (const rec of records.values()) {
      const resolved = new Set<string>();
      for (const target of rec.rawLinks) {
        const hit = this.resolveTarget(target, rec.path, lookup, records);
        if (hit && hit !== rec.path) resolved.add(hit);
      }
      rec.resolvedLinks = [...resolved];
      for (const targetPath of rec.resolvedLinks) {
        const list = backlinks.get(targetPath) ?? [];
        list.push({ path: rec.path, title: rec.title, section: rec.section });
        backlinks.set(targetPath, list);
      }
    }

    for (const [p, list] of backlinks.entries()) {
      const rec = records.get(p);
      if (rec) rec.backlinkCount = list.length;
    }

    const engine = new MiniSearch({
      fields: ['title', 'aliasesText', 'tagsText', 'headingsText', 'codeText', 'category', 'plainBody'],
      storeFields: ['path'],
      searchOptions: {
        boost: {
          title: 6,
          aliasesText: 5.5,
          tagsText: 3.5,
          headingsText: 3,
          codeText: 2.2,
          category: 2,
          plainBody: 1,
        },
        prefix: true,
        fuzzy: 0.2,
      },
    });

    engine.addAll(
      [...records.values()].map((r) => ({
        id: r.path,
        path: r.path,
        title: r.title,
        aliasesText: r.aliases.join(' '),
        tagsText: r.tags.join(' '),
        headingsText: r.headingsText,
        codeText: r.codeText,
        category: r.category,
        plainBody: stripMarkdownToPlain(r.body),
      })),
    );

    this.records = records;
    this.lookup = lookup;
    this.backlinks = backlinks;
    this.searchEngine = engine;
  }

  private resolveTarget(
    rawTarget: string,
    fromPath: string,
    lookup: Map<string, string>,
    records: Map<string, IndexedRecord>,
  ): string | null {
    const clean = rawTarget.trim().replace(/\\/g, '/');
    const dir = path.posix.dirname(fromPath);
    if (dir && dir !== '.') {
      const sibling = `${dir}/${clean}.md`;
      if (records.has(sibling)) return sibling;
      const siblingExact = `${dir}/${clean}`;
      if (records.has(siblingExact)) return siblingExact;
    }
    return lookup.get(clean.toLowerCase()) ?? lookup.get(`${clean.toLowerCase()}.md`) ?? null;
  }

  private toSummary(r: IndexedRecord): ArticleSummary {
    return {
      path: r.path,
      slug: r.slug,
      title: r.title,
      section: r.section,
      category: r.category,
      type: r.type,
      status: r.status,
      project: r.project,
      aliases: r.aliases,
      tags: r.tags,
      created: r.created,
      updated: r.updated,
      readingMinutes: r.readingMinutes,
      excerpt: r.excerpt,
      backlinkCount: r.backlinkCount,
    };
  }

  getIndex() {
    this.refresh();
    const all = [...this.records.values()].map((r) => this.toSummary(r));
    const sectionsOrder: SectionId[] = ['wiki', 'projects', 'resources', 'areas', 'sessions', 'inbox'];
    const sections = sectionsOrder.map((id) => {
      const items = all
        .filter((a) => a.section === id)
        .sort((a, b) => (id === 'sessions' ? b.updated.localeCompare(a.updated) : a.title.localeCompare(b.title)));
      return { id, count: items.length, items };
    });

    const recent = [...all]
      .sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title))
      .slice(0, 12);

    const wikiFeatured = all
      .filter((a) => a.section === 'wiki')
      .sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title));

    return {
      vaultExists: fs.existsSync(this.vaultDir),
      totalArticles: all.length,
      wikiCount: wikiFeatured.length,
      sections,
      wikiFeatured,
      recent,
    };
  }

  search(query: string, sectionFilter?: string): SearchHit[] {
    this.refresh();
    const trimmed = query.trim();
    if (!trimmed || !this.searchEngine) return [];

    const rawHits = this.searchEngine.search(trimmed);
    const terms = trimmed.toLowerCase().split(/\s+/).filter(Boolean);

    const results: SearchHit[] = [];
    for (const hit of rawHits) {
      const rec = this.records.get(String(hit.id));
      if (!rec) continue;
      if (sectionFilter && sectionFilter !== 'all' && rec.section !== sectionFilter) continue;

      let sectionBoost = 1;
      if (rec.section === 'wiki') sectionBoost = 1.5;
      else if (rec.section === 'resources' || rec.section === 'projects') sectionBoost = 1.2;

      const exactAliasBoost = rec.aliases.some((a) => a.toLowerCase() === trimmed.toLowerCase()) ? 2.0 : 1;
      const score = Number((hit.score * sectionBoost * exactAliasBoost).toFixed(2));

      results.push({
        ...this.toSummary(rec),
        score,
        snippet: this.buildSnippet(rec, terms),
        matchedTerms: hit.terms ?? terms,
      });
    }

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, 25);
  }

  private buildSnippet(rec: IndexedRecord, terms: string[]): string {
    const plain = stripMarkdownToPlain(rec.body);
    const lower = plain.toLowerCase();
    let idx = -1;
    for (const term of terms) {
      const pos = lower.indexOf(term);
      if (pos !== -1 && (idx === -1 || pos < idx)) idx = pos;
    }
    if (idx === -1) return rec.excerpt;
    const start = Math.max(0, idx - 60);
    const end = Math.min(plain.length, idx + 140);
    const prefix = start > 0 ? '...' : '';
    const suffix = end < plain.length ? '...' : '';
    return `${prefix}${plain.slice(start, end).trim()}${suffix}`;
  }

  getArticle(relPath: string): ArticleDetail | null {
    this.refresh();
    const rec = this.records.get(relPath);
    if (!rec) return null;

    const html = this.renderArticleHtml(rec);
    const backlinks = this.backlinks.get(rec.path) ?? [];
    const related = this.findRelated(rec);

    return {
      ...this.toSummary(rec),
      html,
      toc: rec.toc,
      sources: rec.sources,
      backlinks,
      related,
    };
  }

  private findRelated(rec: IndexedRecord) {
    const tagSet = new Set(rec.tags.map((t) => t.toLowerCase()));
    const scored: { score: number; item: IndexedRecord }[] = [];
    for (const other of this.records.values()) {
      if (other.path === rec.path) continue;
      let score = 0;
      if (rec.resolvedLinks.includes(other.path)) score += 5;
      if (other.resolvedLinks.includes(rec.path)) score += 4;
      if (rec.project && other.project === rec.project) score += 3;
      for (const t of other.tags) {
        if (tagSet.has(t.toLowerCase()) && !['session', 'project', 'auto-indexed', 'resource', 'wiki'].includes(t.toLowerCase())) {
          score += 2;
        }
      }
      if (score > 0) scored.push({ score, item: other });
    }
    scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
    return scored.slice(0, 6).map(({ item }) => ({
      path: item.path,
      title: item.title,
      section: item.section,
      category: item.category,
    }));
  }

  private renderArticleHtml(rec: IndexedRecord): string {
    // Strip leading H1 if it duplicates frontmatter title so page doesn't show double H1
    let md = rec.body.replace(/^\s*#\s+.+\r?\n+/, '');

    // Pre-process [[wikilinks]] outside fenced code blocks
    const parts = md.split(/(```[\s\S]*?```)/g);
    const processed = parts
      .map((chunk, i) => {
        if (i % 2 === 1) return chunk;
        return chunk.replace(/\[\[([^\]]+)\]\]/g, (_m, inner: string) => {
          const [rawTarget, rawAlias] = inner.split('|');
          const cleanTarget = rawTarget.split('#')[0].trim();
          const label = (rawAlias ?? rawTarget).trim();
          const hit = this.resolveTarget(cleanTarget, rec.path, this.lookup, this.records);
          if (hit) {
            return `<a class="wikilink" href="#/article/${encodeURIComponent(hit)}" data-article-path="${escapeHtml(hit)}">${escapeHtml(label)}</a>`;
          }
          return `<span class="wikilink-missing" title="Not yet in vault">${escapeHtml(label)}</span>`;
        });
      })
      .join('');

    const usedIds = new Map<string, number>();
    const articleDir = path.posix.dirname(rec.path);
    const recordsMap = this.records;
    const marked = new Marked({ gfm: true, breaks: false });

    marked.use({
      renderer: {
        heading({ tokens, depth }) {
          const rendered = this.parser.parseInline(tokens);
          const plain = rendered.replace(/<[^>]+>/g, '');
          let id = slugifyHeading(plain);
          const count = usedIds.get(id) ?? 0;
          usedIds.set(id, count + 1);
          if (count > 0) id = `${id}-${count}`;
          return `<h${depth} id="${id}">${rendered}</h${depth}>\n`;
        },
        code({ text, lang }) {
          const safeLang = escapeHtml((lang ?? 'text').split(/\s+/)[0] || 'text');
          const safeCode = escapeHtml(text);
          return (
            `<div class="code-block">` +
            `<div class="code-header"><span class="code-lang">${safeLang}</span>` +
            `<button type="button" class="copy-btn" data-copy-code="true">Copy</button></div>` +
            `<pre><code class="language-${safeLang}">${safeCode}</code></pre>` +
            `</div>\n`
          );
        },
        blockquote({ tokens }) {
          const inner = this.parser.parse(tokens);
          const alertMatch = inner.match(/^<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i);
          if (alertMatch) {
            const kind = alertMatch[1].toLowerCase();
            const label = alertMatch[1][0].toUpperCase() + alertMatch[1].slice(1).toLowerCase();
            const cleaned = inner.replace(/^<p>\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(?:<br\s*\/?>)?/i, '<p>');
            return `<aside class="callout callout-${kind}"><p class="callout-title">${label}</p>${cleaned}</aside>\n`;
          }
          return `<blockquote>${inner}</blockquote>\n`;
        },
        image({ href, title, text }) {
          let src = href ?? '';
          if (src && !/^(https?:|data:|\/api\/)/i.test(src)) {
            const joined = path.posix.normalize(articleDir === '.' ? src : `${articleDir}/${src}`);
            src = `/api/vault-asset?path=${encodeURIComponent(joined)}`;
          }
          const alt = escapeHtml(text ?? '');
          const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
          return `<figure class="article-figure"><img src="${escapeHtml(src)}" alt="${alt}"${titleAttr} loading="lazy" />${alt ? `<figcaption>${alt}</figcaption>` : ''}</figure>`;
        },
        link({ href, title, tokens }) {
          const text = this.parser.parseInline(tokens);
          const safeHref = href ?? '#';
          const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
          if (/^https?:\/\//i.test(safeHref)) {
            return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer"${titleAttr}>${text}</a>`;
          }
          if (safeHref.endsWith('.md') && !safeHref.startsWith('#')) {
            const joined = path.posix.normalize(articleDir === '.' ? safeHref : `${articleDir}/${safeHref}`);
            if (recordsMap.has(joined)) {
              return `<a class="wikilink" href="#/article/${encodeURIComponent(joined)}" data-article-path="${escapeHtml(joined)}"${titleAttr}>${text}</a>`;
            }
          }
          return `<a href="${escapeHtml(safeHref)}"${titleAttr}>${text}</a>`;
        },
      },
    });

    const rawHtml = marked.parse(processed) as string;
    return sanitizeServerHtml(rawHtml);
  }

  getGraph(): GraphData {
    this.refresh();
    const degree = new Map<string, number>();
    const edges: GraphData['edges'] = [];
    const seenEdge = new Set<string>();

    for (const rec of this.records.values()) {
      for (const target of rec.resolvedLinks) {
        const key = [rec.path, target].sort().join('::');
        if (!seenEdge.has(key)) {
          seenEdge.add(key);
          edges.push({ source: rec.path, target, kind: 'wikilink' });
          degree.set(rec.path, (degree.get(rec.path) ?? 0) + 1);
          degree.set(target, (degree.get(target) ?? 0) + 1);
        }
      }
    }

    const nodes = [...this.records.values()].map((r) => ({
      id: r.path,
      title: r.title,
      section: r.section,
      category: r.category,
      degree: degree.get(r.path) ?? 0,
    }));

    return { nodes, edges };
  }

  resolveSafeAsset(relPath: string): string | null {
    const normalized = path.posix.normalize(relPath).replace(/^\/+/, '');
    if (normalized.startsWith('..')) return null;
    const abs = path.resolve(this.vaultDir, normalized);
    const root = path.resolve(this.vaultDir);
    if (!abs.startsWith(root + path.sep)) return null;
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return null;
    return abs;
  }
}
