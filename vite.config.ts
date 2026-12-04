import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

/** Writes sw.js with the exact list of built files, so the whole app works offline after the first visit. */
function offlineServiceWorker(): Plugin {
  return {
    name: 'offline-service-worker',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const publicFiles = readdirSync('public').filter((f) => !f.startsWith('.'));
      const files = ['./', './index.html', ...publicFiles.map((f) => './' + f), ...Object.keys(bundle).map((f) => './' + f)];
      const unique = [...new Set(files)].filter((f) => f !== './sw.js');
      const version = createHash('sha256').update(unique.join('|') + Object.values(bundle).map((c) => ('code' in c ? c.code : String(c.source))).join('')).digest('hex').slice(0, 12);
      const src = readFileSync('sw/sw.js', 'utf8').replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(unique));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
    },
  };
}

// base './' so the app works from any folder, such as a GitHub Pages project path.
export default defineConfig({
  base: './',
  plugins: [react(), offlineServiceWorker()],
  test: { environment: 'node' },
});
