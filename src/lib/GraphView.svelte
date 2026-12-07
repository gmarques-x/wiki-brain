<script lang="ts">
  import { SECTION_LABELS, type GraphData, type SectionId } from './types';

  interface Props {
    graph: GraphData;
    onSelect: (path: string) => void;
  }

  let { graph, onSelect }: Props = $props();
  let hoveredId = $state<string | null>(null);
  let hideSessions = $state(true);

  const SECTION_COLORS: Record<SectionId, string> = {
    wiki: '#1f6f5b',
    projects: '#2563eb',
    resources: '#7c3aed',
    areas: '#d97706',
    sessions: '#64748b',
    inbox: '#475569',
  };

  interface PositionedNode {
    id: string;
    title: string;
    section: SectionId;
    degree: number;
    x: number;
    y: number;
    r: number;
  }

  const layout = $derived.by(() => {
    const filteredNodes = hideSessions
      ? graph.nodes.filter((n) => n.section !== 'sessions')
      : graph.nodes;
    const allowed = new Set(filteredNodes.map((n) => n.id));
    const filteredEdges = graph.edges.filter((e) => allowed.has(e.source) && allowed.has(e.target));

    const width = 1120;
    const height = 720;
    const cx = width / 2;
    const cy = height / 2;

    const rings: Record<SectionId, number> = {
      wiki: 105,
      projects: 225,
      resources: 295,
      areas: 320,
      inbox: 330,
      sessions: 345,
    };

    const grouped = new Map<SectionId, typeof filteredNodes>();
    for (const n of filteredNodes) {
      const list = grouped.get(n.section) ?? [];
      list.push(n);
      grouped.set(n.section, list);
    }

    const positioned: PositionedNode[] = [];
    const posMap = new Map<string, PositionedNode>();
    const order: SectionId[] = ['wiki', 'projects', 'resources', 'areas', 'inbox', 'sessions'];

    let sectorOffset = 0.25;
    for (const sec of order) {
      const list = grouped.get(sec) ?? [];
      if (list.length === 0) continue;
      const radius = rings[sec];
      list.forEach((n, i) => {
        const angle = sectorOffset + (i / Math.max(1, list.length)) * Math.PI * 2;
        const radialOffset = (i % 2 === 0 ? -1 : 1) * 26;
        const x = cx + Math.cos(angle) * (radius + radialOffset) * 1.38;
        const y = cy + Math.sin(angle) * (radius + radialOffset) * 0.92;
        const node: PositionedNode = {
          id: n.id,
          title: n.title,
          section: n.section,
          degree: n.degree,
          x,
          y,
          r: Math.min(13, 6 + Math.sqrt(n.degree + 1) * 2.1),
        };
        positioned.push(node);
        posMap.set(n.id, node);
      });
      sectorOffset += 0.6;
    }

    // Light collision relaxation so adjacent nodes and labels never overlap
    for (let iter = 0; iter < 45; iter++) {
      for (let i = 0; i < positioned.length; i++) {
        for (let j = i + 1; j < positioned.length; j++) {
          const a = positioned[i];
          const b = positioned[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minX = 128;
          const minY = 34;
          if (Math.abs(dx) < minX && Math.abs(dy) < minY) {
            const pushX = ((dx >= 0 ? 1 : -1) * (minX - Math.abs(dx))) * 0.12;
            const pushY = ((dy >= 0 ? 1 : -1) * (minY - Math.abs(dy))) * 0.22;
            a.x -= pushX;
            b.x += pushX;
            a.y -= pushY;
            b.y += pushY;
          }
        }
      }
      for (const n of positioned) {
        n.x = Math.max(85, Math.min(width - 85, n.x));
        n.y = Math.max(36, Math.min(height - 36, n.y));
      }
    }

    return { width, height, nodes: positioned, posMap, edges: filteredEdges };
  });

  function isConnected(nodeId: string): boolean {
    if (!hoveredId) return true;
    if (hoveredId === nodeId) return true;
    return layout.edges.some(
      (e) =>
        (e.source === hoveredId && e.target === nodeId) ||
        (e.target === hoveredId && e.source === nodeId),
    );
  }
</script>

<div class="graph-stage">
  <div class="graph-toolbar">
    <div>
      <h1 style="margin: 0; font-size: 1.5rem; letter-spacing: -0.02em;">Knowledge Graph</h1>
      <p style="margin: 0.2rem 0 0; color: var(--muted); font-size: var(--text-sm);">
        {layout.nodes.length} articles · {layout.edges.length} links — click any node to open
      </p>
    </div>

    <label style="display: inline-flex; align-items: center; gap: 0.45rem; font-size: var(--text-sm); cursor: pointer;">
      <input type="checkbox" bind:checked={hideSessions} />
      Focus on evergreen notes (hide dated sessions)
    </label>
  </div>

  <svg
    class="graph-svg"
    viewBox="0 0 {layout.width} {layout.height}"
    role="img"
    aria-label="Second Brain knowledge graph"
  >
    {#each layout.edges as edge}
      {@const a = layout.posMap.get(edge.source)}
      {@const b = layout.posMap.get(edge.target)}
      {#if a && b}
        {@const active = !hoveredId || hoveredId === edge.source || hoveredId === edge.target}
        <line
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke="var(--border)"
          stroke-width={active && hoveredId ? 1.8 : 1}
          opacity={active ? 0.85 : 0.14}
        />
      {/if}
    {/each}

    {#each layout.nodes as node (node.id)}
      {@const highlighted = isConnected(node.id)}
      <g
        transform="translate({node.x}, {node.y})"
        style="cursor: pointer;"
        opacity={highlighted ? 1 : 0.22}
        role="button"
        tabindex="0"
        aria-label={`Open ${node.title} (${SECTION_LABELS[node.section]})`}
        onmouseenter={() => (hoveredId = node.id)}
        onmouseleave={() => (hoveredId = null)}
        onclick={() => onSelect(node.id)}
        onkeydown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(node.id);
          }
        }}
      >
        <circle
          r={node.r}
          fill={SECTION_COLORS[node.section]}
          stroke="var(--surface)"
          stroke-width="2"
        />
        <text
          y={node.r + 14}
          text-anchor="middle"
          fill="var(--text)"
          font-size="11.5"
          font-weight={node.section === 'wiki' ? '600' : '400'}
        >
          {node.title.length > 26 ? `${node.title.slice(0, 24)}...` : node.title}
        </text>
      </g>
    {/each}
  </svg>
</div>
