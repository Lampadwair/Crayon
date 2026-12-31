import test from 'node:test'; import assert from 'node:assert/strict';
import { lireDate, lireFlux, theme, regrouper, lien } from './analyse.mjs';
const H = 36e5, now = Date.UTC(2026, 11, 30, 8);
const a = (id, t, h = 1, d = '', s = id) => ({ id, s, t, d, p: now - h * H, th: 'autre' });
test('RSS et Atom : entités, balises, liens et dates', () => {
  const l = lireFlux(`<rss><item><title><![CDATA[L&#039;eau &amp; le <b>feu</b>]]></title><link>https://x.fr/a?utm_source=rss&amp;id=2#c</link><description>&lt;p&gt;Un &eacute;t&eacute;&lt;/p&gt;</description><pubDate>Wed, 30 Dec 2026 08:00:00 +0100</pubDate></item><item><title>Piège</title><link>javascript:alert(1)</link></item></rss>`, 's', now);
  assert.equal(l.length, 1); assert.equal(l[0].t, "L'eau & le feu"); assert.equal(l[0].u, 'https://x.fr/a?id=2'); assert.equal(l[0].d, 'Un été'); assert.equal(l[0].p, now - H);
  assert.equal(lireFlux('<feed><entry><title>T</title><link rel="self" href="https://x.fr/s"/><link rel="alternate" href="https://x.fr/b"/><updated>2099-01-01T00:00:00Z</updated></entry></feed>', 's', now)[0].p, now);
});
test('thèmes : rubrique, puis mots', () => {
  assert.equal(theme({ u: 'https://x.fr/faits-divers/a.html', t: 'x', d: '' }), 'faits-divers');
  assert.equal(theme({ u: 'https://x.fr/a.html', t: 'Le PSG gagne son match', d: 'Un championnat relancé' }), 'sport');
  assert.equal(theme({ u: 'https://x.fr/a.html', t: 'Bonjour', d: '' }), 'autre');
});
test('regroupe un même fait, sépare les faits voisins', () => {
  const g = regrouper([
    a('1', 'Incendie à Valmont : une usine de peinture évacuée', 3), a('2', "Valmont : un violent incendie ravage une usine de peinture", 2), a('3', "Incendie d'une usine à Valmont, le trafic interrompu", 1),
    a('4', 'Incendie à Ormeval : un immeuble détruit', 2), a('5', "Musées : l'entrée du dimanche en débat", 1), a('6', 'Musée : un tableau volé à Ormeval', 1), a('7', 'Le budget adopté au Sénat', 1)]);
  assert.deepEqual(g.filter(x => x.a.length > 1).map(x => [...x.a].sort()), [['1', '2', '3']]);
});
test('un article ancien ne rejoint pas un sujet du jour', () => assert.equal(regrouper([a('1', 'Incendie usine peinture Valmont', 60), a('2', 'Incendie usine peinture Valmont', 1)]).length, 2));
test('adresses non web refusées', () => { assert.equal(lien('data:text/html,x'), ''); assert.equal(lien('rien'), ''); });
test("reprises d'agence : la première parution reste l'original", () => {
  const t = "Incendie d'une usine de peinture à Valmont", d = 'Le feu a ravagé un bâtiment industriel dans la nuit, sans victime.';
  const [g] = regrouper([a('1', t, 4, d), a('2', t, 3, d), a('3', 'Valmont : une usine de peinture en feu, les riverains témoignent', 2, 'Récit sur place avec les habitants évacués du quartier voisin.')]);
  assert.equal(g.a.length, 3); assert.deepEqual(g.rep, ['2']);
  assert.equal(lireFlux('<item><title>T</title><link>https://x.fr/a</link><dc:creator>Le Journal avec AFP</dc:creator></item>', 's', now)[0].ag, 'AFP');
});
test('dates : française, absente mais dans l’adresse, inconnue', () => {
  assert.equal(lireDate('mer., 30 déc. 2026 23:12:00 +0100', '').p, Date.UTC(2026, 11, 30, 22, 12));
  assert.equal(lireDate('mercredi 30 décembre 2026 à 8h05 +01:00', '').p, Date.UTC(2026, 11, 30, 7, 5));
  assert.equal(lireDate('', 'https://x.fr/a-29-12-2026-ABC.php').jour, Date.UTC(2026, 11, 29, 12));
  const f = u => lireFlux(`<item><title>t</title><link>${u}</link></item>`, 's', now)[0];
  assert.equal(f('https://x.fr/a-30-12-2026-A.php').p, null); assert.equal(f('https://x.fr/a-28-12-2026-A.php').p, Date.UTC(2026, 11, 28, 12)); assert.equal(f('https://x.fr/a').nd, 1);
});

test('deux décisions de la même institution restent deux sujets', () => {
  const t = Date.UTC(2026, 11, 30, 12), L = ["Le Conseil constitutionnel valide l'essentiel de la loi élargissant l'indemnisation des victimes des essais nucléaires", "Indemnisation des victimes des essais nucléaires : l'essentiel de la loi validé par le Conseil constitutionnel", "Le Conseil constitutionnel valide l'essentiel du budget de l'État et de la Sécu, mais censure la taxe lapin", "Budget de la Sécu : le Conseil constitutionnel valide l'essentiel du texte mais retoque la taxe lapin"];
  const bruit = Array.from({ length: 60 }, (_, i) => `Autre${i} nouvelle${i} locale${i}`);
  const g = regrouper([...L, ...bruit].map((x, i) => ({ id: 'a' + i, s: 's' + i, t: x, d: '', p: t + i, th: 'politique' }))).filter(g => g.a.length > 1).map(g => [...g.a].sort().join());
  assert.deepEqual(g.sort(), ['a0,a1', 'a2,a3']);
});
test('un flux piégé est lu en temps borné', () => {
  const t = performance.now();
  for (const x of ['<item>' + '<link '.repeat(80000), '<item>'.repeat(80000), '<item>' + '<![CDATA['.repeat(80000), '<item><title>' + '<'.repeat(300000)]) lireFlux(x, 'x');
  assert.ok(performance.now() - t < 2000);
});
