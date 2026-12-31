// Lit les flux publics, regroupe, et écrit dist/. Les articles ne sont jamais enregistrés dans le dépôt.
import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { lireFlux, theme, regrouper, norm, THEMES } from './analyse.mjs';
// Chez Cloudflare Pages, CF_PAGES_URL vaut https://<déploiement>.<projet>.pages.dev : on en tire l'adresse stable.
const cf = process.env.CF_PAGES_URL ? 'https://' + new URL(process.env.CF_PAGES_URL).host.split('.').slice(-3).join('.') : '';
const SITE = process.env.SITE_URL || cf, HEURES = 72, now = Date.now();
const UA = `Crayon/1.0 (lecteur RSS personnel${SITE ? '; +' + SITE : ''})`;
const sources = JSON.parse(await readFile(process.env.SOURCES ?? 'sources.json', 'utf8'));
const LOCAL = process.env.ESSAI_LOCAL === '1'; // tests seulement
function adressePublique(u) { // HTTPS et vrai nom de domaine : ni adresse IP, ni machine interne
  const x = new URL(u); if (LOCAL && x.hostname === 'localhost') return true;
  return x.protocol === 'https:' && !x.port && /^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/i.test(x.hostname) && !/\.(local|internal|localhost|lan|home|arpa)$/i.test(x.hostname);
}
async function get(url, max = 6e6) {
  const signal = AbortSignal.timeout(15000);
  for (let saut = 0; saut < 6; saut++) {
    if (!adressePublique(url)) throw new Error('adresse refusée');
    const r = await fetch(url, { redirect: 'manual', headers: { 'user-agent': UA, accept: 'application/rss+xml, application/xml, text/xml, */*;q=.5' }, signal });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { await r.body?.cancel(); url = new URL(r.headers.get('location'), url).href; continue; }
    if (!r.ok) { await r.body?.cancel(); throw new Error('HTTP ' + r.status); }
    const morceaux = []; let n = 0;
    for await (const m of r.body) { n += m.length; if (n > max) throw new Error('fichier trop lourd'); morceaux.push(m); }
    return { b: Buffer.concat(morceaux), type: r.headers.get('content-type') ?? '', url };
  }
  throw new Error('trop de redirections');
}
async function xml(url) {
  const { b, type } = await get(url);
  const enc = type.match(/charset=["']?([\w-]+)/i)?.[1] ?? b.subarray(0, 200).toString('latin1').match(/encoding=["']([\w-]+)/i)?.[1] ?? 'utf-8';
  let d; try { d = new TextDecoder(enc); } catch { d = new TextDecoder(); }
  return d.decode(b);
}
async function parLots(l, n, f) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < l.length) await f(l[i++]); })); }
let avant = { articles: [], sources: [] };
if (SITE) try { avant = JSON.parse((await get(`${SITE.replace(/\/$/, '')}/data.json?t=${now}`, 3e7)).b); } catch (e) { console.log('Pas de collecte précédente :', e.message); }
const connus = new Map(avant.articles.map(a => [a.id, a])), tous = new Map(connus), etat = {};
await parLots(sources, 8, async s => {
  let ok = 0;
  for (const variantes of s.flux) for (const u of variantes) {
    try {
      const l = lireFlux(await xml(u), s.id, now);
      if (!l.length) throw new Error('aucun article');
      for (const a of l) { const v = connus.get(a.id); a.p = Math.min(a.p ?? now, v?.p ?? Infinity); a.vu = v?.vu ?? now; a.th = theme(a); delete a.cats; tous.set(a.id, a); }
      const sans = l.filter(a => a.nd); if (sans.length) console.log(`~ ${s.nom} : ${sans.length} articles sans date lisible (« ${sans[0].date.slice(0, 40)} »)`);
      for (const a of l) delete a.date;
      ok++; break;
    } catch (e) { console.log(`- ${s.nom} : ${u} : ${e.message}`); }
  }
  etat[s.id] = ok > 0;
});
if (!Object.values(etat).some(Boolean)) { console.error('Aucun flux lisible : la version en ligne est conservée.'); process.exit(1); }
const suivies = new Set(sources.map(s => s.id)), vus = new Set();
const articles = [...tous.values()].filter(a => suivies.has(a.s) && now - a.p < HEURES * 36e5).sort((a, b) => a.p - b.p)
  .filter(a => { const k = a.s + norm(a.t); return vus.has(k) ? false : vus.add(k); }).slice(-6000);
await cp('site', 'dist', { recursive: true }); await mkdir('dist/logos', { recursive: true });
const signe = b => b.subarray(0, 4).toString('hex') === '89504e47' ? 'png' : b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg' : b.subarray(0, 4).toString('hex') === '00000100' ? 'ico' : b.subarray(8, 12).toString() === 'WEBP' ? 'webp' : '';
const logos = {};
await parLots(sources.filter(s => articles.some(a => a.s === s.id)), 6, async s => {
  const pistes = [];
  try {
    const p = await get(s.site, 1e7);
    const l = [...p.b.toString('utf8').matchAll(/<link\b[^>]*>/gi)].map(m => m[0]).filter(x => /rel=["'][^"']*icon/i.test(x) && !/mask-icon/i.test(x))
      .map(x => ({ h: x.match(/href=["']([^"']+)/i)?.[1], n: /apple-touch/i.test(x) ? 180 : +(x.match(/sizes=["'](\d+)/i)?.[1] ?? 16) })).filter(x => x.h).sort((a, b) => b.n - a.n);
    pistes.push(...l.map(x => new URL(x.h.replace(/&amp;/g, '&'), p.url).href));
  } catch { /* on essaie les adresses habituelles */ }
  const o = new URL(s.site).origin; pistes.push(o + '/apple-touch-icon.png', o + '/favicon.ico');
  for (const u of pistes.slice(0, 6)) try { const { b } = await get(u, 5e5), e = signe(b); if (!e) continue; await writeFile(`dist/logos/${s.id}.${e}`, b); logos[s.id] = `logos/${s.id}.${e}`; break; } catch { /* suivant */ }
});
const sujets = regrouper(articles), compte = id => articles.filter(a => a.s === id).length;
await writeFile('dist/data.json', JSON.stringify({
  maj: now, themes: THEMES.map(({ id, nom }) => ({ id, nom })),
  sources: sources.map(s => ({ id: s.id, nom: s.nom, type: s.type, site: s.site, logo: logos[s.id] ?? '', ok: etat[s.id], n: compte(s.id) })).filter(s => s.n), articles, sujets
}));
console.log(`\n${articles.length} articles, ${sujets.length} sujets dont ${sujets.filter(s => s.a.length > 1).length} regroupés.`);
console.log(`Sans rubrique : ${articles.filter(a => a.th === 'autre').length}. Logos : ${Object.keys(logos).length}. Sources muettes : ${sources.filter(s => !etat[s.id]).map(s => s.nom).join(', ') || 'aucune'}.`);
if (process.env.DIAGNOSTIC === 'true') { // titres publics seulement, pour régler le regroupement
  const g = new Map(sujets.flatMap((s, i) => s.a.map(id => [id, i])));
  for (const a of articles) console.log('@@' + JSON.stringify([a.id, a.s, Math.round((now - a.p) / 6e4), a.nd ?? 0, a.th, g.get(a.id), a.t]));
}
