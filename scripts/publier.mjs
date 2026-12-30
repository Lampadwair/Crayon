// Collecte depuis cet ordinateur. Sans option : aperçu local. Avec --en-ligne : envoi sur la branche gh-pages.
import { execFileSync, spawnSync } from 'node:child_process';
import { rmSync, writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
process.chdir(join(import.meta.dirname, '..'));
if (+process.versions.node.split('.')[0] < 20) { console.error('Il faut Node.js 20.11 ou plus récent.'); process.exit(1); }
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
rmSync('dist', { recursive: true, force: true });
const r = spawnSync(process.execPath, ['scripts/collecte.mjs'], { stdio: 'inherit', env: { ...process.env, SITE_URL: process.env.SITE_URL ?? 'https://lampadwair.github.io/Crayon' } });
if (r.status) process.exit(r.status);
if (process.argv.includes('--en-ligne')) {
  const url = git('.', 'remote', 'get-url', 'origin');
  writeFileSync('dist/.nojekyll', '');
  git('dist', 'init', '-q', '-b', 'gh-pages'); git('dist', 'add', '-A');
  git('dist', '-c', 'user.name=Crayon', '-c', 'user.email=crayon@users.noreply.github.com', 'commit', '-qm', 'Mise à jour');
  git('dist', 'push', '-q', '--force', url, 'gh-pages'); // un seul commit, remplacé à chaque fois : pas d'historique d'articles
  console.log('\nEnvoyé sur la branche gh-pages.');
} else {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
  createServer((q, s) => {
    try {
      const p = normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^[\\/]+/, '') || 'index.html';
      if (p.startsWith('..')) throw 0;
      const b = readFileSync(join('dist', p)); s.setHeader('content-type', types[extname(p)] ?? 'text/plain'); s.end(b);
    } catch { s.statusCode = 404; s.end(); }
  }).listen(8080, '127.0.0.1', () => console.log('\nAperçu : http://localhost:8080  (Ctrl+C pour arrêter)'));
}
