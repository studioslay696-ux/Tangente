// Démarrage.
'use strict';

// Nouveau document
{
  const d = $('#nouveau'), F = [['Écran', 1920, 1080], ['Carré', 1080, 1080], ['Story', 1080, 1920], ['Icône', 512, 512], ['A4 (150 ppp)', 1240, 1754], ['Logo', 1200, 800]], w = d.querySelector('[name=w]'), h = d.querySelector('[name=h]'), z = d.querySelector('.formats');
  const mark = () => [...z.children].forEach((b, i) => b.setAttribute('aria-pressed', String(+w.value === F[i][1] && +h.value === F[i][2])));
  $('#inverser-dims').append(icon('swap')); $('#inverser-dims').addEventListener('click', () => { [w.value, h.value] = [h.value, w.value]; mark(); });
  z.append(...F.map(([n, a, b]) => el('button', { type: 'button', onclick: () => { w.value = a; h.value = b; mark(); } }, n, el('span', {}, `${a} × ${b}`)))); mark(); d.addEventListener('input', mark);
  const start = () => { S.sel.clear(); S.pts.clear(); S.scope = null; pen = null; saveSoon(); setTool('select'); fitAll(); };
  d.addEventListener('close', async () => { if (d.returnValue !== 'ok') return; d.returnValue = ''; const W = clamp(Math.round(calc(w.value, 1200) || 1200), 1, 20000), H = clamp(Math.round(calc(h.value, 800) || 800), 1, 20000); await backup(); doc = newDoc(W, H); initHist('Document vide'); start(); });
  $('#revoir-demo').addEventListener('click', async () => { d.close(); await backup(); demo(); start(); });
}
// Entrée valide une boîte de dialogue au lieu d'annuler
document.querySelectorAll('dialog form').forEach(f => f.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); f.querySelector('[value=ok]').click(); } }));
addEventListener('pagehide', () => { if (doc) { endEdit?.(); clearTimeout(saveTimer); saveNow(); } });

(async () => {
  if (innerWidth < 900) document.body.classList.add('sans-histo');
  await Promise.all(['400 20px "Plex Cond"', '500 20px "Plex Cond"', '600 20px "Plex Cond"', '400 20px "Bricolage Grotesque"', '800 20px "Bricolage Grotesque"', '400 20px "Young Serif"'].map(f => document.fonts.load(f).catch(() => 0)));
  await loadFontLib().catch(() => null); // polices importées : chargées avant le premier dessin
  let ok = false; try { ok = await restore(); } catch { /* sauvegarde illisible : on repart d'une page vierge */ }
  if (ok) setSaved('Enregistré'); else { doc = newDoc(); initHist('Document vide'); } // l'affiche d'exemple reste dans Fichier › Nouveau document
  hint(); fitAll();
})();
