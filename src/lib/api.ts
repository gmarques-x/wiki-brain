import type {
  ArticleDetail,
  GraphData,
  SearchHit,
  VaultIndexResponse,
  WikiTheme,
} from './types';

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Request failed (${res.status}): ${url}`);
  return (await res.json()) as T;
}

export function fetchIndex(): Promise<VaultIndexResponse> {
  return getJson('/api/index');
}

export async function fetchSearch(query: string, section = 'all'): Promise<SearchHit[]> {
  const params = new URLSearchParams({ q: query, section });
  const data = await getJson<{ results: SearchHit[] }>(`/api/search?${params.toString()}`);
  return data.results;
}

export function fetchArticle(articlePath: string): Promise<ArticleDetail> {
  const params = new URLSearchParams({ path: articlePath });
  return getJson(`/api/article?${params.toString()}`);
}

export function fetchGraph(): Promise<GraphData> {
  return getJson('/api/graph');
}

export function fetchTheme(): Promise<WikiTheme> {
  return getJson('/api/theme');
}
