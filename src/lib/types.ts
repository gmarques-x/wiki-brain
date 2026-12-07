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

export interface IndexSection {
  id: SectionId;
  count: number;
  items: ArticleSummary[];
}

export interface VaultIndexResponse {
  vaultExists: boolean;
  totalArticles: number;
  wikiCount: number;
  sections: IndexSection[];
  wikiFeatured: ArticleSummary[];
  recent: ArticleSummary[];
}

export interface GraphData {
  nodes: { id: string; title: string; section: SectionId; category: string; degree: number }[];
  edges: { source: string; target: string; kind: 'wikilink' | 'project' }[];
}

export interface WikiTheme {
  source: 'dotfiles' | 'default';
  id: string;
  name: string;
  mode: 'light' | 'dark' | 'system';
  colors: Record<string, string>;
}

export const SECTION_LABELS: Record<SectionId, string> = {
  wiki: 'Wiki',
  projects: 'Projects',
  resources: 'Resources',
  areas: 'Areas',
  sessions: 'Sessions',
  inbox: 'Inbox',
};
