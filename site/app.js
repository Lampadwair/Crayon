// Crayon. Les préférences restent dans ce navigateur : rien n'est envoyé.
const $ = (s, r = document) => r.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
const MIN = 6e4, H = 60 * MIN, CLE = 'crayon-v1';
const DEFAUT = { pret: false, themes: [], perso: [], sources: [], favoris: [], mots: [], muets: [], suivis: [], masques: [], detaches: [], gardes: [], win: 1440, alertes: false, vu: 0, alerte: 0 };
const web = u => /^https?:\/\//i.test(u) ? u : '#';

function propre(x) { // réglages lus ou importés : on ne garde que les formes attendues
  const p = { ...DEFAUT }, txt = (l, n = 200) => Array.isArray(l) ? l.filter(v => typeof v === 'string' && v.length < 200).slice(0, n) : [];
  if (!x || typeof x !== 'object') return p;
  for (const k of ['themes', 'perso', 'sources', 'favoris', 'mots', 'muets']) p[k] = txt(x[k]);
  p.detaches = txt(x.detaches, 1000);
  for (const k of ['suivis', 'masques']) p[k] = (Array.isArray(x[k]) ? x[k] : []).filter(s => s && typeof s.nom === 'string').slice(0, 200).map(s => ({ nom: s.nom.slice(0, 240), ids: txt(s.ids, 400), cles: txt(s.cles, 6), le: +s.le || Date.now() }));
  p.gardes = (Array.isArray(x.gardes) ? x.gardes : []).filter(a => a && typeof a.t === 'string' && typeof a.id === 'string').slice(0, 500).map(a => ({ id: a.id, s: String(a.s), nom: String(a.nom ?? ''), t: a.t.slice(0, 240), d: String(a.d ?? '').slice(0, 200), u: web(String(a.u)), p: +a.p || 0 }));
  p.win = +x.win > 0 ? +x.win : 1440; p.pret = x.pret === true; p.alertes = x.alertes === true; p.vu = +x.vu || 0; p.alerte = +x.alerte || 0;
  return p;
}
let P, memoire = true;
try { P = propre(JSON.parse(localStorage.getItem(CLE))); } catch { P = propre(null); }
const garder = () => { try { localStorage.setItem(CLE, JSON.stringify(P)); } catch { memoire = false; } };
let importe = null;
if (location.hash.startsWith('#r=')) {
  try { importe = propre(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))))); } catch { /* lien abîmé */ }
  history.replaceState(null, '', location.pathname);
}

let D = null, A = new Map(), S = new Map(), erreur = false;
const V = { vue: 'tout', source: '', q: '', autre: false, n: 45, u: 1, ouverts: new Set(), max: 30, hors: false, ajout: false, page: '', etape: 0 };
const depuis = P.vu || Date.now(); // première visite : rien n'est « nouveau »

const ago = p => { const m = Math.max(1, Math.round((Date.now() - p) / MIN)); if (m < 60) return `il y a ${m}\u00a0min`; const h = Math.floor(m / 60), r = m % 60; return h < 3 && r ? `il y a ${h}\u00a0h\u00a0${String(r).padStart(2, '0')}` : m < 1440 ? `il y a ${Math.round(m / 60)}\u00a0h` : `il y a ${Math.round(m / 1440)}\u00a0j`; };
const pl = (n, mot) => `${n}\u00a0${mot}${n > 1 ? 's' : ''}`;
const heure = p => new Date(p).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', '\u00a0h\u00a0');
function logo(id, t) {
  const s = S.get(id), st = `width:${t}px;height:${t}px`;
  if (s?.logo) return `<img class="logo" src="${esc(s.logo)}" alt="" style="${st}" loading="lazy">`;
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `<span class="logo" aria-hidden="true" style="${st};font-size:${t * .46}px;background:hsl(${h} 55% 36%)">${esc((s?.nom ?? id).replace(/^(Le |La |L')/, '')[0].toUpperCase())}</span>`;
}
const LOUPE = '<svg aria-hidden="true" width="18" height="18" fill="none" stroke="#5f5f64" stroke-width="2" stroke-linecap="round"><circle cx="7.5" cy="7.5" r="5.5"/><path d="M12 12l4 4"/></svg>';
const POINTS = '<svg aria-hidden="true" width="20" height="20" fill="currentColor"><circle cx="4" cy="10" r="1.8"/><circle cx="10" cy="10" r="1.8"/><circle cx="16" cy="10" r="1.8"/></svg>';
const COCHE = '<span class="coche"><svg aria-hidden="true" width="14" height="14" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7.5l3.2 3.2L12 3.6"/></svg></span>';

// Un sujet change un peu à chaque collecte : on le reconnaît à ses articles, sinon à ses mots.
const meme = (r, s) => s.arts.some(a => r.ids.includes(a.id)) || (r.cles.length >= 4 && s.cles.filter(c => r.cles.includes(c)).length >= 4);
const contient = (a, m) => { const n = norm(m); return n && ` ${norm(a.t + ' ' + a.d)} `.includes(` ${n} `); };
// Sujet ajouté à la main : tous ses mots doivent apparaître, au singulier ou au pluriel.
const parle = (a, sujet) => { const l = norm(sujet).split(' ').filter(w => w.length > 2 || /\d/.test(w)), t = ` ${norm(a.t + ' ' + a.d)} `; return l.length ? l.every(w => w.length > 4 ? t.includes(' ' + w.replace(/(es|s|x)$/, '')) : t.includes(` ${w} `)) : contient(a, sujet); };
const fiche = s => ({ nom: s.tete.t, ids: s.arts.map(a => a.id), cles: s.cles, le: Date.now() });
const pose = s => ({ suivi: P.suivis.some(r => meme(r, s)), motSuivi: P.mots.find(m => s.arts.some(a => contient(a, m))) });

function sujets({ libre = false } = {}) {
  const det = new Set(P.detaches), lim = libre ? 0 : Date.now() - P.win * MIN, out = [];
  for (const g of D.sujets) {
    const l = g.a.map(id => A.get(id)).filter(Boolean), reste = l.filter(a => !det.has(a.id));
    for (const arts of [reste, ...l.filter(a => det.has(a.id)).map(a => [a])]) {
      if (!arts.length) continue;
      const complet = { id: arts.at(-1).id, th: arts.length === 1 ? arts[0].th : g.th, cles: arts === reste ? g.cles : [], arts, tete: arts[0] };
      if (P.masques.some(r => meme(r, complet)) || P.muets.some(m => arts.some(a => contient(a, m)))) continue;
      const vus = arts.filter(a => P.sources.includes(a.s) && a.p >= lim && (libre || !V.source || a.s === V.source));
      if (!vus.length) continue;
      const medias = [...new Set(arts.filter(a => P.sources.includes(a.s)).map(a => a.s))];
      const rep = new Set(g.rep.filter(id => vus.some(a => a.id === id) && !det.has(id)));
      const premier = medias.length > 1 ? arts.filter(a => P.sources.includes(a.s) && !a.nd).at(-1)?.id : '';
      // Un média favori ouvre le sujet ; sinon, le plus récent.
      const tete = vus.find(a => P.favoris.includes(a.s) && !rep.has(a.id)) ?? vus.find(a => !rep.has(a.id) && !a.nd) ?? vus.find(a => !rep.has(a.id)) ?? vus[0];
      const s = { ...complet, arts: vus, tete, rep, premier, origines: new Set(vus.filter(a => !rep.has(a.id)).map(a => a.s)).size, medias: new Set(vus.map(a => a.s)).size, p: (vus.find(a => !a.nd) ?? vus[0]).p, ...pose(complet) };
      out.push(s);
    }
  }
  return out;
}
const poids = s => s.origines * 2.2 + (s.medias - s.origines) * .3 + (P.favoris.includes(s.tete.s) ? 1.2 : 0) + (s.suivi || s.motSuivi ? 2 : 0) - (Date.now() - s.p) / H * .22;
const choisi = s => P.themes.includes(s.th) || P.perso.some(m => s.arts.some(a => parle(a, m))) || s.suivi || s.motSuivi || s.origines >= 5;
const nouveaux = () => sujets({ libre: true }).filter(s => s.suivi || s.motSuivi).flatMap(s => s.arts).filter(a => a.p > depuis);

const etiq = (a, s) => `<span>${a.nd ? 'repéré ' : ''}${ago(a.p)}</span>${a.p > depuis ? '<span class="neuf">Nouveau</span>' : ''}${s?.premier === a.id ? '<span class="fort">Premier à publier</span>' : ''}${s?.rep?.has(a.id) ? `<span class="fort">${a.ag ? 'Reprise ' + esc(a.ag) : 'Texte repris'}</span>` : ''}`;
const lien = a => `<a href="${esc(web(a.u))}" target="_blank" rel="noopener noreferrer">${esc(a.t)}</a>`;
const nom = a => esc(S.get(a.s)?.nom ?? a.nom);
const estGarde = id => P.gardes.some(a => a.id === id);
const article = (a, s) => `<div class="art">${logo(a.s, 36)}<div><b>${nom(a)}</b>${lien(a)}<div class="meta">${etiq(a, s)}</div><div class="liens"><button data-a="garde" data-id="${a.id}">${estGarde(a.id) ? 'Retirer des gardés' : 'Garder'}</button>${s.arts.length > 1 ? `<button data-a="detache" data-id="${a.id}">Détacher</button>` : ''}</div></div></div>`;
const boutons = s => `<button class="pill suivre ${s.suivi ? 'noir' : 'gris'}" data-a="suivre" data-id="${s.id}" aria-pressed="${s.suivi}" aria-label="${s.suivi ? 'Ne plus suivre' : 'Suivre'} : ${esc(s.tete.t)}">${s.suivi ? 'Suivi' : 'Suivre'}</button><button class="plus" data-a="menu" data-id="${s.id}" aria-haspopup="menu" aria-label="Autres actions : ${esc(s.tete.t)}">${POINTS}</button>`;
const resume = s => { const n = s.arts.length - 1; return `+\u00a0${pl(n, 'article')}${s.rep.size ? `, dont ${pl(s.rep.size, 'reprise')}` : ''}`; };
function ligne(s, simple) {
  const autres = s.arts.filter(a => a !== s.tete), o = V.ouverts.has(s.id);
  return `<article class="ligne${simple ? ' simple' : ''}"><div class="rang">${logo(s.tete.s, simple ? 44 : 52)}<div class="corps"><div class="meta"><b>${nom(s.tete)}</b>${etiq(s.tete, s)}${s.motSuivi ? `<span class="fort">Mot suivi : ${esc(s.motSuivi)}</span>` : ''}</div><h3>${lien(s.tete)}</h3>${s.tete.d ? `<p>${esc(s.tete.d)}</p>` : ''}</div><div class="cote">${autres.length ? `<button class="groupe" data-a="ouvre" data-id="${s.id}" aria-expanded="${o}"><span class="pile">${[...new Set(autres.map(a => a.s))].slice(0, 4).map(x => logo(x, 26)).join('')}</span>${o ? 'Replier' : resume(s)}</button>` : ''}${boutons(s)}</div></div>${o && autres.length ? `<div class="detail">${autres.map(a => article(a, s)).join('')}</div>` : ''}</article>`;
}
function une(s) {
  const autres = s.arts.filter(a => a !== s.tete);
  return `<article class="une"><div class="lg">${logo(s.tete.s, 60)}<div><b>${nom(s.tete)}</b><div class="meta">${etiq(s.tete, s)}</div></div></div><h2>${lien(s.tete)}</h2>${s.tete.d ? `<p>${esc(s.tete.d)}</p>` : ''}<div class="act">${boutons(s)}</div>${autres.length ? `<div class="aussi">${autres.slice(0, 3).map(a => article(a, s)).join('')}</div>` : ''}${autres.length > 3 ? `<button class="pill gris" style="margin-top:18px" data-a="feuille" data-id="${s.id}">Voir les ${s.arts.length} articles</button>` : ''}</article>`;
}

function resultats() {
  const q = norm(V.q), url = /^(https?:\/\/)?[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(V.q.trim());
  const cle = url ? V.q.trim().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0] : '';
  const src = D.sources.filter(s => norm(s.nom).includes(q) || (cle && s.site.includes(cle)));
  const arts = q.length < 2 || url ? [] : D.articles.filter(a => P.sources.includes(a.s) && q.split(' ').every(w => norm(a.t + ' ' + a.d).includes(w))).sort((a, b) => b.p - a.p).slice(0, 12);
  return (src.length ? `<h2>Sources</h2>${src.slice(0, 6).map(s => { const o = P.sources.includes(s.id); return `<div class="lg">${logo(s.id, 40)}<div><b>${esc(s.nom)}</b><small>${esc(s.type)}, ${pl(s.n, 'article')} sur 3 jours</small></div><button class="pill ${o ? 'gris' : 'noir'}" data-a="source" data-id="${s.id}">${o ? 'Retirer' : 'Ajouter'}</button></div>`; }).join('')}` : '')
    + (arts.length ? `<h2>Articles des 3 derniers jours</h2>${arts.map(a => `<div class="lg">${logo(a.s, 28)}<div>${lien(a)}<small>${nom(a)}, ${ago(a.p)}</small></div></div>`).join('')}` : '')
    + (!src.length && url ? '<p style="padding:8px 0">Cette source n\'est pas encore collectée. Pour l\'ajouter, il faut inscrire son flux RSS dans le fichier <b>sources.json</b> du projet.</p>' : !src.length && !arts.length ? '<p style="padding:8px 0">Aucun résultat.</p>' : '')
    + (q.length > 2 && !url && !P.mots.some(m => norm(m) === q) ? `<button class="pill gris" style="margin-top:8px;white-space:normal" data-a="motq">Suivre le mot « ${esc(V.q.trim())} »</button>` : '');
}
function entete() {
  const n = nouveaux().length;
  return `<header><div class="w"><span class="marque">Crayon</span><div class="cherche" role="search"><label class="vh" for="q">Rechercher une source ou un article</label>${LOUPE}<input id="q" type="search" autocomplete="off" placeholder="Source ou article" value="${esc(V.q)}"><div class="res" id="res"${V.q.trim() ? '' : ' hidden'}>${V.q.trim() ? resultats() : ''}</div></div><div class="vues" role="group" aria-label="Affichage">${[['tout', 'Tout'], ['suivis', 'Suivis'], ['gardes', 'Gardés']].map(([v, t]) => `<button class="pill" data-a="vue" data-id="${v}" aria-pressed="${V.vue === v}">${t}${v === 'suivis' && n ? `<span class="n" aria-label="${n} nouveaux">${n > 99 ? '99+' : n}</span>` : ''}</button>`).join('')}</div><button class="plus" data-a="reglages" aria-label="Réglages"><svg aria-hidden="true" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 6h9M17 6h3M2 16h3M11 16h9"/><circle cx="14" cy="6" r="2.6"/><circle cx="8" cy="16" r="2.6"/></svg></button></div></header>`;
}
function hub() {
  const jour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }), T = [[30, '30 min'], [60, '1 h'], [180, '3 h'], [1440, '24 h']], perso = V.autre || !T.some(t => t[0] === P.win);
  let c = '';
  const vieux = Date.now() - D.maj > 3 * H, h = new Date().getHours();
  if (erreur || (vieux && h > 7)) c += `<div class="alerte"><span>L'actualité affichée date de ${heure(D.maj)}${Date.now() - D.maj > 20 * H ? ', ' + new Date(D.maj).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : ''}. La collecte a pris du retard.</span><button class="pill gris" data-a="recharge">Réessayer</button></div>`;
  if (!memoire) c += '<div class="alerte">Ce navigateur bloque l\'enregistrement : vos choix seront perdus à la fermeture.</div>';
  if (V.vue === 'gardes') c += P.gardes.length ? P.gardes.map(a => `<article class="ligne simple"><div class="rang">${logo(a.s, 44)}<div class="corps"><div class="meta"><b>${nom(a)}</b><span>${ago(a.p)}</span></div><h3>${lien(a)}</h3></div><div class="cote"><button class="pill gris suivre" data-a="garde" data-id="${esc(a.id)}">Retirer</button></div></div></article>`).join('') : '<div class="vide"><h2>Rien de gardé pour l\'instant</h2><p>« Garder » met un article de côté ici, même après sa disparition du fil.</p></div>';
  else {
    const tous = sujets(), pris = tous.filter(s => V.vue === 'suivis' ? s.suivi || s.motSuivi : choisi(s) || V.source), hors = V.vue === 'tout' && !V.source ? tous.filter(s => !choisi(s)).sort((a, b) => b.p - a.p) : [];
    const grands = pris.filter(s => s.arts.length > 1).sort((a, b) => poids(b) - poids(a)), seuls = pris.filter(s => s.arts.length === 1).sort((a, b) => b.p - a.p);
    if (!pris.length) c += V.vue === 'suivis' && !P.suivis.length && !P.mots.length ? '<div class="vide"><h2>Aucun sujet suivi</h2><p>Appuyez sur « Suivre » à côté d\'un sujet, ou ajoutez des mots dans les réglages.</p><button class="pill noir" data-a="reglages">Ouvrir les réglages</button></div>' : `<div class="vide"><h2>Rien sur cette période</h2><p>Aucun article ne correspond à vos filtres.</p>${P.win < 1440 || V.source ? '<button class="pill noir" data-a="elargir">Voir les dernières 24 heures</button>' : ''}</div>`;
    if (grands.length) c += une(grands[0]) + grands.slice(1, V.max).map(s => ligne(s)).join('');
    if (seuls.length) c += `${grands.length ? '<h2 class="sec">Dernières parutions</h2>' : ''}${seuls.slice(0, V.max).map(s => ligne(s, true)).join('')}`;
    if (seuls.length > V.max || grands.length > V.max) c += `<button class="pill gris" style="margin:6px 0 24px" data-a="suite">Afficher la suite</button>`;
    else if (pris.length) c += `<p class="fin"><b>Vous êtes à jour.</b> ${pl(pris.length, 'sujet')}, ${pl(pris.reduce((t, s) => t + s.arts.length, 0), 'article')}. Actualisé à ${heure(D.maj)}.</p>`;
    if (hors.length) c += `<div style="padding-top:22px"><button class="pill gris" data-a="hors" aria-expanded="${V.hors}">${V.hors ? 'Masquer' : 'Voir'} ce qui est hors de mes thèmes (${hors.length})</button>${V.hors ? `<div style="padding-top:18px">${hors.slice(0, 40).map(s => ligne(s, true)).join('')}</div>` : ''}</div>`;
  }
  const filtres = V.vue === 'gardes' ? '' : `<div class="temps" role="group" aria-label="Période">${T.map(([m, t]) => `<button class="pill" data-a="win" data-id="${m}" aria-pressed="${!perso && P.win === m}">${t}</button>`).join('')}<button class="pill" data-a="autre" aria-pressed="${perso}">Autre</button></div>`;
  return entete() + `<main class="w"><div class="tete"><h1>${jour[0].toUpperCase() + jour.slice(1)}</h1>${filtres}</div>${filtres && perso ? `<div class="autre"><label for="n">Depuis</label><input id="n" type="number" min="1" max="999" inputmode="numeric" value="${V.n}"><select id="u" aria-label="Unité de temps">${[[1, 'minutes'], [60, 'heures'], [1440, 'jours']].map(([v, t]) => `<option value="${v}"${V.u === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>` : ''}${filtres ? `<div class="sources" role="group" aria-label="Filtrer par source">${[...P.favoris, ...P.sources.filter(x => !P.favoris.includes(x))].filter(x => S.has(x)).map(x => `<button data-a="filtre" data-id="${x}" aria-pressed="${V.source === x}" aria-label="${esc(S.get(x).nom)}">${logo(x, 36)}<span>${esc(S.get(x).nom)}</span></button>`).join('')}</div>` : '<div style="height:26px"></div>'}${c}</main>`;
}

function onboarding() {
  const e = V.etape; let c, ok = true;
  if (e === 0) { ok = P.themes.length + P.perso.length > 0; c = `<h1>Quels sujets suivez-vous ?</h1><p>Ils composent votre édition. Un sujet repris par cinq médias ou plus s'affichera quand même.</p><div class="choix">${D.themes.map(t => `<button data-a="theme" data-id="${t.id}" aria-pressed="${P.themes.includes(t.id)}">${esc(t.nom)}</button>`).join('')}${P.perso.map(m => `<button data-a="retire" data-k="perso" data-id="${esc(m)}" aria-pressed="true" aria-label="Retirer ${esc(m)}">${esc(m)} ×</button>`).join('')}<button data-a="autresujet" aria-expanded="${V.ajout}">+ Autre</button></div>${V.ajout ? `<h2>Votre sujet</h2>${champMots('perso', 'Ex. logement social, SNCF')}<p style="margin-top:10px;color:var(--mut);font-size:.9375rem">Séparez plusieurs sujets par des virgules. Les articles qui en parlent entrent dans votre édition.</p>` : ''}`; }
  if (e === 1) { ok = P.sources.length > 0; c = `<h1>Quels médias lisez-vous ?</h1><p>« Priorité » place les articles de ce média en tête des sujets.</p>${[...new Set(D.sources.map(s => s.type))].map(t => `<h2>${esc(t)}</h2>${D.sources.filter(s => s.type === t).map(s => { const o = P.sources.includes(s.id), f = P.favoris.includes(s.id); return `<div class="media"><button data-a="source" data-id="${s.id}" aria-pressed="${o}">${logo(s.id, 44)}<span>${esc(s.nom)}</span>${COCHE}</button><button class="pill ${f ? 'noir' : 'gris'}" data-a="favori" data-id="${s.id}" aria-pressed="${f}" aria-label="Priorité : ${esc(s.nom)}">Priorité</button></div>`; }).join('')}`).join('')}`; }
  if (e === 2) c = `<h1>Des mots à surveiller ?</h1><p>Un nom, un lieu, une affaire. Les articles qui les contiennent iront dans « Suivis ». Vous pouvez passer cette étape.</p>${champMots('mots', 'Ex. narcotrafic, Marseille')}<h2>Et des mots à masquer ?</h2>${champMots('muets', 'Ex. horoscope, mercato')}`;
  return `<div class="ob"><div class="pas" role="img" aria-label="Étape ${e + 1} sur 3">${[0, 1, 2].map(i => `<i class="${i <= e ? 'ok' : ''}"></i>`).join('')}</div>${c}</div><div class="barre"><div>${e ? '<button class="pill gris" style="min-height:52px;border-radius:26px" data-a="recule">Retour</button>' : ''}<button class="noir pill" data-a="avance"${ok ? '' : ' disabled style="opacity:.4"'}>${e === 2 ? 'Voir mon édition' : e ? `Continuer avec ${pl(P.sources.length, 'média')}` : 'Continuer'}</button></div></div>`;
}
const champMots = (k, ph) => `<form class="mots" data-mots="${k}"><label class="vh" for="m-${k}">${{ mots: 'Mot à suivre', muets: 'Mot à masquer', perso: 'Sujet à ajouter' }[k]}</label><input class="champ" id="m-${k}" maxlength="60" autocomplete="off" placeholder="${ph}"><button class="pill gris" style="min-height:52px;border-radius:26px">Ajouter</button></form><div class="jetons">${(k === 'perso' ? [] : P[k]).map(m => `<button class="pill noir" data-a="retire" data-k="${k}" data-id="${esc(m)}" aria-label="Retirer ${esc(m)}">${esc(m)} ×</button>`).join('')}</div>`;
function reglages() {
  const liste = (k, t, v) => `<h2>${t}</h2>${P[k].length ? P[k].map((s, i) => `<div class="regl"><span style="flex:1;min-width:200px">${esc(s.nom)}</span><button class="pill gris" data-a="oublie" data-k="${k}" data-id="${i}">${k === 'suivis' ? 'Ne plus suivre' : 'Réafficher'}</button></div>`).join('') : `<p style="color:var(--mut)">${v}</p>`}`;
  return `<div class="ob"><button class="pill gris" data-a="ferme">Retour à l'actu</button><h1>Réglages</h1>
<div class="regl"><div><b>Thèmes et médias</b><p>${pl(P.themes.length + P.perso.length, 'thème')}, ${pl(P.sources.length, 'média')}, dont ${P.favoris.length} en priorité</p></div><button class="pill noir" data-a="refaire">Modifier</button></div>
<div class="regl"><div><b>Alertes sur les sujets suivis</b><p>${'Notification' in window ? Notification.permission === 'denied' ? 'Bloquées par ce navigateur. Autorisez-les dans ses réglages.' : 'Seulement pour vos sujets et mots suivis, tant que Crayon est ouvert, même en arrière-plan. App fermée, rien n\'arrive.' : 'Sur iPhone, ajoutez d\'abord Crayon à l\'écran d\'accueil.'}</p></div>${'Notification' in window && Notification.permission !== 'denied' ? `<button class="pill ${P.alertes ? 'noir' : 'gris'}" data-a="alertes" aria-pressed="${P.alertes}">${P.alertes ? 'Activées' : 'Activer'}</button>` : ''}</div>
<div class="regl"><div><b>Utiliser sur un autre appareil</b><p>Copie un lien contenant vos réglages et vos listes. Toute personne qui l'ouvre peut les lire.</p></div><button class="pill gris" data-a="partage">Copier le lien</button></div>
<h2>Mots suivis</h2>${champMots('mots', 'Ex. narcotrafic')}<h2>Mots masqués</h2>${champMots('muets', 'Ex. mercato')}
${liste('suivis', 'Sujets suivis', 'Aucun.')}${liste('masques', 'Sujets masqués', 'Aucun.')}
${P.detaches.length ? `<div class="regl"><div><b>Regroupements corrigés</b><p>${pl(P.detaches.length, 'article')} détaché${P.detaches.length > 1 ? 's' : ''}</p></div><button class="pill gris" data-a="rattache">Tout rattacher</button></div>` : ''}
<div class="regl"><div><b>Vos données</b><p>Vos choix sont enregistrés dans ce navigateur uniquement. Crayon n'a ni compte ni mesure d'audience.</p></div><button class="pill gris" data-a="efface">Tout effacer</button></div></div>`;
}

function rendre() {
  const f = document.activeElement, id = f?.id, act = f?.dataset?.a, did = f?.dataset?.id, pos = f?.selectionStart, dx = $('.sources')?.scrollLeft;
  app.innerHTML = !P.pret ? onboarding() : V.page === 'reglages' ? reglages() : hub();
  if (dx) $('.sources')?.scrollTo(dx, 0);
  const c = id ? document.getElementById(id) : act ? [...app.querySelectorAll(`[data-a="${act}"]`)].find(b => b.dataset.id === did) : null;
  if (c) { c.focus({ preventScroll: true }); if (id === 'q') try { c.setSelectionRange(pos, pos); } catch { /* sans curseur */ } }
  const n = P.pret ? nouveaux().length : 0; document.title = n ? `(${n}) Crayon` : 'Crayon';
}
const maj = () => { garder(); rendre(); };
let tt; function toast(t, annule) {
  clearTimeout(tt); $('#toast').innerHTML = `<div><span>${esc(t)}</span>${annule ? '<button>Annuler</button>' : '<span style="width:6px"></span>'}</div>`;
  if (annule) $('#toast button').onclick = () => { $('#toast').innerHTML = ''; annule(); maj(); if (ouverte) feuille(ouverte); };
  tt = setTimeout(() => { $('#toast').innerHTML = ''; }, 7000);
}
const inverse = (l, x) => l.includes(x) ? l.filter(y => y !== x) : [...l, x];
const trouve = id => sujets({ libre: true }).find(s => s.id === id);

// Panneau du téléphone : suit le doigt, garde sa vitesse, se referme d'un geste.
const F = $('#feuille'), Vo = $('#voile'); let ouverte = '', y = 0, v = 0, but = 0, raf = 0, drag = null, retour = null;
const hauteur = () => innerHeight * .82;
const peindre = () => { F.style.transform = `translateY(${y}px)`; Vo.style.opacity = Math.max(0, .38 * (1 - y / hauteur())); };
function ressort(cible, amorti) {
  but = cible; cancelAnimationFrame(raf);
  const fin = () => { y = cible; v = 0; peindre(); if (cible) { F.hidden = Vo.hidden = true; ouverte = ''; app.inert = false; document.body.style.overflow = ''; retour?.isConnected && retour.focus({ preventScroll: true }); } };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return fin();
  const w = 2 * Math.PI / .36; let t0 = performance.now();
  const pas = t => { const dt = Math.min(.032, (t - t0) / 1000); t0 = t; for (let i = 0; i < 4; i++) { v += (-w * w * (y - cible) - 2 * amorti * w * v) * dt / 4; y += v * dt / 4; } if (Math.abs(y - cible) < .5 && Math.abs(v) < 10) return fin(); peindre(); raf = requestAnimationFrame(pas); };
  raf = requestAnimationFrame(pas);
}
const fermer = () => ressort(hauteur() + 20, 1);
function feuille(id) {
  const s = trouve(id); if (!s) return ouverte && fermer();
  F.innerHTML = `<div class="poignee"><h2 id="ftitre">${esc(s.tete.t)}</h2><div class="meta">${pl(s.medias, 'média')}${s.rep.size ? `, dont ${pl(s.rep.size, 'reprise')}` : ''}</div></div><div class="defile">${s.arts.map(a => article(a, s)).join('')}</div><div class="pied"><button class="pill ${s.suivi ? 'noir' : 'gris'}" data-a="suivre" data-id="${s.id}" aria-pressed="${s.suivi}">${s.suivi ? 'Suivi' : 'Suivre'}</button><button class="pill gris" data-a="fermef">Fermer</button></div>`;
  const p = $('.poignee', F);
  p.onpointerdown = e => { cancelAnimationFrame(raf); p.setPointerCapture(e.pointerId); drag = { o: e.clientY - y, h: [[e.timeStamp, e.clientY]] }; };
  p.onpointermove = e => { if (!drag) return; const d = e.clientY - drag.o, H0 = hauteur(); y = d < 0 ? Math.max(-78, d * H0 * .55 / (H0 - .55 * d)) : d; drag.h.push([e.timeStamp, e.clientY]); if (drag.h.length > 5) drag.h.shift(); peindre(); };
  p.onpointerup = p.onpointercancel = e => { if (!drag) return; const a = drag.h[0], b = drag.h.at(-1); drag = null; v = b[0] > a[0] && e.timeStamp - b[0] < 80 ? (b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0; y + v * .499 > hauteur() / 2 ? fermer() : ressort(0, Math.abs(v) > 200 ? .82 : 1); };
  if (!ouverte) { retour = document.activeElement; F.hidden = Vo.hidden = false; app.inert = true; document.body.style.overflow = 'hidden'; y = hauteur() + 20; v = 0; peindre(); ressort(0, 1); $('[data-a=fermef]', F).focus({ preventScroll: true }); }
  ouverte = id;
}
Vo.onclick = fermer;

const M = $('#menu'); let mdeclic = null;
const fermeMenu = f => { if (M.hidden) return; M.hidden = true; if (f) mdeclic?.focus(); };
function menu(b, id) {
  const s = trouve(id); if (!s) return; mdeclic = b;
  M.innerHTML = `<button role="menuitem" data-a="garde" data-id="${s.tete.id}">${estGarde(s.tete.id) ? 'Retirer des gardés' : 'Garder pour plus tard'}</button>${s.arts.length > 1 ? `<button role="menuitem" data-a="detache" data-id="${s.tete.id}">Détacher cet article du sujet</button>` : ''}<button role="menuitem" data-a="masque" data-id="${s.id}">Masquer ce sujet</button><button role="menuitem" data-a="source" data-id="${s.tete.s}">Retirer ${nom(s.tete)}</button>`;
  M.hidden = false; const r = b.getBoundingClientRect(), w = M.offsetWidth, h = M.offsetHeight;
  M.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.right - w)) + scrollX + 'px'; M.style.top = (r.bottom + h + 8 > innerHeight ? r.top - h - 6 : r.bottom + 6) + scrollY + 'px'; M.querySelector('button').focus({ preventScroll: true });
}

const ACT = {
  theme: id => { P.themes = inverse(P.themes, id); }, favori: id => { P.favoris = inverse(P.favoris, id); if (!P.sources.includes(id)) P.sources.push(id); },
  source: id => { const av = [P.sources, P.favoris], o = P.sources.includes(id); P.sources = inverse(P.sources, id); if (o) P.favoris = P.favoris.filter(x => x !== id); if (V.source === id) V.source = ''; if (P.pret) toast(`${S.get(id)?.nom} ${o ? 'retiré' : 'ajouté'}`, () => { [P.sources, P.favoris] = av; }); },
  autresujet: () => { V.ajout = !V.ajout; },
  avance: () => { if (V.etape < 2) V.etape++; else { P.pret = true; V.etape = 0; } scrollTo(0, 0); }, recule: () => { V.etape--; scrollTo(0, 0); },
  retire: (id, b) => { P[b.dataset.k] = P[b.dataset.k].filter(m => m !== id); }, oublie: (id, b) => { P[b.dataset.k].splice(+id, 1); },
  vue: id => { V.vue = id; V.max = 30; scrollTo(0, 0); }, win: id => { P.win = +id; V.autre = false; V.max = 30; }, autre: () => { V.autre = true; P.win = Math.max(1, V.n * V.u); },
  elargir: () => { P.win = 1440; V.autre = false; V.source = ''; }, filtre: id => { V.source = V.source === id ? '' : id; V.max = 30; }, suite: () => { V.max += 30; }, hors: () => { V.hors = !V.hors; },
  ouvre: id => { if (matchMedia('(max-width:700px)').matches) feuille(id); else V.ouverts.has(id) ? V.ouverts.delete(id) : V.ouverts.add(id); }, feuille, fermef: fermer,
  suivre: id => { const s = trouve(id); if (!s) return; const av = P.suivis; if (s.suivi) P.suivis = av.filter(r => !meme(r, s)); else P.suivis = [fiche(s), ...av]; toast(s.suivi ? 'Sujet retiré des suivis' : 'Sujet suivi', () => { P.suivis = av; }); },
  masque: id => { const s = trouve(id); if (!s) return; const av = P.masques; P.masques = [fiche(s), ...av]; toast('Sujet masqué', () => { P.masques = av; }); },
  detache: id => { P.detaches = [...P.detaches, id].slice(-1000); toast('Article détaché de ce sujet', () => { P.detaches = P.detaches.filter(x => x !== id); }); },
  rattache: () => { P.detaches = []; }, garde: id => { const av = P.gardes, a = A.get(id), o = estGarde(id); P.gardes = o ? av.filter(x => x.id !== id) : a ? [{ id, s: a.s, nom: S.get(a.s)?.nom, t: a.t, d: a.d, u: a.u, p: a.p }, ...av] : av; toast(o ? 'Article retiré' : 'Article gardé', () => { P.gardes = av; }); },
  motq: () => { P.mots = [...P.mots, V.q.trim().slice(0, 60)]; toast('Mot suivi'); V.q = ''; }, reglages: () => { V.page = 'reglages'; scrollTo(0, 0); }, ferme: () => { V.page = ''; scrollTo(0, 0); }, refaire: () => { P.pret = false; V.page = ''; V.etape = 0; scrollTo(0, 0); },
  recharge: () => { charger(); },
  alertes: async () => { if (P.alertes) P.alertes = false; else if (await Notification.requestPermission() === 'granted') { P.alertes = true; P.alerte = Date.now(); } else toast('Alertes non autorisées par le navigateur'); },
  partage: async () => { const { vu, alerte, alertes, ...x } = P, b = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ ...x, gardes: x.gardes.slice(0, 40), detaches: x.detaches.slice(-100) })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); try { await navigator.clipboard.writeText(`${location.origin}${location.pathname}#r=${b}`); toast('Lien copié'); } catch { toast('Copie impossible dans ce navigateur'); } },
  efface: () => { const av = P; P = propre(null); V.page = ''; V.etape = 0; toast('Réglages effacés', () => { P = av; }); }
};
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]');
  if (!M.hidden && !M.contains(e.target)) { fermeMenu(); if (b === mdeclic) return; }
  if (!e.target.closest('.cherche') && V.q && !b && !$('#res')?.hidden) { $('#res').hidden = true; }
  if (!b || b.disabled) return;
  const { a, id } = b.dataset;
  if (a === 'menu') return menu(b, id);
  const f = F.contains(b); fermeMenu(true);
  await ACT[a](id, b); maj();
  if (a === 'autresujet' && V.ajout) $('#m-perso').focus();
  if (f && ouverte && a !== 'fermef') { const s = a === 'detache' && !trouve(ouverte) ? null : ouverte; s ? feuille(s) : fermer(); }
});
document.addEventListener('submit', e => { const f = e.target.closest('[data-mots]'); e.preventDefault(); if (!f) return; const k = f.dataset.mots, l = $('input', f).value.split(',').map(x => x.trim().slice(0, 60)).filter(x => norm(x).length > 1); P[k] = [...new Set([...P[k], ...l])]; maj(); });
document.addEventListener('input', e => {
  if (e.target.id === 'q') { V.q = e.target.value; const r = $('#res'); r.hidden = !V.q.trim(); r.innerHTML = V.q.trim() ? resultats() : ''; }
  if (e.target.id === 'n' || e.target.id === 'u') { const n = +$('#n').value; V.u = +$('#u').value; if (n > 0) { V.n = n; P.win = n * V.u; V.autre = true; maj(); } }
});
document.addEventListener('focusin', e => { if (e.target.id === 'q' && V.q.trim()) $('#res').hidden = false; });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!M.hidden) fermeMenu(true); else if (ouverte) fermer(); else if (V.q) { V.q = ''; rendre(); } }
  if (!M.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); const l = [...M.children], i = l.indexOf(document.activeElement); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); }
  if (e.key === '/' && !/INPUT|SELECT/.test(e.target.tagName) && $('#q')) { e.preventDefault(); $('#q').focus(); }
  if (ouverte && e.key === 'Tab') { const l = [...F.querySelectorAll('a,button')], i = l.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === l.length - 1) { e.preventDefault(); l.at(e.shiftKey ? -1 : 0).focus(); } }
});

async function prevenir() {
  if (!P.alertes || !P.pret || !('Notification' in window) || Notification.permission !== 'granted') return;
  const l = sujets({ libre: true }).filter(s => (s.suivi || s.motSuivi) && s.arts.some(a => a.vu > P.alerte && !s.rep.has(a.id)));
  P.alerte = D.maj; garder();
  if (!l.length || !document.hidden) return;
  const t = l.length === 1 ? l[0].arts.find(a => a.vu === D.maj) ?? l[0].tete : null, o = { body: t ? t.t : l.slice(0, 3).map(s => s.tete.t).join('\n'), tag: 'crayon', icon: 'icone-180.png' }, titre = t ? S.get(t.s)?.nom ?? 'Crayon' : `${l.length} sujets suivis ont du nouveau`;
  try { (await navigator.serviceWorker.ready).showNotification(titre, o); } catch { try { new Notification(titre, o); } catch { /* non pris en charge */ } }
}
async function charger() {
  try {
    const r = await fetch(`data.json?t=${Math.floor(Date.now() / 6e4)}`, { cache: 'no-store' }); if (!r.ok) throw 0;
    const d = await r.json(), neuf = !D || d.maj !== D.maj; erreur = false; if (!neuf) return;
    D = d; A = new Map(d.articles.map(a => [a.id, a])); S = new Map(d.sources.map(s => [s.id, s]));
    if (importe && confirm('Remplacer les réglages de cet appareil par ceux du lien ?')) { P = importe; garder(); } importe = null;
    for (const r of P.suivis) { const s = sujetsBruts().find(x => meme(r, x)); if (s) r.ids = [...new Set([...s.arts.map(a => a.id), ...r.ids])].slice(0, 400); }
    // On ne redessine pas sous les doigts de quelqu'un qui écrit ou lit un panneau.
    if (!ouverte && M.hidden && !(document.activeElement?.tagName === 'INPUT' && document.activeElement.value)) rendre();
    prevenir();
  } catch { erreur = true; if (!D) app.innerHTML = '<div class="attente"><p>L\'actualité n\'a pas pu être chargée.</p><button class="pill noir" style="margin-top:16px">Réessayer</button></div>', $('button', app).onclick = charger; else rendre(); }
}
const sujetsBruts = () => D.sujets.map(g => { const arts = g.a.map(id => A.get(id)).filter(Boolean); return { arts, cles: g.cles }; });
const quitte = () => { if (P.pret && document.hidden) { P.vu = Date.now(); garder(); } };
document.addEventListener('visibilitychange', () => { document.hidden ? quitte() : charger(); });
setInterval(charger, 5 * MIN);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
charger();
