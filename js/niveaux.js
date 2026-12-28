// Modificateur Courbes de niveau : une forme fermée devient un relief de carte, des lignes qui suivent son bord
// et ondulent autour de collines. Peu de réglages : nombre de lignes, relief, taille des collines, autre tirage.
'use strict';

ICO.m_levels = '<path d="M3 10c0-4 4-7 8-6s6 4 5 7-5 5-8 4-5-2-5-5z"/><path d="M6.5 10c0-2 2-3.5 4-3s3 2 2.5 3.5-2.5 2.5-4 2-2.5-1-2.5-2.5z"/>';

// bruit doux et répétable (valeurs sur une grille, interpolées)
function levelNoise(rnd) {
  const T = Float32Array.from({ length: 512 }, () => rnd());
  const at = (i, j) => T[((i * 73856093) ^ (j * 19349663)) & 511];
  const s = t => t * t * (3 - 2 * t);
  const n1 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = s(x - i), v = s(y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
  return (x, y) => (n1(x, y) * .6 + n1(x * 2.1 + 17, y * 2.1 + 5) * .28 + n1(x * 4.3 + 3, y * 4.3 + 41) * .12);
}

// lignes d'égale hauteur dans une grille (carrés qui marchent) : des boucles fermées
function isoLoops(v, W, H, lv, X, Y) {
  const pt = new Map(), seg = [];
  const edge = (i, j, h) => { // point sur l'arête qui part du nœud (i, j), horizontale ou verticale
    const key = (h ? 'h' : 'v') + i + ',' + j; if (pt.has(key)) return key;
    const a = v[j * W + i], b = h ? v[j * W + i + 1] : v[(j + 1) * W + i], t = clamp((lv - a) / (b - a || 1e-9), 0, 1);
    pt.set(key, h ? { x: X(i + t), y: Y(j) } : { x: X(i), y: Y(j + t) }); return key;
  };
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = v[j * W + i] > lv, b = v[j * W + i + 1] > lv, c = v[(j + 1) * W + i + 1] > lv, d = v[(j + 1) * W + i] > lv;
    const k = a * 8 + b * 4 + c * 2 + d; if (!k || k === 15) continue;
    const T = () => edge(i, j, 1), R = () => edge(i + 1, j, 0), B = () => edge(i, j + 1, 1), L = () => edge(i, j, 0);
    const mid = (v[j * W + i] + v[j * W + i + 1] + v[(j + 1) * W + i + 1] + v[(j + 1) * W + i]) / 4 > lv;
    switch (k) {
      case 1: case 14: seg.push([L(), B()]); break; case 2: case 13: seg.push([B(), R()]); break;
      case 3: case 12: seg.push([L(), R()]); break; case 4: case 11: seg.push([T(), R()]); break;
      case 6: case 9: seg.push([T(), B()]); break; case 7: case 8: seg.push([L(), T()]); break;
      case 5: if (mid) seg.push([L(), T()], [B(), R()]); else seg.push([L(), B()], [T(), R()]); break;
      case 10: if (mid) seg.push([L(), B()], [T(), R()]); else seg.push([L(), T()], [B(), R()]); break;
    }
  }
  const by = new Map(); seg.forEach((s, n) => s.forEach(p => { if (!by.has(p)) by.set(p, []); by.get(p).push(n); }));
  const used = new Uint8Array(seg.length), loops = [];
  for (let n = 0; n < seg.length; n++) {
    if (used[n]) continue; used[n] = 1; const L = [seg[n][0], seg[n][1]];
    for (;;) { const last = L.at(-1), m = (by.get(last) || []).find(q => !used[q]); if (m === undefined) break; used[m] = 1; L.push(seg[m][0] === last ? seg[m][1] : seg[m][0]); }
    if (L.length > 4) loops.push({ closed: L[0] === L.at(-1), pts: L.map(k => pt.get(k)) });
  }
  return loops;
}

LPE.levels = {
  name: 'Courbes de niveau', d: { count: 9, relief: 45, hills: 50, seed: 1, keep: true },
  // à l'ajout : des lignes plutôt qu'un aplat (la couleur du remplissage passe au contour)
  onAdd: q => {
    if (!(q.strokes || []).some(isOn)) q.strokes = [...(q.strokes || []), { ...clone(S.stroke), color: paintHex((q.fills || []).find(isOn)), width: 1.5 }];
    (q.fills || []).forEach(f => { f.on = false; });
  },
  run: (subs, e, n) => {
    if (!allClosed(subs)) return subs; const b = subsBounds(subs); if (!b || b.w < 2 || b.h < 2) return subs;
    const G = 170, cs = Math.max(b.w, b.h) / G, W = Math.ceil(b.w / cs) + 4, H = Math.ceil(b.h / cs) + 4, x0 = b.x - 2 * cs, y0 = b.y - 2 * cs;
    const X = i => x0 + i * cs, Y = j => y0 + j * cs;
    // dedans / dehors, puis distance au bord (chanfrein)
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    x.setTransform(1 / cs, 0, 0, 1 / cs, -x0 / cs + .5, -y0 / cs + .5); x.fill(toPath2D(subs), n?.rule || 'nonzero');
    const A = x.getImageData(0, 0, W, H).data, D = new Float32Array(W * H), BIG = 1e9;
    for (let i = 0; i < W * H; i++) D[i] = A[i * 4 + 3] > 127 ? BIG : 0;
    const relax = (i, j, di, dj, w) => { const q = (j + dj) * W + i + di; if (D[q] + w < D[j * W + i]) D[j * W + i] = D[q] + w; };
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) if (D[j * W + i]) { relax(i, j, -1, 0, 1); relax(i, j, 0, -1, 1); relax(i, j, -1, -1, 1.414); relax(i, j, 1, -1, 1.414); }
    for (let j = H - 2; j > 0; j--) for (let i = W - 2; i > 0; i--) if (D[j * W + i]) { relax(i, j, 1, 0, 1); relax(i, j, 0, 1, 1); relax(i, j, 1, 1, 1.414); relax(i, j, -1, 1, 1.414); }
    let dmax = 0; for (let i = 0; i < W * H; i++) if (D[i] < BIG && D[i] > dmax) dmax = D[i]; if (!dmax) return subs;
    // hauteur : la distance au bord, plus des collines (le relief), qui s'effacent près du bord pour que les lignes restent dedans
    const rel = clamp(e.relief / 100, 0, 1), wave = Math.max(4, G * (1.15 - clamp(e.hills, 0, 100) / 100)) / 2.2, noise = levelNoise(lpeRnd(n || { id: 'x' }, e));
    const v = new Float32Array(W * H); let hi = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const q = j * W + i, d = D[q] / dmax; if (!D[q]) { v[q] = -1; continue; }
      const t = Math.min(1, d / .45), edgeIn = t * t * (3 - 2 * t), h = d * (1 - rel * .7) + rel * noise(i / wave, j / wave) * edgeIn * 1.1;
      v[q] = h;
    }
    // lissage du relief (les lignes ne tremblent pas), le dehors reste dehors
    const tmp = new Float32Array(W * H);
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const q = j * W + i; if (!D[q]) { tmp[q] = -1; continue; } let sum = 0, cnt = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const r = q + dj * W + di; if (D[r]) { sum += v[r]; cnt++; } } tmp[q] = sum / cnt; }
      for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const q = j * W + i; if (D[q]) v[q] = tmp[q]; }
    }
    for (let q = 0; q < W * H; q++) if (D[q] && v[q] > hi) hi = v[q];
    const N = clamp(Math.round(e.count), 1, 80), out = e.keep ? [...subs] : [];
    for (let l = 1; l <= N; l++) for (const s of isoLoops(v, W, H, hi * l / (N + 1), X, Y)) {
      // allège les points puis les arrondit
      const keep = [s.pts[0]]; for (const p of s.pts) if (dist(p, keep.at(-1)) >= cs * 1.4) keep.push(p);
      if (s.closed && keep.length > 2 && dist(keep[0], keep.at(-1)) < cs * 1.4) keep.pop();
      if (keep.length < 3) continue;
      const o = { closed: s.closed, pts: keep.map(p => P(p.x, p.y, 'u')) }; autoSmooth(o); out.push(o);
    }
    return out.length ? out : subs;
  },
  ui: (e, set) => [
    num('Lignes', e.count, v => set({ count: clamp(Math.round(v), 1, 80) }), { min: 1, max: 80, key: 'nvc' }),
    num('Relief', e.relief, v => set({ relief: clamp(v, 0, 100) }), { min: 0, max: 100, unit: ' %', key: 'nvr', title: '0 : lignes parallèles au bord ; 100 : collines marquées' }),
    num('Collines', e.hills, v => set({ hills: clamp(v, 0, 100) }), { min: 0, max: 100, unit: ' %', key: 'nvh', title: 'Peu de grandes collines (0) ou beaucoup de petites (100)' }),
    el('button', { class: 'btn', type: 'button', onclick: () => set({ seed: (e.seed || 0) + 1 }) }, 'Autre tirage'),
    el('div', { class: 'large' }, lpeCheck('Garder le contour de la forme', e.keep, v => set({ keep: v }))),
  ],
};
