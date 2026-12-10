import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

export function travelLogShellPlugin(enabled) {
  return {
    name: 'travel-log-versioned-shell', apply: 'build',
    async writeBundle(options) {
      if (!enabled) return;
      const dir = resolve(options.dir || 'dist');
      const manifest = await readFile(resolve(dir, '.vite/manifest.json'), 'utf8');
      const html = await readFile(resolve(dir, 'index.html'), 'utf8');
      const template = await readFile(new URL('../public/travel-log-sw.js', import.meta.url), 'utf8');
      const version = createHash('sha256').update(manifest).update(html).update(template).digest('hex').slice(0, 20);
      const assets = [...new Set(Object.values(JSON.parse(manifest)).flatMap(e => [e.file, ...(e.css || []), ...(e.assets || [])]).map(path => `/${path}`))];
      await writeFile(resolve(dir, 'travel-log-sw.js'), template.replace('const SHELL = null;', `const SHELL = ${JSON.stringify({ version, html, assets })};`));
    },
  };
}
