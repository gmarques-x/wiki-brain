<script lang="ts">
  import { onMount } from 'svelte';
  import { fetchSearch } from './api';
  import { SECTION_LABELS, type ArticleSummary, type SearchHit, type SectionId } from './types';

  interface Props {
    recent: ArticleSummary[];
    onSelect: (path: string) => void;
  }

  let { recent, onSelect }: Props = $props();

  let dialogEl = $state<HTMLDialogElement | null>(null);
  let inputEl = $state<HTMLInputElement | null>(null);
  let query = $state('');
  let section = $state<'all' | SectionId>('all');
  let results = $state<SearchHit[]>([]);
  let loading = $state(false);
  let activeIndex = $state(0);
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const filters: { id: 'all' | SectionId; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'wiki', label: 'Wiki' },
    { id: 'projects', label: 'Projects' },
    { id: 'resources', label: 'Resources' },
    { id: 'areas', label: 'Areas' },
    { id: 'sessions', label: 'Sessions' },
  ];

  export function open() {
    if (!dialogEl) return;
    if (!dialogEl.open) {
      dialogEl.showModal();
    }
    activeIndex = 0;
    requestAnimationFrame(() => inputEl?.focus());
  }

  export function close() {
    if (dialogEl?.open) dialogEl.close();
  }

  async function runSearch(q: string, sec: 'all' | SectionId) {
    const trimmed = q.trim();
    if (!trimmed) {
      results = [];
      loading = false;
      return;
    }
    loading = true;
    try {
      results = await fetchSearch(trimmed, sec);
      activeIndex = 0;
    } finally {
      loading = false;
    }
  }

  function scheduleSearch() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      void runSearch(query, section);
    }, 90);
  }

  function pick(articlePath: string) {
    close();
    query = '';
    results = [];
    onSelect(articlePath);
  }

  function visibleItems(): { path: string; title: string; section: SectionId; snippet: string }[] {
    if (query.trim()) {
      return results.map((r) => ({
        path: r.path,
        title: r.title,
        section: r.section,
        snippet: r.snippet,
      }));
    }
    const base = section === 'all' ? recent : recent.filter((r) => r.section === section);
    return base.slice(0, 8).map((r) => ({
      path: r.path,
      title: r.title,
      section: r.section,
      snippet: r.excerpt,
    }));
  }

  function handleKeydown(e: KeyboardEvent) {
    const items = visibleItems();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (items.length > 0) activeIndex = (activeIndex + 1) % items.length;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length > 0) activeIndex = (activeIndex - 1 + items.length) % items.length;
    } else if (e.key === 'Enter') {
      const target = items[activeIndex];
      if (target) {
        e.preventDefault();
        pick(target.path);
      }
    }
  }

  onMount(() => {
    if (!dialogEl) return;
    // Light-dismiss fallback for browsers without native closedby support (Safari)
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        if (!dialogEl) return false;
        const r = dialogEl.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) close();
      };
      dialogEl.addEventListener('pointerdown', onDown);
      dialogEl.addEventListener('pointerup', onUp);
      return () => {
        dialogEl?.removeEventListener('pointerdown', onDown);
        dialogEl?.removeEventListener('pointerup', onUp);
      };
    }
  });
</script>

<dialog
  bind:this={dialogEl}
  class="search-dialog"
  {...({ closedby: 'any' } as Record<string, string>)}
  aria-label="Search wiki-brain"
  onclose={() => {
    if (dialogEl) dialogEl.returnValue = '';
  }}
>
  <div class="search-head">
    <!-- svelte-ignore a11y_autofocus -->
    <input
      bind:this={inputEl}
      class="search-input"
      type="search"
      placeholder="Search topics, commands, projects (e.g. mac vm, godot, smb)..."
      bind:value={query}
      oninput={scheduleSearch}
      onkeydown={handleKeydown}
      autofocus
    />
    <button type="button" class="search-close-btn" onclick={close}>Close</button>
  </div>

  <div class="search-filters" role="group" aria-label="Filter by section">
    {#each filters as f}
      <button
        type="button"
        aria-pressed={section === f.id}
        onclick={() => {
          section = f.id;
          void runSearch(query, section);
        }}
      >
        {f.label}
      </button>
    {/each}
  </div>

  <div class="search-results">
    {#if loading}
      <p class="search-empty">Searching...</p>
    {:else if visibleItems().length === 0}
      <p class="search-empty">
        {#if query.trim()}
          No articles matched "{query.trim()}".
        {:else}
          No articles indexed in this section yet.
        {/if}
      </p>
    {:else}
      {#each visibleItems() as item, idx (item.path)}
        <button
          type="button"
          class="search-hit"
          class:selected={idx === activeIndex}
          onmouseenter={() => (activeIndex = idx)}
          onclick={() => pick(item.path)}
        >
          <div class="search-hit-top">
            <span class="search-hit-title">{item.title}</span>
            <span class="search-hit-section">{SECTION_LABELS[item.section]}</span>
          </div>
          {#if item.snippet}
            <span class="search-hit-snippet">{item.snippet}</span>
          {/if}
        </button>
      {/each}
    {/if}
  </div>
</dialog>
