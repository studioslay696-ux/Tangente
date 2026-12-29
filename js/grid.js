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

// Cadres d'une grille : par défaut le plan entier, avec une ligne forte au milieu. Le packaging remplace ceci :
// la grille se cale alors sur le coin de chaque gabarit, et la mise en page (colonnes, marges) se fait dans chaque face.
let gridFramesOf = b => [{ R: b, ax: b.x + b.w / 2, ay: b.y + b.h / 2, boxes: [b] }];
const gridUnit = g => g.mm ? 96 / 25.4 : 1; // une grille en mm (packaging) ou en px
const gridStep = g => Math.max(g.mm ? .5 : 1, g.step) * gridUnit(g);

function drawGrids(ctx) {
  const z = S.view.z;
  for (const b of doc.boards) {
    const g = gridOf(b); if (!g?.on) continue;
    const u = gridUnit(g), step = gridStep(g), sub = Math.max(1, Math.round(g.sub)), small = step * z < 6, every = small ? sub : 1, lay = { ...g, margin: g.margin * u, gutter: g.gutter * u };
    for (const F of gridFramesOf(b)) {
      const R = F.R, p = toScr(R), W = R.w * z, H = R.h * z;
      ctx.save(); ctx.beginPath(); ctx.rect(p.x, p.y, W, H); ctx.clip(); ctx.strokeStyle = g.color; ctx.lineWidth = 1;
      // quadrillage : une ligne forte passe par le point d'appui ; si les carreaux deviennent trop petits, on ne garde que les fortes
      if (step * z * every >= 6) {
        for (const [axis, a, lo, hi] of [['x', F.ax, R.x, R.x + R.w], ['y', F.ay, R.y, R.y + R.h]]) {
          const st = step * every;
          for (let k = Math.ceil((lo - a) / st - 1e-6); a + k * st <= hi + 1e-6; k++) {
            const strong = ((k * every) % sub + sub) % sub === 0; ctx.globalAlpha = g.alpha * (strong ? 1 : .45);
            const v = a + k * st, s = axis === 'x' ? Math.round(toScr({ x: v, y: 0 }).x) + .5 : Math.round(toScr({ x: 0, y: v }).y) + .5; ctx.beginPath();
            if (axis === 'x') { ctx.moveTo(s, p.y); ctx.lineTo(s, p.y + H); } else { ctx.moveTo(p.x, s); ctx.lineTo(p.x + W, s); }
            ctx.stroke();
          }
        }
      }
      // mise en page : colonnes et rangées teintées, marges en pointillés, dans chaque cadre de mise en page
      ctx.fillStyle = g.color;
      for (const B of F.boxes) {
        const q = toScr(B), BW = B.w * z, BH = B.h * z, cs = gridBands(B.x, B.w, g.cols, lay), rs = gridBands(B.y, B.h, g.rows, lay);
        for (const [a, c] of cs) { ctx.globalAlpha = g.alpha * .4; const s = toScr({ x: a, y: 0 }).x; ctx.fillRect(s, q.y, (c - a) * z, BH); }
        for (const [a, c] of rs) { ctx.globalAlpha = g.alpha * .4; const s = toScr({ x: 0, y: a }).y; ctx.fillRect(q.x, s, BW, (c - a) * z); }
        if ((g.cols > 0 || g.rows > 0) && lay.margin > 0) { ctx.globalAlpha = Math.min(1, g.alpha * 2); ctx.setLineDash([4, 3]); const m = Math.min(lay.margin, B.w / 2, B.h / 2) * z; ctx.strokeRect(q.x + m + .5, q.y + m + .5, BW - 2 * m, BH - 2 * m); ctx.setLineDash([]); }
      }
      ctx.restore();
    }
  }
}

// Lignes de grille proches des valeurs à accrocher : quadrillage (la plus proche), bords des colonnes et marges
function gridNear(axis, vals) {
  const out = [];
  for (const b of doc.boards) {
    const g = gridOf(b); if (!g?.on) continue;
    const u = gridUnit(g), step = gridStep(g), lay = { ...g, margin: g.margin * u, gutter: g.gutter * u };
    for (const F of gridFramesOf(b)) {
      const a = axis === 'x' ? F.ax : F.ay, lo = axis === 'x' ? F.R.x : F.R.y, hi = lo + (axis === 'x' ? F.R.w : F.R.h);
      for (const v of vals) { const k = a + Math.round((v - a) / step) * step; if (k >= lo - 1e-6 && k <= hi + 1e-6) out.push({ v: k, b }); }
      for (const B of F.boxes) gridBands(axis === 'x' ? B.x : B.y, axis === 'x' ? B.w : B.h, axis === 'x' ? g.cols : g.rows, lay).forEach(([p, c]) => out.push({ v: p, b }, { v: c, b }));
    }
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
      num('Pas', g.step, v => e('step', v), { min: g.mm ? .5 : 1, max: 5000, key: 'gpas' + b.id, unit: g.mm ? ' mm' : ' px', title: g.mm ? 'Taille d’un carreau, calé sur le coin du gabarit' : 'Taille d’un carreau' }),
      num('Ligne forte', g.sub, v => e('sub', Math.round(v)), { min: 1, max: 100, key: 'gsub' + b.id, title: 'Une ligne forte tous les N carreaux' }),
      el('div', { class: 'large rangee', style: 'flex-wrap:nowrap;gap:6px' },
        chip({ type: 'solid', color: g.color, opacity: 1 }, 'Couleur de la grille', a => openPicker(a, { list: () => { const t = B(); t.grid = { ...gridOf(t) }; return [t.grid]; }, prop: 'color', done: () => commit('Couleur de la grille', 'gcol' + b.id) })),
        slider('Opacité', Math.round(g.alpha * 100), v => e('alpha', v / 100), { unit: ' %' })),
      num('Colonnes', g.cols, v => e('cols', Math.round(v)), { min: 0, max: 48, key: 'gcols' + b.id, title: 'Colonnes de mise en page (0 : aucune)' }),
      num('Rangées', g.rows, v => e('rows', Math.round(v)), { min: 0, max: 48, key: 'grows' + b.id, title: 'Rangées de mise en page (0 : aucune)' }),
      num('Gouttière', g.gutter, v => e('gutter', v), { min: 0, max: 2000, key: 'ggut' + b.id, unit: g.mm ? ' mm' : ' px', title: 'Espace entre colonnes et rangées' }),
      num('Marge', g.margin, v => e('margin', v), { min: 0, max: 5000, key: 'gmarge' + b.id, unit: g.mm ? ' mm' : ' px', title: g.mm ? 'Marge dans chaque face (la zone de sécurité, par exemple)' : 'Marge autour de la mise en page' }));
  });
  return bloc('Grille', null, ...rows);
}

// Croisement de grille le plus proche d'un point, sur le plan de travail qui le contient (grille affichée seulement).
// Pas fin si les petits carreaux sont visibles à l'écran, sinon celui des lignes fortes.
function gridPoint(p) {
  const pad = 24 / S.view.z;
  for (const b of doc.boards) {
    const g = gridOf(b); if (!g?.on) continue;
    for (const F of gridFramesOf(b)) {
      const R = F.R; if (p.x < R.x - pad || p.x > R.x + R.w + pad || p.y < R.y - pad || p.y > R.y + R.h + pad) continue;
      let st = gridStep(g); if (st * S.view.z < 6) st *= Math.max(1, Math.round(g.sub));
      const r = (v, a, lo, len) => { const k0 = Math.ceil((lo - a) / st - 1e-6), k1 = Math.floor((lo + len - a) / st + 1e-6); return a + clamp(Math.round((v - a) / st), k0, k1) * st; };
      return { x: r(p.x, F.ax, R.x, R.w), y: r(p.y, F.ay, R.y, R.h) };
    }
  }
  return null;
}
