<script lang="ts">
  import { onMount } from 'svelte';
  import { fetchArticle, fetchGraph, fetchIndex, fetchTheme } from './lib/api';
  import { safeSetArticleHtml } from './lib/sanitize';
  import SearchDialog from './lib/SearchDialog.svelte';
  import GraphView from './lib/GraphView.svelte';
  import {
    SECTION_LABELS,
    type ArticleDetail,
    type GraphData,
    type SectionId,
    type VaultIndexResponse,
    type WikiTheme,
  } from './lib/types';

  type ViewMode = 'home' | 'article' | 'graph';

  let indexData = $state<VaultIndexResponse | null>(null);
  let activeArticle = $state<ArticleDetail | null>(null);
  let graphData = $state<GraphData | null>(null);
  let activeTheme = $state<WikiTheme | null>(null);
  let viewMode = $state<ViewMode>('home');
  let errorMsg = $state<string | null>(null);
  let mobileNavOpen = $state(false);
  let collapsedSections = $state<Record<string, boolean>>({ sessions: true, inbox: true });
  let colorOverride = $state<'auto' | 'light' | 'dark'>('auto');

  let searchDialog: ReturnType<typeof SearchDialog> | undefined;
  let articleBodyEl = $state<HTMLElement | null>(null);

  function applyTheme(theme: WikiTheme) {
    activeTheme = theme;
    const root = document.documentElement;
    if (theme.source === 'dotfiles' && theme.colors && Object.keys(theme.colors).length > 0) {
      const c = theme.colors;
      if (c.bg) root.style.setProperty('--bg', c.bg);
      if (c.bg1) root.style.setProperty('--surface', c.bg1);
      if (c.bg2) root.style.setProperty('--surface-subtle', c.bg2);
      if (c.bg3) root.style.setProperty('--border', c.bg3);
      if (c.fg) root.style.setProperty('--text', c.fg);
      if (c.muted) root.style.setProperty('--muted', c.muted);
      if (c.accent) root.style.setProperty('--accent', c.accent);
      if (c.accent_soft) root.style.setProperty('--accent-soft', c.accent_soft);
      if (theme.mode === 'light' || theme.mode === 'dark') {
        root.setAttribute('data-theme-mode', theme.mode);
      }
    }
  }

  function cycleThemeMode() {
    const order: ('auto' | 'light' | 'dark')[] = ['auto', 'light', 'dark'];
    colorOverride = order[(order.indexOf(colorOverride) + 1) % order.length];
    const root = document.documentElement;
    // Clear dotfiles overrides if user manually cycles light/dark
    for (const prop of ['--bg', '--surface', '--surface-subtle', '--border', '--text', '--muted', '--accent', '--accent-soft']) {
      root.style.removeProperty(prop);
    }
    if (colorOverride === 'auto') {
      root.removeAttribute('data-theme-mode');
      if (activeTheme?.source === 'dotfiles') applyTheme(activeTheme);
    } else {
      root.setAttribute('data-theme-mode', colorOverride);
    }
  }

  async function openArticle(articlePath: string, updateHash = true) {
    errorMsg = null;
    mobileNavOpen = false;
    try {
      const detail = await fetchArticle(articlePath);
      activeArticle = detail;
      viewMode = 'article';
      if (updateHash) {
        window.location.hash = `#/article/${encodeURIComponent(articlePath)}`;
      }
      window.scrollTo({ top: 0 });
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not load article';
    }
  }

  async function openGraph(updateHash = true) {
    mobileNavOpen = false;
    viewMode = 'graph';
    if (updateHash) window.location.hash = '#/graph';
    window.scrollTo({ top: 0 });
    if (!graphData) {
      graphData = await fetchGraph();
    }
  }

  function openHome(updateHash = true) {
    mobileNavOpen = false;
    viewMode = 'home';
    activeArticle = null;
    if (updateHash) window.location.hash = '#/';
    window.scrollTo({ top: 0 });
  }

  async function syncFromHash() {
    const hash = window.location.hash;
    if (hash.startsWith('#/article/')) {
      const target = decodeURIComponent(hash.slice('#/article/'.length));
      if (target) {
        await openArticle(target, false);
        return;
      }
    } else if (hash === '#/graph') {
      await openGraph(false);
      return;
    }
    openHome(false);
  }

  function handleProseClick(e: MouseEvent) {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const copyBtn = target.closest<HTMLButtonElement>('[data-copy-code]');
    if (copyBtn) {
      const codeEl = copyBtn.closest('.code-block')?.querySelector('pre code');
      const text = codeEl?.textContent ?? '';
      if (text && navigator.clipboard) {
        void navigator.clipboard.writeText(text).then(() => {
          copyBtn.textContent = 'Copied';
          setTimeout(() => {
            copyBtn.textContent = 'Copy';
          }, 1400);
        });
      }
      return;
    }

    const link = target.closest<HTMLAnchorElement>('a[data-article-path]');
    if (link) {
      const p = link.getAttribute('data-article-path');
      if (p) {
        e.preventDefault();
        void openArticle(p);
      }
    }
  }

  $effect(() => {
    const el = articleBodyEl;
    const html = activeArticle?.html;
    if (el && html !== undefined) {
      void safeSetArticleHtml(el, html);
    }
  });

  onMount(() => {
    void (async () => {
      try {
        const [idx, theme] = await Promise.all([fetchIndex(), fetchTheme()]);
        indexData = idx;
        applyTheme(theme);
        await syncFromHash();
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : 'Failed to connect to wiki-brain server';
      }
    })();

    const onHashChange = () => void syncFromHash();
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchDialog?.open();
      }
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('keydown', onGlobalKey);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('keydown', onGlobalKey);
    };
  });

  function toggleSection(id: SectionId) {
    collapsedSections = { ...collapsedSections, [id]: !collapsedSections[id] };
  }
</script>

<header class="masthead">
  <div class="masthead-left">
    <button
      type="button"
      class="icon-btn mobile-menu-btn"
      aria-label="Toggle navigation menu"
      onclick={() => (mobileNavOpen = !mobileNavOpen)}
    >
      Menu
    </button>
    <button type="button" class="brand-btn" onclick={() => openHome()}>
      <span class="brand-mark" aria-hidden="true">W</span>
      <span>wiki-brain</span>
    </button>
  </div>

  <button type="button" class="search-trigger" onclick={() => searchDialog?.open()}>
    <span class="search-label-desktop">Search topics, commands, notes...</span>
    <span class="search-label-mobile">Search...</span>
    <span class="kbd-hint">⌘K</span>
  </button>

  <div class="masthead-right">
    <div class="segmented" role="group" aria-label="View mode">
      <button
        type="button"
        aria-pressed={viewMode !== 'graph'}
        onclick={() => (activeArticle ? (viewMode = 'article') : openHome())}
      >
        Articles
      </button>
      <button type="button" aria-pressed={viewMode === 'graph'} onclick={() => void openGraph()}>
        Graph
      </button>
    </div>

    <button
      type="button"
      class="icon-btn"
      title={`Theme mode (${colorOverride})`}
      onclick={cycleThemeMode}
    >
      {colorOverride === 'auto' ? (activeTheme?.source === 'dotfiles' ? activeTheme.name : 'Auto') : colorOverride === 'light' ? 'Light' : 'Dark'}
    </button>
  </div>
</header>

<div class="shell" class:no-right-rail={viewMode !== 'article'}>
  <aside class="left-rail" class:open={mobileNavOpen} aria-label="Vault navigation">
    {#if indexData}
      {#each indexData.sections as sec (sec.id)}
        {#if sec.count > 0}
          <section class="nav-section">
            <button
              type="button"
              class="nav-section-toggle"
              aria-expanded={!collapsedSections[sec.id]}
              onclick={() => toggleSection(sec.id)}
            >
              <span>{SECTION_LABELS[sec.id]}</span>
              <span class="nav-count">{sec.count}</span>
            </button>
            {#if !collapsedSections[sec.id]}
              <ul class="nav-list">
                {#each sec.items as item (item.path)}
                  <li>
                    <button
                      type="button"
                      class="nav-item-btn"
                      class:active={activeArticle?.path === item.path && viewMode === 'article'}
                      title={item.title}
                      onclick={() => void openArticle(item.path)}
                    >
                      {item.title}
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
          </section>
        {/if}
      {/each}
    {/if}
  </aside>

  <main class="main-canvas">
    {#if errorMsg}
      <div class="article-wrap">
        <h1>Could not load content</h1>
        <p>{errorMsg}</p>
      </div>
    {:else if viewMode === 'graph' && graphData}
      <GraphView graph={graphData} onSelect={(p) => void openArticle(p)} />
    {:else if viewMode === 'article' && activeArticle}
      <article class="article-wrap">
        <nav class="breadcrumb" aria-label="Breadcrumb">
          <button type="button" onclick={() => openHome()}>Home</button>
          <span>/</span>
          <span>{SECTION_LABELS[activeArticle.section]}</span>
          {#if activeArticle.category && activeArticle.category !== SECTION_LABELS[activeArticle.section]}
            <span>/</span>
            <span>{activeArticle.category}</span>
          {/if}
        </nav>

        <h1 class="article-title">{activeArticle.title}</h1>

        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="prose" bind:this={articleBodyEl} onclick={handleProseClick}></div>

        {#if activeArticle.related.length > 0}
          <section class="related-footer">
            <h2>Related articles</h2>
            <div class="wiki-grid">
              {#each activeArticle.related as rel (rel.path)}
                <button type="button" class="wiki-card" onclick={() => void openArticle(rel.path)}>
                  <span class="wiki-card-title">{rel.title}</span>
                  <span class="wiki-card-meta">{SECTION_LABELS[rel.section]} · {rel.category}</span>
                </button>
              {/each}
            </div>
          </section>
        {/if}
      </article>
    {:else if indexData}
      <div class="home-wrap">
        <header class="home-header">
          <h1>Personal Knowledge Encyclopedia</h1>
          <p class="home-subtitle">
            {indexData.totalArticles} notes indexed live from your Second Brain vault ({indexData.wikiCount} evergreen wiki guides). Press ⌘K to search any topic or command.
          </p>
        </header>

        {#if indexData.wikiFeatured.length > 0}
          <section class="directory-section">
            <h2>Wiki guides</h2>
            <div class="wiki-grid">
              {#each indexData.wikiFeatured as item (item.path)}
                <button type="button" class="wiki-card" onclick={() => void openArticle(item.path)}>
                  <span class="wiki-card-title">{item.title}</span>
                  <span class="wiki-card-excerpt">{item.excerpt}</span>
                  <span class="wiki-card-meta">{item.category} · Updated {item.updated}</span>
                </button>
              {/each}
            </div>
          </section>
        {/if}

        <section class="directory-section">
          <h2>Recently updated</h2>
          <div class="recent-list">
            {#each indexData.recent as item (item.path)}
              <button type="button" class="recent-row" onclick={() => void openArticle(item.path)}>
                <span class="recent-title">{item.title}</span>
                <span class="recent-section">{SECTION_LABELS[item.section]}</span>
                <span class="recent-date">{item.updated}</span>
              </button>
            {/each}
          </div>
        </section>
      </div>
    {:else}
      <div class="home-wrap">
        <p style="color: var(--muted);">Loading your Second Brain index...</p>
      </div>
    {/if}
  </main>

  {#if viewMode === 'article' && activeArticle}
    <aside class="right-rail" aria-label="Article metadata and navigation">
      <section class="infobox">
        <h2>Article info</h2>
        <dl class="infobox-dl">
          <dt>Section</dt>
          <dd>{SECTION_LABELS[activeArticle.section]}</dd>
          <dt>Category</dt>
          <dd>{activeArticle.category}</dd>
          <dt>Status</dt>
          <dd>{activeArticle.status}</dd>
          {#if activeArticle.project}
            <dt>Project</dt>
            <dd>{activeArticle.project}</dd>
          {/if}
          <dt>Updated</dt>
          <dd>{activeArticle.updated}</dd>
          <dt>Read time</dt>
          <dd>{activeArticle.readingMinutes} min</dd>
          {#if activeArticle.aliases.length > 0}
            <dt>Aliases</dt>
            <dd>{activeArticle.aliases.join(', ')}</dd>
          {/if}
          {#if activeArticle.tags.length > 0}
            <dt>Tags</dt>
            <dd>{activeArticle.tags.join(', ')}</dd>
          {/if}
        </dl>
      </section>

      {#if activeArticle.toc.length > 0}
        <section class="rail-block">
          <h2>On this page</h2>
          <ul class="toc-list">
            {#each activeArticle.toc as h (h.id)}
              <li>
                <a class="toc-link level-{h.level}" href={`#${h.id}`}>{h.text}</a>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if activeArticle.backlinks.length > 0}
        <section class="rail-block">
          <h2>Linked from ({activeArticle.backlinks.length})</h2>
          <ul class="backlink-list">
            {#each activeArticle.backlinks as bl (bl.path)}
              <li>
                <button type="button" class="backlink-btn" onclick={() => void openArticle(bl.path)}>
                  {bl.title}
                </button>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    </aside>
  {/if}
</div>

<SearchDialog
  bind:this={searchDialog}
  recent={indexData?.recent ?? []}
  onSelect={(p) => void openArticle(p)}
/>
