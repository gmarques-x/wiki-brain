import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export interface WikiTheme {
  source: 'dotfiles' | 'default';
  id: string;
  name: string;
  mode: 'light' | 'dark' | 'system';
  colors: Record<string, string>;
}

export function loadActiveTheme(): WikiTheme {
  const themePath =
    process.env.WIKI_BRAIN_THEME_FILE ||
    path.join(os.homedir(), '.config', 'wiki-brain', 'theme.json');

  try {
    if (fs.existsSync(themePath)) {
      const parsed = JSON.parse(fs.readFileSync(themePath, 'utf8')) as Partial<WikiTheme>;
      if (parsed && parsed.colors && typeof parsed.colors === 'object') {
        return {
          source: 'dotfiles',
          id: String(parsed.id ?? 'custom'),
          name: String(parsed.name ?? 'Custom'),
          mode: parsed.mode === 'light' || parsed.mode === 'dark' ? parsed.mode : 'dark',
          colors: parsed.colors,
        };
      }
    }
  } catch {
    // fall back to built-in theme
  }

  return {
    source: 'default',
    id: 'editorial',
    name: 'Editorial Paper',
    mode: 'system',
    colors: {},
  };
}
