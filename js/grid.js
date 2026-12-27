// Grille de guidage, réglée par plan de travail et enregistrée avec le document.
// Deux grilles superposables : un quadrillage (pas + subdivision) et une mise en page (colonnes, rangées, gouttière, marge).
'use strict';

const GRID0 = { on: true, step: 20, sub: 5, color: '#2B7FD6', alpha: .35, cols: 0, rows: 0, gutter: 20, margin: 40 };
const gridOf = b => b.grid ? { ...GRID0, ...b.grid } : null;
const gridShown = () => doc.boards.some(b => b.grid?.on);
// Le quadrillage est centré sur le plan : une ligne forte passe par le milieu, et les deux bords tombent pareil,
// quel que soit le format. Renvoie la position (depuis le bord) de la première ligne fine.
const gridStart = (len, step, sub) => { const big = step * sub, mid = ((len / 2) % big + big) % big; return { mid, first: mid % step }; };

// Bandes de la mise en page sur un axe : [début, fin] de chaque colonne (ou rangée), en coordonnées document
function gridBands(o, len, n, g) {
  if (!(n > 0)) return [];
  const m = Math.min(g.margin, len / 2), gut = Math.max(0, g.gutter), w = (len - 2 * m - gut * (n - 1)) / n; if (w <= 0) return [];
  return Array.from({ length: n }, (_, i) => { const a = o + m + i * (w + gut); return [a, a + w]; });
}

function drawGrids(ctx) {
  const z = S.view.z;
  for (const b of doc.boards) {
    const g = gridOf(b); if (!g?.on) continue;
    const p = toScr(b), W = b.w * z, H = b.h * z;
    ctx.save(); ctx.beginPath(); ctx.rect(p.x, p.y, W, H); ctx.clip(); ctx.strokeStyle = g.color; ctx.lineWidth = 1;
    // quadrillage : si les carreaux deviennent trop petits à l'écran, on ne garde que les lignes fortes
    const step = Math.max(1, g.step), sub = Math.max(1, Math.round(g.sub)), small = step * z < 6, every = small ? sub : 1;
    if (step * z * every >= 6) {
      for (const [axis, len, o] of [['x', b.w, p.x], ['y', b.h, p.y]]) {
        const { mid, first } = gridStart(len, step, sub), v0 = small ? mid : first;
        for (let v = v0; v <= len + 1e-6; v += step * every) {
          const strong = ((Math.round((v - mid) / step) % sub) + sub) % sub === 0; ctx.globalAlpha = g.alpha * (strong ? 1 : .45);
          const s = Math.round(o + v * z) + .5; ctx.beginPath();
          if (axis === 'x') { ctx.moveTo(s, p.y); ctx.lineTo(s, p.y + H); } else { ctx.moveTo(p.x, s); ctx.lineTo(p.x + W, s); }
          ctx.stroke();
        }
      }
    }
    // mise en page : colonnes et rangées teintées, marges en pointillés
    const cs = gridBands(b.x, b.w, g.cols, g), rs = gridBands(b.y, b.h, g.rows, g);
    ctx.fillStyle = g.color;
    for (const [a, c] of cs) { ctx.globalAlpha = g.alpha * .4; const s = toScr({ x: a, y: 0 }).x; ctx.fillRect(s, p.y, (c - a) * z, H); }
    for (const [a, c] of rs) { ctx.globalAlpha = g.alpha * .4; const s = toScr({ x: 0, y: a }).y; ctx.fillRect(p.x, s, W, (c - a) * z); }
    if ((g.cols > 0 || g.rows > 0) && g.margin > 0) { ctx.globalAlpha = Math.min(1, g.alpha * 2); ctx.setLineDash([4, 3]); const m = g.margin * z; ctx.strokeRect(p.x + m + .5, p.y + m + .5, W - 2 * m, H - 2 * m); ctx.setLineDash([]); }
    ctx.restore();
  }
}

// Lignes de grille proches des valeurs à accrocher : quadrillage (la plus proche), bords des colonnes et marges
function gridNear(axis, vals) {
  const out = [];
  for (const b of doc.boards) {
    const g = gridOf(b); if (!g?.on) continue;
    const o = axis === 'x' ? b.x : b.y, len = axis === 'x' ? b.w : b.h, step = Math.max(1, g.step);
    const f0 = gridStart(len, step, Math.max(1, Math.round(g.sub))).first;
    for (const v of vals) { const k = Math.round((v - o - f0) / step) * step + f0; if (k >= -1e-6 && k <= len + 1e-6) out.push({ v: o + k, b }); }
    const bands = gridBands(o, len, axis === 'x' ? g.cols : g.rows, g);
    bands.forEach(([a, c]) => out.push({ v: a, b }, { v: c, b }));
  }
  return out;
}

function toggleGrid() {
  const on = !gridShown();
  doc.boards.forEach(b => { if (on) b.grid = { ...GRID0, ...b.grid, on: true }; else if (b.grid) b.grid.on = false; });
  commit(on ? 'Afficher la grille' : 'Masquer la grille'); toast(on ? 'Grille affichée' : 'Grille masquée');
}

function gridPanel() {
  const rows = doc.boards.map(b => {
    const B = () => doc.boards.find(q => q.id === b.id), g = gridOf(b) || { ...GRID0, on: false };
    const e = (k, v) => { const t = B(); t.grid = { ...gridOf(t) || { ...GRID0, on: false }, [k]: v }; commit('Grille', 'grille' + k + b.id); };
    const head = el('label', { class: 'case large' }, el('input', { type: 'checkbox', checked: g.on, onchange: q => e('on', q.target.checked) }), doc.boards.length > 1 ? `Grille de ${b.name}` : 'Afficher la grille');
    if (!g.on) return el('div', { class: 'grille' }, head);
    return el('div', { class: 'grille' }, head,
      num('Pas', g.step, v => e('step', v), { min: 1, max: 5000, key: 'gpas' + b.id, unit: ' px', title: 'Taille d’un carreau' }),
      num('Ligne forte', g.sub, v => e('sub', Math.round(v)), { min: 1, max: 100, key: 'gsub' + b.id, title: 'Une ligne forte tous les N carreaux' }),
      el('div', { class: 'large rangee', style: 'flex-wrap:nowrap;gap:6px' },
        chip({ type: 'solid', color: g.color, opacity: 1 }, 'Couleur de la grille', a => openPicker(a, { list: () => { const t = B(); t.grid = { ...gridOf(t) }; return [t.grid]; }, prop: 'color', done: () => commit('Couleur de la grille', 'gcol' + b.id) })),
        slider('Opacité', Math.round(g.alpha * 100), v => e('alpha', v / 100), { unit: ' %' })),
      num('Colonnes', g.cols, v => e('cols', Math.round(v)), { min: 0, max: 48, key: 'gcols' + b.id, title: 'Colonnes de mise en page (0 : aucune)' }),
      num('Rangées', g.rows, v => e('rows', Math.round(v)), { min: 0, max: 48, key: 'grows' + b.id, title: 'Rangées de mise en page (0 : aucune)' }),
      num('Gouttière', g.gutter, v => e('gutter', v), { min: 0, max: 2000, key: 'ggut' + b.id, unit: ' px', title: 'Espace entre colonnes et rangées' }),
      num('Marge', g.margin, v => e('margin', v), { min: 0, max: 5000, key: 'gmarge' + b.id, unit: ' px', title: 'Marge autour de la mise en page' }));
  });
  return bloc('Grille', null, ...rows);
}

// Croisement de grille le plus proche d'un point, sur le plan de travail qui le contient (grille affichée seulement).
// Pas fin si les petits carreaux sont visibles à l'écran, sinon celui des lignes fortes.
function gridPoint(p) {
  const pad = 24 / S.view.z;
  for (const b of doc.boards) {
    const g = gridOf(b); if (!g?.on || p.x < b.x - pad || p.x > b.x + b.w + pad || p.y < b.y - pad || p.y > b.y + b.h + pad) continue;
    let st = Math.max(1, g.step); if (st * S.view.z < 6) st *= Math.max(1, Math.round(g.sub));
    const r = (v, o, len) => o + clamp(Math.round((v - o) / st) * st, 0, Math.floor(len / st + 1e-6) * st);
    return { x: r(p.x, b.x, b.w), y: r(p.y, b.y, b.h) };
  }
  return null;
}
