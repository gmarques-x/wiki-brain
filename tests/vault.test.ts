import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { VaultIndex, sanitizeServerHtml } from '../server/vault';
import { createWikiServer } from '../server/index';

let tmpVault = '';

beforeAll(() => {
  tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-brain-test-'));
  fs.mkdirSync(path.join(tmpVault, '05-Wiki'), { recursive: true });
  fs.mkdirSync(path.join(tmpVault, '01-Projects', 'demo'), { recursive: true });
  fs.mkdirSync(path.join(tmpVault, '04-Sessions', '2026-12'), { recursive: true });

  fs.writeFileSync(
    path.join(tmpVault, '05-Wiki', 'macos-vms-with-tart.md'),
    `---
title: "macOS VMs on Apple Silicon (Tart & UTM)"
type: wiki
category: macOS
status: active
aliases:
  - mac vm
  - tart
created: 2026-12-07
updated: 2026-12-07
tags:
  - wiki
  - macos
  - vm
---

# macOS VMs on Apple Silicon (Tart & UTM)

> [!TIP]
> Use Tart on Apple Silicon for 1-second APFS clones when testing installers.

## Install Tart

\`\`\`bash
brew tap openai/tools
brew install tart
tart create --from-ipsw=latest base-mac
\`\`\`

See also [[overview|Demo Project]].
`,
  );

  fs.writeFileSync(
    path.join(tmpVault, '01-Projects', 'demo', 'overview.md'),
    `---
title: "Demo Project Overview"
type: project
project: demo
status: active
updated: 2026-12-06
tags:
  - project
  - macos
---

# Demo Project Overview

Links back to [[macos-vms-with-tart]].
<script>alert('xss')</script>
`,
  );

  fs.writeFileSync(
    path.join(tmpVault, '04-Sessions', '2026-12', '2026-12-06-chat.md'),
    `---
title: "Random chat mentioning mac vm once"
type: session
updated: 2026-12-06
tags:
  - session
---

Mentioned mac vm briefly in passing.
`,
  );
});

afterAll(() => {
  fs.rmSync(tmpVault, { recursive: true, force: true });
});

describe('VaultIndex', () => {
  it('ranks evergreen 05-Wiki alias hit above dated session logs for "mac vm"', () => {
    const idx = new VaultIndex(tmpVault);
    const hits = idx.search('mac vm');
    expect(hits.length).toBeGreaterThanOrEqual(2);
    expect(hits[0].path).toBe('05-Wiki/macos-vms-with-tart.md');
    expect(hits[0].section).toBe('wiki');
  });

  it('resolves wikilinks, builds backlinks, callouts, and copyable code blocks', () => {
    const idx = new VaultIndex(tmpVault);
    const art = idx.getArticle('05-Wiki/macos-vms-with-tart.md');
    expect(art).not.toBeNull();
    expect(art?.toc.map((t) => t.text)).toContain('Install Tart');
    expect(art?.html).toContain('class="callout callout-tip"');
    expect(art?.html).toContain('data-copy-code="true"');
    expect(art?.html).toContain('data-article-path="01-Projects/demo/overview.md"');
    expect(art?.backlinks.map((b) => b.path)).toContain('01-Projects/demo/overview.md');
  });

  it('sanitizes dangerous HTML server-side and blocks path traversal on vault assets', () => {
    const idx = new VaultIndex(tmpVault);
    const art = idx.getArticle('01-Projects/demo/overview.md');
    expect(art?.html).not.toContain('<script');
    expect(sanitizeServerHtml('<a href="javascript:alert(1)" onclick="x()">hi</a>')).not.toContain('javascript:');
    expect(idx.resolveSafeAsset('../../etc/passwd')).toBeNull();
  });

  it('serves health, index, search, article, and graph over HTTP on 127.0.0.1', async () => {
    const { server } = createWikiServer({ vaultDir: tmpVault });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const health = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.json());
      expect(health.ok).toBe(true);
      expect(health.wikiCount).toBe(1);

      const search = await fetch(`http://127.0.0.1:${port}/api/search?q=mac+vm`).then((r) => r.json());
      expect(search.results[0].path).toBe('05-Wiki/macos-vms-with-tart.md');

      const graph = await fetch(`http://127.0.0.1:${port}/api/graph`).then((r) => r.json());
      expect(graph.nodes.length).toBe(3);
      expect(graph.edges.length).toBe(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
