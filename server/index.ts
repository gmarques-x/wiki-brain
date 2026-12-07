import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VaultIndex, resolveVaultDir } from './vault.js';
import { loadActiveTheme } from './theme.js';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

export function createWikiServer(options?: { vaultDir?: string; staticDir?: string }) {
  const vaultDir = resolveVaultDir(options?.vaultDir);
  const index = new VaultIndex(vaultDir);
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const staticDir = options?.staticDir ?? path.resolve(__dirname, '..', 'dist');

  const server = http.createServer((req, res) => {
    const method = req.method ?? 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }

    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = url.pathname;

    if (pathname === '/api/health') {
      const idx = index.getIndex();
      sendJson(res, 200, {
        ok: true,
        vaultExists: idx.vaultExists,
        totalArticles: idx.totalArticles,
        wikiCount: idx.wikiCount,
      });
      return;
    }

    if (pathname === '/api/index') {
      sendJson(res, 200, index.getIndex());
      return;
    }

    if (pathname === '/api/search') {
      const q = url.searchParams.get('q') ?? '';
      const section = url.searchParams.get('section') ?? 'all';
      sendJson(res, 200, { query: q, results: index.search(q, section) });
      return;
    }

    if (pathname === '/api/article') {
      const relPath = url.searchParams.get('path') ?? '';
      const article = index.getArticle(relPath);
      if (!article) {
        sendJson(res, 404, { error: 'Article not found' });
        return;
      }
      sendJson(res, 200, article);
      return;
    }

    if (pathname === '/api/graph') {
      sendJson(res, 200, index.getGraph());
      return;
    }

    if (pathname === '/api/theme') {
      sendJson(res, 200, loadActiveTheme());
      return;
    }

    if (pathname === '/api/vault-asset') {
      const rel = url.searchParams.get('path') ?? '';
      const abs = index.resolveSafeAsset(rel);
      if (!abs) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(abs).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      });
      fs.createReadStream(abs).pipe(res);
      return;
    }

    // Serve static frontend build
    const safeRel = path.posix.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^\/+/, '');
    let filePath = path.resolve(staticDir, safeRel);
    if (!filePath.startsWith(path.resolve(staticDir))) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.resolve(staticDir, 'index.html');
    }
    if (!fs.existsSync(filePath)) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('wiki-brain frontend not built yet. Run: npm run build');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  return { server, index, vaultDir };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const host = '127.0.0.1';
  const port = Number(process.env.WIKI_BRAIN_PORT || 4747);
  const { server, vaultDir } = createWikiServer();
  server.listen(port, host, () => {
    console.log(`wiki-brain listening on http://${host}:${port} (vault: ${vaultDir})`);
  });
}
