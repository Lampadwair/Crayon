// Fonctions pures : lecture des flux, thèmes, regroupement. Aucune IA.
import { createHash } from 'node:crypto';
export const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae');
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô', icirc: 'î', ucirc: 'û', ugrave: 'ù', euml: 'ë', iuml: 'ï', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', ndash: '–', mdash: '—', euro: '€', oelig: 'œ', Eacute: 'É', Agrave: 'À' };
const chr = n => n > 0 && n < 0x110000 && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : '';
export const decode = s => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => h ? chr(parseInt(h, 16)) : d ? chr(+d) : ENT[n] ?? m);
const texte = s => decode(decode(sansCdata(s)).replace(/<[^<>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const sansCdata = s => { let o = '', i = 0; for (;;) { const a = s.indexOf('<![CDATA[', i); if (a < 0) return o + s.slice(i); const b = s.indexOf(']]>', a); if (b < 0) return o + s.slice(i, a); o += s.slice(i, a) + s.slice(a + 9, b); i = b + 3; } };
function brut(x, n) { // contenu de la première balise <n>, sans retour en arrière
  const bas = x.bas ??= x.t.toLowerCase(); n = n.toLowerCase();
  for (let i = bas.indexOf('<' + n); i >= 0; i = bas.indexOf('<' + n, i + 1)) {
    if (!/[\s>]/.test(bas[i + n.length + 1] ?? '')) continue;
    const a = bas.indexOf('>', i), b = bas.indexOf(`</${n}>`, a);
    return a < 0 || b < 0 ? '' : x.t.slice(a + 1, b);
  }
  return '';
}
export const couper = (s, n) => s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '').replace(/[\s,;:.]+$/, '') + '…';
export function lien(u) {
  try {
    const x = new URL(u);
    if (!/^https?:$/.test(x.protocol)) return '';
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|xtor|at_|ns_|fbclid|gclid|origine|from$)/i.test(k)) x.searchParams.delete(k);
    x.hash = ''; return x.href;
  } catch { return ''; }
}
const agence = s => s.match(/\b(AFP|Reuters)\b/)?.[1] ?? (/Agence France[- ]Presse/i.test(s) ? 'AFP' : /Associated Press/i.test(s) ? 'AP' : '');
const MOIS = { jan: 0, fev: 1, mar: 2, avr: 3, mai: 4, juin: 5, juil: 6, aou: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
export function lireDate(brute, u) { // date du flux, même en français ; à défaut, le jour inscrit dans l'adresse
  const d = Date.parse(brute); if (!isNaN(d)) return { p: d };
  const m = norm(brute).match(/(\d{1,2})\s+(juin|juil|jan|fev|mar|avr|mai|aou|sep|oct|nov|dec)[a-z]*\.?\s+(\d{4})(?:\D+(\d{1,2})[:h](\d{2}))?\s*(?::\d{2})?\s*([+-]\d{2}):?(\d{2})?/);
  if (m && m[4]) return { p: Date.UTC(+m[3], MOIS[m[2]], +m[1], +m[4] - +m[6], +m[5]) };
  const j = u.match(/\b(\d{2})-(\d{2})-(20\d{2})\b/), k = u.match(/\b(20\d{2})\/?(\d{2})\/?(\d{2})\b/);
  const jour = j ? Date.UTC(+j[3], +j[2] - 1, +j[1], 12) : k ? Date.UTC(+k[1], +k[2] - 1, +k[3], 12) : NaN;
  return isNaN(jour) ? { p: null, nd: 1 } : { p: null, jour, nd: 1 };
}
const MAX_ITEMS = 300, MAX_TAILLE = 60000;
export function lireFlux(xml, source, now = Date.now()) {
  const out = [], debuts = [...xml.matchAll(/<(?:item|entry)[\s>]/gi)].slice(0, MAX_ITEMS + 1).map(m => m.index);
  for (let i = 0; i < Math.min(debuts.length, MAX_ITEMS); i++) {
    let t = xml.slice(debuts[i], debuts[i + 1] ?? debuts[i] + 4 * MAX_TAILLE);
    const c = t.indexOf('<content:encoded'), f = c < 0 ? -1 : t.indexOf('</content:encoded>', c); // texte intégral : jamais lu
    if (f > 0) t = t.slice(0, c) + t.slice(f + 18);
    const x = { t: t.slice(0, MAX_TAILLE) };
    const liens = (x.t.match(/<link\s[^<>]{0,2000}>/gi) ?? []).slice(0, 10), h = l => l?.match(/href=["']([^"']+)/i)?.[1] ?? '';
    const u = lien(texte(brut(x, 'link')) || decode(h(liens.find(l => /rel=["']alternate/i.test(l))) || h(liens[0]))), titre = couper(texte(brut(x, 'title')), 220);
    if (!u || !titre) continue;
    const date = texte(brut(x, 'pubDate') || brut(x, 'published') || brut(x, 'dc:date') || brut(x, 'updated')), { p, jour, nd } = lireDate(date, u);
    const cats = (x.t.match(/<category\b[^<>]{0,500}>(?:<!\[CDATA\[)?[^<\]]{0,200}/gi) ?? []).slice(0, 20).map(c => decode(c.match(/term=["']([^"']+)/i)?.[1] ?? c.replace(/^<[^>]*>(<!\[CDATA\[)?/i, ''))).join(' ');
    const desc = texte(brut(x, 'description') || brut(x, 'summary'));
    // Extrait volontairement court : l'article se lit chez l'éditeur.
    out.push({ id: createHash('sha1').update(u).digest('hex').slice(0, 10), s: source, t: titre, d: couper(desc, 160), u, p: p ? Math.min(p, now) : jour && now - jour > 24 * 36e5 ? jour : null, ...(nd && { nd, date }), cats,
      ag: agence(texte(brut(x, 'dc:creator') || brut(x, 'author')) + ' ' + desc) });
  }
  return out;
}
// Ordre = priorité à égalité.
export const THEMES = [
  ['faits-divers', 'Faits divers', /faits?-divers|police-justice/, 'meurtre|homicide|tuee?s?|poignard|couteau|fusillade|accident|incendie|noyade|disparition|disparue?|braquage|cambriol|agress|corps sans vie|interpell|garde a vue|suspect|drame|blessee?s?|collision|percut|enlevement|narcotrafic|feminicide'],
  ['justice', 'Justice', /justice|proces/, 'proces|tribunal|cour d appel|cour d assises|condamn|parquet|procureur|mise? en examen|juges?|avocat|peine|prison|verdict|plainte|perquisition|relax'],
  ['politique', 'Politique', /politique|elections?|gouvernement/, 'ministre|senat|assemblee nationale|depute|elysee|matignon|premier ministre|election|presidentielle|municipales|gouvernement|motion de censure|projet de loi|macron|parti socialiste|lfi|rn'],
  ['international', 'International', /international|monde(?!\.)|europe|afrique|ameriques?|asie|moyen-orient|proche-orient/, 'ukraine|russie|gaza|israel|etats unis|trump|chine|iran|syrie|onu|otan|kiev|moscou|union europeenne|bruxelles'],
  ['economie', 'Économie', /economie|entreprises?|bourse|argent|conso(mmation)?|emploi|immobilier/, 'inflation|entreprise|bourse|cac 40|salaire|emploi|chomage|budget|croissance|impot|banque|pouvoir d achat|licenciement|usine'],
  ['societe', 'Société', /societe|education|logement|religion|famille/, 'ecole|lycee|enseignant|greve|manifestation|logement|immigration|retraite|discrimination|jeunes'],
  ['environnement', 'Environnement', /environnement|planete|climat|ecologie|meteo|biodiversite/, 'climat|meteo|canicule|inondation|secheresse|pollution|biodiversite|pesticide|vigilance orange|vigilance rouge|tempete|neige|nucleaire'],
  ['sante', 'Santé', /sante|medecine/, 'hopital|medecin|vaccin|epidemie|grippe|covid|cancer|patients?|medicament|maladie|soignants?'],
  ['sciences', 'Sciences et tech', /sciences?|tech(nologies?|no)?|high-tech|numerique|pixels|espace/, 'intelligence artificielle|chercheurs|nasa|fusee|satellite|smartphone|cyberattaque|google|apple|openai|reseaux sociaux'],
  ['culture', 'Culture', /cultures?|cinema|musique|livres|arts|medias?|series|people|television/, 'film|cinema|album|concert|festival|roman|exposition|musee|acteur|actrice|chanteu|theatre|serie'],
  ['sport', 'Sport', /sports?|football|rugby|tennis|cyclisme|ligue-1/, 'match|football|ligue 1|psg|rugby|tennis|coupe du monde|entraineur|buteur|championnat|jeux olympiques|top 14|ligue des champions']
].map(([id, nom, url, mots]) => ({ id, nom, url, mots: new RegExp(`\\b(?:${mots})`, 'g') }));
export function theme(a) {
  let chemin = ''; try { chemin = norm(decodeURIComponent(new URL(a.u).pathname)); } catch { /* adresse illisible */ }
  const dossiers = chemin.split('/').slice(1, -1).join(' / ');
  for (const T of THEMES) if (T.url.test(dossiers)) return T.id;
  const cats = norm(a.cats ?? '').replace(/\s+/g, '-');
  for (const T of THEMES) if (cats && T.url.test(cats)) return T.id;
  const n = (norm(a.t) + ' . ' + norm(a.t) + ' . ' + norm(a.d)).replace(/[^a-z0-9.]+/g, ' ');
  let best = 'autre', max = 1;
  for (const T of THEMES) { const k = (n.match(T.mots) ?? []).length; if (k > max) { max = k; best = T.id; } }
  return best;
}
const VIDES = new Set('au aux avec ce ces cet cette dans de des du elle elles en et eux il ils je la le les leur leurs lui ma mais me meme mes mon ne nos notre nous on ou par pas pour qu que qui sa se ses son sur ta te tes toi ton tu un une vos votre vous est ete etre sont sera ont avait fait faire comme plus moins tout tous toute toutes apres avant entre depuis selon sans sous vers chez contre pendant face lors dont ou quand comment pourquoi quel quelle quels quelles ans jour jours annee annees mois heure heures semaine lundi mardi mercredi jeudi vendredi samedi dimanche janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre france francais francaise direct video videos photo photos info infos live dit va peut deux trois quatre cinq six sept huit dix premier premiere nouveau nouvelle nouveaux nouvelles grand grande tres aussi encore deja ici cela ca voici voila faut doit etait avoir aura mort homme femme'.split(' '));
export const mots = s => [...new Set(norm(s).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length > 2 && !VIDES.has(w) && !/^\d{1,2}$/.test(w)).map(w => w.length > 4 ? w.replace(/(es|s|x|e)$/, '') : w))];
// Tours d'horizon : ils citent dix sujets et n'en racontent aucun.
const TOUR = /\b(l actu(alite)? d(e|u) (ce )?(jour|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|matin|soir|la semaine)|sorties cinema|films a voir|revue de presse|l essentiel de l actu|infos? a retenir|ce qu il faut retenir de l actu|programme tv|horoscope)\b/;
const estTour = t => TOUR.test(norm(t).replace(/[^a-z0-9]+/g, ' '));
// Vocabulaire des institutions : il dit qui parle, pas de quoi. Deux décisions du même jour ne font pas un même sujet.
const INSTIT = new Set(mots('conseil constitutionnel valide validé essentiel loi lois texte textes mesure mesures gouvernement ministre ministère président tribunal cour enquête ouverte parquet feu vert'));
export function regrouper(arts, { seuil = .3, moyenne = .2, heures = 36, fusion = .36 } = {}) {
  const tri = [...arts].sort((a, b) => a.p - b.p), N = tri.length, df = new Map();
  const T = tri.map(a => mots(a.t)), D = tri.map(a => mots(a.t + ' ' + a.d));
  for (const d of D) for (const w of d) df.set(w, (df.get(w) ?? 0) + 1);
  const V = D.map((d, i) => { const t = new Set(T[i]), v = new Map(); let n = 0; for (const w of d) { const x = Math.log(1 + N / df.get(w)) * (t.has(w) ? 2 : .7) * (INSTIT.has(w) ? .7 : 1); v.set(w, x); n += x * x; } n = Math.sqrt(n) || 1; for (const [w, x] of v) v.set(w, x / n); return v; });
  const sim = (a, b) => { let s = 0; const [p, g] = V[a].size < V[b].size ? [V[a], V[b]] : [V[b], V[a]]; for (const [w, x] of p) s += x * (g.get(w) ?? 0); return s; };
  const index = new Map(), groupe = [], G = [], frequent = Math.max(12, N * .04);
  for (let i = 0; i < N; i++) {
    if (estTour(tri[i].t)) { groupe[i] = G.length; G.push([i]); continue; }
    const commun = new Map();
    for (const w of T[i]) if (df.get(w) <= frequent) for (const j of index.get(w) ?? []) if (tri[i].p - tri[j].p < heures * 36e5) commun.set(j, (commun.get(j) ?? 0) + (INSTIT.has(w) ? .34 : 1));
    const cand = new Map();
    for (const [j, n] of commun) if (n >= 2) { const s = sim(i, j); if (s >= seuil && s > (cand.get(groupe[j]) ?? 0)) cand.set(groupe[j], s); }
    let choix = -1, max = 0;
    for (const [g, s] of cand) { const m = G[g].reduce((t, j) => t + sim(i, j), 0) / G[g].length; if (m >= moyenne && s + m > max) { max = s + m; choix = g; } }
    if (choix < 0) { choix = G.length; G.push([]); }
    G[choix].push(i); groupe[i] = choix;
    for (const w of T[i]) index.has(w) ? index.get(w).push(i) : index.set(w, [i]);
  }
  // Deuxième passe : un même fait raconté avec deux vocabulaires forme parfois deux groupes.
  const centre = g => { const c = new Map(); let n = 0; for (const i of g) for (const [w, x] of V[i]) c.set(w, (c.get(w) ?? 0) + x); for (const x of c.values()) n += x * x; n = Math.sqrt(n) || 1; for (const [w, x] of c) c.set(w, x / n); return c; };
  const cos = (a, b) => { let s = 0; const [p, q] = a.size < b.size ? [a, b] : [b, a]; for (const [w, x] of p) s += x * (q.get(w) ?? 0); return s; };
  let gros = G.filter(g => g.length > 1).map(g => ({ g, c: centre(g) }));
  for (;;) {
    let m = fusion, paire = null;
    for (let i = 0; i < gros.length; i++) for (let j = i + 1; j < gros.length; j++) {
      const a = gros[i].g, b = gros[j].g; if (tri[Math.max(a[0], b[0])].p - tri[Math.min(a.at(-1), b.at(-1))].p > heures * 36e5) continue;
      const s = cos(gros[i].c, gros[j].c); if (s > m) { m = s; paire = [i, j]; }
    }
    if (!paire) break;
    const [i, j] = paire, g = gros[i].g; g.push(...gros[j].g); g.sort((a, b) => a - b); gros[j].g.length = 0; gros[i].c = centre(g); gros.splice(j, 1);
  }
  return G.filter(g => g.length).map(g => {
    const n = new Map(), th = new Map();
    for (const i of g) { for (const w of T[i]) n.set(w, (n.get(w) ?? 0) + Math.log(1 + N / df.get(w))); const t = tri[i].th; th.set(t, (th.get(t) ?? 0) + (t === 'autre' ? .1 : 1)); }
    const haut = m => [...m].sort((a, b) => b[1] - a[1]);
    // Reprises : une même agence citée, ou des textes presque identiques d'un média à l'autre.
    const rep = [];
    g.forEach((i, n) => { for (const j of g.slice(0, n)) if (tri[i].s !== tri[j].s) {
      const x = new Set(D[i]), y = new Set(D[j]), k = [...x].filter(w => y.has(w)).length;
      if ((tri[i].ag && tri[i].ag === tri[j].ag) || (k >= 5 && k / (x.size + y.size - k) >= .6)) { rep.push(tri[i].id); break; }
    } });
    // Identifiant du premier article : il reste le même d'une collecte à l'autre.
    // Titre le plus représentatif du groupe, pour nommer le sujet.
    const c = centre(g), t = g.reduce((m, i) => { const s = cos(V[i], c); return s > m[0] ? [s, i] : m; }, [-1, g[0]])[1];
    return { id: tri[g[0]].id, t: tri[t].id, th: haut(th)[0][0], cles: haut(n).slice(0, 6).map(x => x[0]), a: g.map(i => tri[i].id).reverse(), rep };
  });
}
