// Dégradés avancés : milieu vibrant (OKLCH), filet de dégradé, mélange de deux objets.
'use strict';

// ---------- OKLCH ----------
const okLch = h => { const [L, a, b] = toOk(col(h)); return [L, Math.hypot(a, b), (Math.atan2(b, a) * 180 / Math.PI + 360) % 360]; };
const lchLin = ([L, C, H]) => { // OKLCH → sRGB linéaire, sans écrêtage
  const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
};
// Couleur OKLCH ramenée dans l'écran en ne baissant que la chroma : teinte et clarté gardées
function fromLch([L, C, H]) {
  const inGamut = c => lchLin([L, c, H]).every(v => v >= -1e-4 && v <= 1 + 1e-4);
  let c = C; if (!inGamut(c)) { let lo = 0, hi = C; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (inGamut(m)) lo = m; else hi = m; } c = lo; }
  const a = c * Math.cos(H * Math.PI / 180), b = c * Math.sin(H * Math.PI / 180); return fromOk([L, a, b]);
}
const maxChroma = (L, H) => { let lo = 0, hi = .4; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (lchLin([L, m, H]).every(v => v >= -1e-4 && v <= 1 + 1e-4)) lo = m; else hi = m; } return lo; };

// ---------- Milieu vibrant ----------
// Le milieu d'un mélange direct perd de la chroma (il passe près du gris). On place un arrêt à mi-chemin dont la teinte
// suit l'arc le plus court et dont la chroma reste celle des bornes : le dégradé tourne autour du gris au lieu de le traverser.
function vibrantMid(c0, c1) {
  const A = okLch(c0), B = okLch(c1); let dh = B[2] - A[2]; if (dh > 180) dh -= 360; if (dh < -180) dh += 360;
  if (A[1] < .02) A[2] = B[2]; if (B[1] < .02) B[2] = A[2]; if (A[1] < .02 || B[1] < .02) dh = 0;
  return fromLch([(A[0] + B[0]) / 2, Math.max(A[1], B[1]), (A[2] + dh / 2 + 360) % 360]);
}
// Ajoute (ou recentre) l'arrêt du milieu entre les deux arrêts qui encadrent la position voulue
function addVibrant(p) {
  const st = [...p.stops].sort((a, b) => a.o - b.o); if (st.length < 2) return -1;
  let i = 0, gap = -1; for (let k = 0; k < st.length - 1; k++) if (st[k + 1].o - st[k].o > gap) { gap = st[k + 1].o - st[k].o; i = k; }
  const a = st[i], b = st[i + 1], s = { o: round((a.o + b.o) / 2, 4), c: vibrantMid(a.c, b.c), a: ((a.a ?? 1) + (b.a ?? 1)) / 2 };
  p.stops.push(s); return p.stops.length - 1;
}
// Arrêts voisins d'un arrêt (dans l'ordre des positions)
const stopNeighbors = (p, s) => { const st = [...p.stops].sort((a, b) => a.o - b.o), i = st.indexOf(s); return i > 0 && i < st.length - 1 ? [st[i - 1], st[i + 1]] : null; };
// Bloc du sélecteur : teinte et vivacité de l'arrêt choisi, en OKLCH ; « Équidistant » le replace au milieu de ses voisins
function vibrantBloc(p, si, apply, draw, choose) {
  const s = p.stops[si]; if (!s) return null; const nb = stopNeighbors(p, s), [L, C, H] = okLch(s.c), mx = Math.max(.01, maxChroma(L, H));
  const setLch = (lch, l) => apply(z => { const q = z.stops?.[si]; if (q) q.c = fromLch(lch); }, l);
  const hue = el('input', { type: 'range', class: 'teinte', min: 0, max: 359, step: 1, 'aria-label': 'Teinte de l’arrêt (OKLCH)', onpointerdown: holdUI }); hue.value = H;
  hue.addEventListener('input', () => { setLch([L, C, +hue.value], 'Teinte du milieu'); vib.value = Math.round(Math.min(1, C / Math.max(.01, maxChroma(L, +hue.value))) * 100); });
  hue.addEventListener('change', draw);
  const vib = el('input', { type: 'range', min: 0, max: 100, step: 1, 'aria-label': 'Vivacité', onpointerdown: holdUI }); vib.value = Math.round(Math.min(1, C / mx) * 100);
  vib.addEventListener('input', () => setLch([L, maxChroma(L, +hue.value) * vib.value / 100, +hue.value], 'Vivacité du milieu')); vib.addEventListener('change', draw);
  return el('div', { class: 'vibrant' },
    el('div', { class: 'rangee', style: 'justify-content:space-between' }, el('strong', {}, 'Milieu vibrant'),
      el('button', { class: 'btn', type: 'button', onclick: () => { const k = addVibrant(p); apply(z => { if (z !== p) addVibrant(z); }, 'Milieu vibrant'); choose(k); } }, 'Ajouter un milieu'),
      nb && el('button', { class: 'btn', type: 'button', title: 'Placer cet arrêt à égale distance de ses voisins', onclick: () => { apply(z => { const q = z.stops?.[si], n2 = q && stopNeighbors(z, q); if (n2) q.o = round((n2[0].o + n2[1].o) / 2, 4); }, 'Recentrer le milieu'); draw(); } }, 'Équidistant')),
    el('label', { class: 'curseur' }, el('span', {}, 'Teinte'), hue), el('label', { class: 'curseur' }, el('span', {}, 'Vivacité'), vib),
    el('p', { class: 'note' }, nb ? 'Tourne la teinte de cet arrêt : clarté gardée, couleur toujours affichable.' : 'Choisis un arrêt central, ou ajoute un milieu entre deux couleurs.'));
}

// ---------- Filet de dégradé ----------
// Peinture { type: 'mesh', rows, cols, pts: [{ x, y, c }] } : (rows + 1) × (cols + 1) nœuds, rangée par rangée,
// positions relatives à la boîte de l'objet (comme les dégradés). Surface de Catmull-Rom : elle passe par chaque nœud,
// sans poignées à régler ; couleurs interpolées en OKLab, puis rendu par triangles ombrés (Gouraud).
const MESH_SUB = 14;
const meshAt = (p, i, j) => p.pts[clamp(j, 0, p.rows) * (p.cols + 1) + clamp(i, 0, p.cols)];
// Cubique monotone (Fritsch-Carlson) : passe par chaque nœud comme Catmull-Rom, mais ne dépasse jamais entre deux
// nœuds. Pas de halo de couleur inventée, et la surface ne se replie plus quand des nœuds sont rapprochés.
const tang = (d0, d1) => { if (d0 * d1 <= 0) return 0; const m = (d0 + d1) / 2, k = 3 * Math.min(Math.abs(d0), Math.abs(d1)); return Math.abs(m) > k ? Math.sign(m) * k : m; };
const cr = (a, b, c, d, t) => { const m1 = tang(b - a, c - b), m2 = tang(c - b, d - c), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * c + (t3 - t2) * m2; };
// Valeurs d'un nœud prolongées au-delà du bord par symétrie, pour que le bord reste une courbe douce
function meshVals(p) {
  const W = p.cols + 1, H = p.rows + 1, V = p.pts.map(q => [q.x, q.y, ...toOk(col(q.c))]);
  return (i, j) => {
    if (i >= 0 && i < W && j >= 0 && j < H) return V[j * W + i];
    const ci = clamp(i, 0, W - 1), cj = clamp(j, 0, H - 1), a = V[cj * W + ci];
    const ri = i < 0 ? Math.min(1, W - 1) : i >= W ? Math.max(0, W - 2) : ci, rj = j < 0 ? Math.min(1, H - 1) : j >= H ? Math.max(0, H - 2) : cj, b = V[rj * W + ri];
    return a.map((v, k) => 2 * v - b[k]);
  };
}
// Point de la surface aux paramètres (u, v), u ∈ [0, cols], v ∈ [0, rows] : [x, y, L, a, b]
function meshEval(p, u, v, get = meshVals(p)) {
  const i = clamp(Math.floor(u), 0, p.cols - 1), j = clamp(Math.floor(v), 0, p.rows - 1), s = u - i, t = v - j, rowsV = [];
  for (let dj = -1; dj <= 2; dj++) { const a = get(i - 1, j + dj), b = get(i, j + dj), c = get(i + 1, j + dj), d = get(i + 2, j + dj); rowsV.push(a.map((_, k) => cr(a[k], b[k], c[k], d[k], s))); }
  return rowsV[0].map((_, k) => cr(rowsV[0][k], rowsV[1][k], rowsV[2][k], rowsV[3][k], t));
}
const meshCache = new Map();
function meshCanvas(p, W, H) {
  const key = JSON.stringify([p.rows, p.cols, p.pts, p.opacity ?? 1, W, H]); let cv = meshCache.get(key);
  if (cv) { meshCache.delete(key); meshCache.set(key, cv); return cv; }
  cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d'), al = Math.round(255 * (p.opacity ?? 1));
  const NU = p.cols * MESH_SUB, NV = p.rows * MESH_SUB, get = meshVals(p), G = [];
  for (let b = 0; b <= NV; b++) for (let a = 0; a <= NU; a++) { const e = meshEval(p, a / MESH_SUB, b / MESH_SUB, get); G.push([e[0] * W, e[1] * H, ...hexRgb(fromOk([e[2], e[3], e[4]]))]); }
  // Triangles ombrés (Gouraud) dans une image W × H, coordonnées multipliées par k
  const raster = (W, H, k) => { const img = new ImageData(W, H), D = img.data; return { img, tri: (A, B, C) => { A = [A[0] * k, A[1] * k, ...A.slice(2)]; B = [B[0] * k, B[1] * k, ...B.slice(2)]; C = [C[0] * k, C[1] * k, ...C.slice(2)];
    const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
    const den = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if (Math.abs(den) < 1e-9) return;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + .5, py = y + .5, w1 = ((B[1] - C[1]) * (px - C[0]) + (C[0] - B[0]) * (py - C[1])) / den, w2 = ((C[1] - A[1]) * (px - C[0]) + (A[0] - C[0]) * (py - C[1])) / den, w3 = 1 - w1 - w2;
      if (w1 < -1e-3 || w2 < -1e-3 || w3 < -1e-3) continue; const o = (y * W + x) * 4;
      D[o] = w1 * A[2] + w2 * B[2] + w3 * C[2]; D[o + 1] = w1 * A[3] + w2 * B[3] + w3 * C[3]; D[o + 2] = w1 * A[4] + w2 * B[4] + w3 * C[4]; D[o + 3] = al;
    }
  } }; };
  // Au-delà du filet, les couleurs du bord continuent jusqu'au bord de la forme, perpendiculairement au bord du filet
  // (en éventail aux coins) : un nœud rentré vers l'intérieur ne laisse plus voir le remplissage du dessous.
  const at = (a, b) => G[b * (NU + 1) + a], ring = [];
  for (let a = 0; a < NU; a++) ring.push(at(a, 0)); for (let b = 0; b < NV; b++) ring.push(at(NU, b));
  for (let a = NU; a > 0; a--) ring.push(at(a, NV)); for (let b = NV; b > 0; b--) ring.push(at(0, b));
  const R = ring.filter((q, i) => Math.hypot(q[0] - ring[(i + 1) % ring.length][0], q[1] - ring[(i + 1) % ring.length][1]) > 1e-6), nR = R.length;
  const area = R.reduce((t, q, i) => { const r = R[(i + 1) % nR]; return t + q[0] * r[1] - r[0] * q[1]; }, 0), sg = area >= 0 ? 1 : -1, far = 4 * Math.max(W, H);
  const nrm = (q, r) => { const dx = r[0] - q[0], dy = r[1] - q[1], l = Math.hypot(dx, dy) || 1; return [sg * dy / l, -sg * dx / l]; }, out = [];
  R.forEach((q, i) => {
    const nb = nrm(R[(i - 1 + nR) % nR], q), na = nrm(q, R[(i + 1) % nR]), ang = Math.acos(clamp(nb[0] * na[0] + nb[1] * na[1], -1, 1)), k = Math.max(1, Math.ceil(ang / .15));
    for (let j = 0; j <= k; j++) { if (k === 1 && j !== 1) continue; const t = k === 1 ? .5 : j / k, dx = nb[0] * (1 - t) + na[0] * t, dy = nb[1] * (1 - t) + na[1] * t, l = Math.hypot(dx, dy) || 1; out.push([q, [q[0] + dx / l * far, q[1] + dy / l * far, q[2], q[3], q[4]]]); }
  });
  // (en basse résolution : la couleur ne varie pas le long d'un rayon, et ces longs triangles coûteraient cher)
  const lw = Math.max(4, Math.ceil(W / 4)), lh = Math.max(4, Math.ceil(H / 4)), lo = raster(lw, lh, lw / W);
  out.forEach(([q, f], i) => { const [r, g] = out[(i + 1) % out.length]; if (q !== r) lo.tri(q, r, g); lo.tri(q, g, f); });
  const hi = raster(W, H, 1), tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
  for (let b = 0; b < NV; b++) for (let a = 0; a < NU; a++) { const q = G[b * (NU + 1) + a], r = G[b * (NU + 1) + a + 1], s = G[(b + 1) * (NU + 1) + a], t = G[(b + 1) * (NU + 1) + a + 1]; hi.tri(q, r, t); hi.tri(q, t, s); lo.tri(q, r, t); lo.tri(q, t, s); } // le filet aussi en basse résolution : pas de trou transparent qui pâlirait le bord une fois lissé
  const lc = document.createElement('canvas'); lc.width = lw; lc.height = lh; lc.getContext('2d').putImageData(lo.img, 0, 0); ctx.imageSmoothingQuality = 'high'; ctx.filter = `blur(${Math.max(1, W / lw * 1.5)}px)`; ctx.drawImage(lc, 0, 0, W, H); ctx.filter = 'none'; // flou : pas de marches sur la bordure, le filet net la recouvre ensuite
  tmp.getContext('2d').putImageData(hi.img, 0, 0); ctx.drawImage(tmp, 0, 0);
  // Léger adoucissement final (proportionnel à la taille) : efface les plis et les arêtes de triangles.
  // L'image nette reste dessous, pour que le bord du canevas ne pâlisse pas.
  const soft = Math.max(W, H) * .007; if (soft >= .6) { tmp.getContext('2d').drawImage(cv, 0, 0); ctx.filter = `blur(${soft}px)`; ctx.drawImage(tmp, 0, 0); ctx.filter = 'none'; } meshCache.set(key, cv); if (meshCache.size > 40) meshCache.delete(meshCache.keys().next().value); return cv;
}
// Taille du rendu : la résolution à l'écran (ou à l'export), par paliers pour profiter du cache
function meshPaint(ctx, p, n, back = ID) {
  const { box, M } = gradPts(p, n), T = ctx.getTransform(), F = mul(back, M), s = Math.sqrt(Math.abs((T.a * T.d - T.b * T.c) * (F[0] * F[3] - F[1] * F[2])));
  const q = v => clamp(2 ** Math.ceil(Math.log2(Math.max(8, v))), 8, 1024), W = q(box.w * s), H = q(box.h * s), cv = meshCanvas(p, W, H);
  const pat = ctx.createPattern(cv, 'no-repeat'); pat.setTransform(new DOMMatrix(mul(F, mul(mTrans(box.x, box.y), mScale(box.w / W, box.h / H))))); return pat;
}
const meshThumb = p => meshCanvas(p, 48, 32).toDataURL();

// Couleur d'une peinture en un point du document (pour remplir un nouveau filet)
function paintColorAt(f, n, w) {
  if (!f) return '#FFFFFF'; if (f.type === 'solid') return col(f.color); if (f.type === 'mesh') return '#FFFFFF';
  if (!isGrad(f)) return col(f.color || '#FFFFFF');
  const { a, b } = gradPts(f, n), d = { x: b.x - a.x, y: b.y - a.y }, L2 = d.x * d.x + d.y * d.y || 1;
  const t = f.type === 'linear' ? ((w.x - a.x) * d.x + (w.y - a.y) * d.y) / L2 : f.type === 'radial' ? dist(w, a) / Math.sqrt(L2) : (((Math.atan2(w.y - a.y, w.x - a.x) - Math.atan2(d.y, d.x)) / (2 * Math.PI)) % 1 + 1) % 1;
  return stopsColor(f.stops, clamp(t, 0, 1));
}
function stopsColor(stops, t) {
  const st = [...stops].sort((a, b) => a.o - b.o); if (t <= st[0].o) return col(st[0].c); if (t >= st.at(-1).o) return col(st.at(-1).c);
  const i = st.findIndex(s => s.o >= t), a = st[i - 1], b = st[i], k = (t - a.o) / ((b.o - a.o) || 1), A = toOk(col(a.c)), B = toOk(col(b.c));
  return fromOk(A.map((v, j) => lerp(v, B[j], k)));
}
const stopsAlpha = (stops, t) => { const st = [...stops].sort((a, b) => a.o - b.o); if (t <= st[0].o) return st[0].a ?? 1; if (t >= st.at(-1).o) return st.at(-1).a ?? 1; const i = st.findIndex(s => s.o >= t), a = st[i - 1], b = st[i]; return lerp(a.a ?? 1, b.a ?? 1, (t - a.o) / ((b.o - a.o) || 1)); };

function newMesh(n, rows, cols) {
  const src = n.fills.filter(isOn).at(-1), m = { type: 'mesh', rows, cols, pts: [], opacity: 1, on: true }, { box, M } = gradPts(m, n);
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const x = i / cols, y = j / rows; m.pts.push({ x, y, c: paintColorAt(src, n, app(M, { x: box.x + x * box.w, y: box.y + y * box.h })) }); }
  return m;
}
// Filet auto : le bord du filet épouse le contour de la forme. Le contour (le plus grand sous-tracé fermé) est coupé en
// quatre côtés aux points les plus proches des coins de la boîte, chaque côté est réparti à longueur égale, puis l'intérieur
// est rempli par un carreau de Coons (mélange des quatre côtés) : les nœuds suivent la forme, rangée après rangée.
function outlineLoop(n) {
  let best = null;
  for (const s of geom(n)) {
    if (!s.closed || s.pts.length < 2) continue; const poly = [];
    for (let i = 0; i < segCount(s); i++) { const c = seg(s, i); if (isLine(c)) poly.push(c[0]); else for (let k = 0; k < 16; k++) poly.push(bezAt(c, k / 16)); }
    const a = Math.abs(poly.reduce((t, p, i) => { const q = poly[(i + 1) % poly.length]; return t + p.x * q.y - q.x * p.y; }, 0));
    if (!best || a > best.a) best = { a, poly };
  }
  return best?.poly;
}
function fitMesh(n, m) {
  const poly = outlineLoop(n); if (!poly || poly.length < 4) return false;
  const { box, M } = gradPts(m, n), Mi = inv(M); let L = poly.map(p => { const q = app(Mi, p); return { x: (q.x - box.x) / box.w, y: (q.y - box.y) / box.h }; });
  if (L.reduce((t, p, i) => { const q = L[(i + 1) % L.length]; return t + p.x * q.y - q.x * p.y; }, 0) < 0) L.reverse(); // sens horaire à l'écran
  const near = (x, y) => L.reduce((b, p, i) => (p.x - x) ** 2 + (p.y - y) ** 2 < (L[b].x - x) ** 2 + (L[b].y - y) ** 2 ? i : b, 0);
  const t0 = near(0, 0); L = [...L.slice(t0), ...L.slice(0, t0)]; L.push(L[0]);
  const cum = [0]; for (let i = 1; i < L.length; i++) cum.push(cum[i - 1] + dist(L[i - 1], L[i])); const tot = cum.at(-1); if (tot <= 0) return false;
  let c = [near(1, 0), near(1, 1), near(0, 1)].map(i => cum[i]); if (!(c[0] > 0 && c[0] < c[1] && c[1] < c[2] && c[2] < tot)) c = [tot / 4, tot / 2, tot * 3 / 4]; // coins hors d'ordre : quarts du contour
  const at = d => { let i = cum.findIndex(v => v >= d); if (i <= 0) return { ...L[0] }; const k = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return mid(L[i - 1], L[i], k); };
  const side = (a, b, k) => Array.from({ length: k + 1 }, (_, j) => at(a + (b - a) * j / k));
  const { rows, cols } = m, top = side(0, c[0], cols), right = side(c[0], c[1], rows), bottom = side(c[1], c[2], cols).reverse(), left = side(c[2], tot, rows).reverse();
  const TL = top[0], TR = top[cols], BR = bottom[cols], BL = bottom[0], pts = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const u = i / cols, v = j / rows, f = k => (1 - v) * top[i][k] + v * bottom[i][k] + (1 - u) * left[j][k] + u * right[j][k] - ((1 - u) * (1 - v) * TL[k] + u * (1 - v) * TR[k] + (1 - u) * v * BL[k] + u * v * BR[k]);
    pts.push({ x: f('x'), y: f('y'), c: m.pts[j * (cols + 1) + i]?.c || '#FFFFFF' });
  }
  m.pts = pts; return true;
}
// Changer le nombre de rangées ou de colonnes : les nouveaux nœuds sont pris sur la surface actuelle, l'aspect ne bouge pas
function remesh(p, rows, cols) {
  const get = meshVals(p), pts = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const e = meshEval(p, i / cols * p.cols, j / rows * p.rows, get); pts.push({ x: e[0], y: e[1], c: fromOk([e[2], e[3], e[4]]) }); }
  Object.assign(p, { rows, cols, pts });
}

S.mesh = { rows: 3, cols: 3 };
tools.mesh = {
  name: 'Filet de dégradé', key: 'shift+g', cursor: 'crosshair', help: 'Clique un objet pour y poser un filet. Glisse un nœud pour le déplacer ; Maj+clic ou un cadre en prend plusieurs. Le filet reste en édition jusqu’à Valider.',
  // L'objet en cours d'édition reste le même jusqu'à Valider, quoi qu'on clique à côté
  target() { const k = S.meshObj && nodeOf(S.meshObj); return k && this.meshOf(k) ? k : selected().find(n => VEC(n) && n.fills); },
  enter() { S.meshObj = null; S.meshSel = new Set(); },
  leave() { S.meshObj = null; S.meshSel = new Set(); meshResume.k = [...S.sel].join(); },
  meshOf(n) { return n?.fills?.find(f => f.type === 'mesh' && isOn(f)); },
  world(n, p, q) { const { box, M } = gradPts(p, n); return app(M, { x: box.x + q.x * box.w, y: box.y + q.y * box.h }); },
  hitPt(n, s) { const m = this.meshOf(n); if (!m) return -1; let b = -1, bd = matchMedia('(pointer: coarse)').matches ? 16 : 9; m.pts.forEach((q, i) => { const d = dist(toScr(this.world(n, m, q)), s); if (d < bd) { bd = d; b = i; } }); return b; },
  hover(p, s) { return this.hitPt(this.target(), s) >= 0 ? 'move' : 'crosshair'; },
  down(e, p, s) {
    S.meshSel ||= new Set(); let n = this.target(), i = this.hitPt(n, s);
    // Nœud : Maj ajoute ou retire, sinon on le prend (et on garde les autres s'il en faisait partie) ; on glisse tous les nœuds pris
    if (i >= 0) {
      S.meshObj = n.id; this.meshOf(n).edit = true;
      if (e.shiftKey) { if (S.meshSel.has(i)) S.meshSel.delete(i); else S.meshSel.add(i); D = { n, pick: true }; renderUI(); refresh({ ui: false }); return; }
      if (!S.meshSel.has(i)) S.meshSel = new Set([i]);
      const m = this.meshOf(n); D = { n, p0: p, orig: [...S.meshSel].map(k => [k, m.pts[k].x, m.pts[k].y]) }; renderUI(); refresh({ ui: false }); return;
    }
    // Filet en cours d'édition : à côté d'un nœud, on trace un cadre pour prendre plusieurs nœuds (un simple clic les lâche)
    if (n && this.meshOf(n)) { S.meshObj = n.id; this.meshOf(n).edit = true; D = { n, marquee: true, p0: p, p, keep: e.shiftKey ? new Set(S.meshSel) : new Set() }; if (!e.shiftKey) S.meshSel = new Set(); renderUI(); refresh({ ui: false }); return; }
    const h = hitAt(p, { deep: true, list: doc.nodes });
    if (!h || !VEC(h) || !h.fills) { if (!h) { setSel([]); S.meshSel = new Set(); } else toast('Le filet se pose sur une forme ou un tracé'); return; }
    if (h !== n) { setSel([h.id]); n = h; S.meshSel = new Set(); }
    S.meshObj = n.id;
    if (!this.meshOf(n)) { n.fills = n.fills.filter(f => f.type !== 'mesh'); n.fills.push({ ...newMesh(n, S.mesh.rows, S.mesh.cols), edit: true }); S.meshSel = new Set(); commit('Filet de dégradé'); }
  },
  move(e, p) {
    if (!D || D.pick) return; const m = this.meshOf(D.n); if (!m) return;
    if (D.marquee) {
      D.p = p; const r = { x: Math.min(D.p0.x, p.x), y: Math.min(D.p0.y, p.y), w: Math.abs(p.x - D.p0.x), h: Math.abs(p.y - D.p0.y) };
      S.meshSel = new Set(D.keep); m.pts.forEach((q, k) => { const w = this.world(D.n, m, q); if (w.x >= r.x && w.x <= r.x + r.w && w.y >= r.y && w.y <= r.y + r.h) S.meshSel.add(k); });
      D.did = true; refresh({ ui: false }); return;
    }
    const { box, M } = gradPts(m, D.n), I = inv(M), a = app(I, D.p0), b = app(I, p), dx = (b.x - a.x) / box.w, dy = (b.y - a.y) / box.h;
    D.orig.forEach(([k, x, y]) => { const q = m.pts[k]; if (q) { q.x = x + dx; q.y = y + dy; } }); D.did = true; refresh({ ui: false });
  },
  up() { const d = D; D = null; if (d?.marquee) { renderUI(); refresh({ ui: false }); } else if (d?.did) commit(d.orig.length > 1 ? 'Déplacer des nœuds du filet' : 'Déplacer un nœud du filet'); },
  overlay(ctx) { const n = this.target(); if (n) this.draw(ctx, n, true); eachNode(k => { if (k !== n && !k.hidden && meshPending(k)) this.draw(ctx, k, false); }); },
  // Grille du filet ; live : l'objet édité (nœuds pris en bleu, cadre de sélection)
  draw(ctx, n, live) {
    const m = this.meshOf(n); if (!m) return; const get = meshVals(m), W = (u, v) => { const e = meshEval(m, u, v, get); return toScr(this.world(n, m, { x: e[0], y: e[1] })); };
    const curve = pts => { ctx.beginPath(); pts.forEach((q, k) => k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.stroke(); }, N = 16;
    for (const [w, c] of [[3, 'rgba(255,255,255,.8)'], [1, BLEU]]) {
      ctx.lineWidth = w; ctx.strokeStyle = c;
      for (let j = 0; j <= m.rows; j++) curve(Array.from({ length: m.cols * N + 1 }, (_, k) => W(k / N, j)));
      for (let i = 0; i <= m.cols; i++) curve(Array.from({ length: m.rows * N + 1 }, (_, k) => W(i, k / N)));
    }
    if (live && D?.marquee) { const a = toScr(D.p0), b = toScr(D.p); ctx.save(); ctx.setLineDash([4, 3]); ctx.lineWidth = 1; ctx.strokeStyle = BLEU; ctx.fillStyle = 'rgba(40,110,240,.08)'; ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); ctx.restore(); }
    m.pts.forEach((q, i) => { const s = toScr(this.world(n, m, q)), on = live && S.meshSel?.has(i); dot(ctx, s, on ? 8 : 6, '#fff', BLEU); dot(ctx, s, on ? 6 : 4, col(q.c), on ? BLEU : 'rgba(0,0,0,.25)'); });
  },
  // Filet auto : pose un filet s'il n'y en a pas, puis fait épouser le contour à ses nœuds
  autoBtn(main = true) {
    return el('button', { class: main ? 'btn plein' : 'btn', type: 'button', title: 'Le bord du filet suit le contour de la forme', onclick: () => {
      const t = this.target(); if (!t) return; let q = this.meshOf(t); const src = t.fills.filter(f => isOn(f) && f.type !== 'mesh').at(-1);
      const fresh = !q || q.pts.every((p, i) => Math.abs(p.x - (i % (q.cols + 1)) / q.cols) < 1e-9 && Math.abs(p.y - Math.floor(i / (q.cols + 1)) / q.rows) < 1e-9);
      if (!q) { q = { type: 'mesh', rows: S.mesh.rows, cols: S.mesh.cols, pts: [], opacity: 1, on: true }; }
      if (!fitMesh(t, q)) return toast('Il faut une forme fermée pour que le filet la suive');
      if (fresh) q.pts.forEach(p => { p.c = paintColorAt(src, t, this.world(t, q, p)); }); // filet vierge : les couleurs viennent du remplissage, aux nouveaux nœuds
      if (!this.meshOf(t)) { t.fills = t.fills.filter(f => f.type !== 'mesh'); t.fills.push(q); }
      q.edit = true; S.meshSel = new Set(); commit('Filet auto');
    } }, 'Filet auto');
  },
  // Valider : le filet est déjà enregistré dans le remplissage ; on quitte l'édition et on garde la forme sélectionnée
  validate() { closePops(); const t = this.target(); if (t && this.meshOf(t)) this.meshOf(t).edit = false; S.meshObj = null; S.meshSel = new Set(); if (t) setSel([t.id]); setTool('select'); toast('Filet validé. Pour le retoucher : outil Filet (O)'); },
  opts() {
    const n = this.target(), m = this.meshOf(n), re = () => renderUI(), o = [];
    const rc = (k, l) => num(l, m ? m[k] : S.mesh[k], v => { v = Math.round(v); S.mesh[k] = v; const t = this.target(), q = this.meshOf(t); if (q) { remesh(q, k === 'rows' ? v : q.rows, k === 'cols' ? v : q.cols); S.meshSel = new Set(); commit('Filet : ' + l.toLowerCase(), 'mesh' + k); } else re(); }, { min: 1, max: 12, key: 'mesh' + k });
    o.push(rc('rows', 'Rangées'), rc('cols', 'Colonnes'));
    if (!m) { o.push(n ? this.autoBtn() : null, el('span', { class: 'vide' }, n ? 'Clique l’objet pour poser un filet droit, ou Filet auto' : 'Clique l’objet à colorer')); return o.filter(Boolean); }
    const ks = [...(S.meshSel || [])].filter(k => m.pts[k]), q = m.pts[ks[0]];
    if (q) o.push(el('span', { class: 'vide' }, ks.length > 1 ? ks.length + ' nœuds' : 'Nœud'), chip({ type: 'solid', color: q.c, opacity: 1 }, ks.length > 1 ? 'Couleur des nœuds choisis' : 'Couleur du nœud', a => openPicker(a, { list: () => { const t = this.meshOf(this.target()); return t ? ks.map(k => t.pts[k]).filter(Boolean) : []; }, prop: 'c', done: l => commit(l, 'meshc' + ks.join('-')) })));
    else o.push(el('span', { class: 'vide' }, 'Clique un nœud pour sa couleur (Maj ou cadre : plusieurs)'));
    // Fond : les nœuds qui portent la couleur la plus répandue (ceux qu'on n'a pas retouchés) changent ensemble
    const cnt = {}; m.pts.forEach(p => { cnt[p.c] = (cnt[p.c] || 0) + 1; }); const base = Object.keys(cnt).reduce((a, b) => cnt[b] > cnt[a] ? b : a);
    o.push(el('span', { class: 'vide' }, 'Fond'), chip({ type: 'solid', color: base, opacity: 1 }, 'Couleur de fond du filet', a => {
      const ids = m.pts.map((p, i) => p.c === base ? i : -1).filter(i => i >= 0);
      openPicker(a, { list: () => { const t = this.meshOf(this.target()); return t ? ids.map(i => t.pts[i]).filter(Boolean) : []; }, prop: 'c', done: l => commit('Fond du filet', 'meshfond') });
    }));
    o.push(this.autoBtn(false));
    o.push(el('button', { class: 'btn plein', type: 'button', title: 'Garder le filet et revenir à la sélection (Entrée)', onclick: () => this.validate() }, 'Valider'));
    o.push(el('button', { class: 'btn', type: 'button', onclick: () => { const t = this.target(); t.fills = t.fills.filter(f => f.type !== 'mesh'); S.meshSel = new Set(); S.meshObj = null; commit('Retirer le filet'); } }, 'Retirer le filet'));
    return o;
  },
};

// ---------- Mélange de deux objets ----------
const subArea = s => s.pts.reduce((a, p, i) => { const q = s.pts[(i + 1) % s.pts.length]; return a + p.x * q.y - q.x * p.y; }, 0) / 2;
const subCenter = s => { const n = s.pts.length; return { x: s.pts.reduce((a, p) => a + p.x, 0) / n, y: s.pts.reduce((a, p) => a + p.y, 0) / n }; };
// Même nombre de points : on coupe en deux le plus long segment du tracé qui en a le moins (la forme ne change pas)
// Un tracé fermé reçoit au moins 8 points : un coin de rectangle peut alors trouver son vis-à-vis sur une ellipse.
function equalize(a, b) {
  const want = Math.max(a.pts.length, b.pts.length, a.closed ? 8 : 0);
  for (const x of [a, b]) while (x.pts.length < want) { let bi = 0, bl = -1; for (let i = 0; i < segCount(x); i++) { const l = bezLen(seg(x, i)); if (l > bl) { bl = l; bi = i; } } insertPoint(x, bi, .5); }
}
// Pour un tracé fermé, le point de départ et le sens de B qui collent le mieux à A (sinon la forme se tord pendant le mélange)
function alignSub(a, b) {
  if (!a.closed || !b.closed) return b;
  if (Math.sign(subArea(a)) !== Math.sign(subArea(b))) { b = clone(b); reverseSub(b); }
  // comparaison des formes ramenées à la même taille : seule la disposition des points compte
  const ca = subCenter(a), cb = subCenter(b), ba = subsBounds([a]), bb = subsBounds([b]), n = b.pts.length; let best = 0, bd = Infinity;
  const na = p => ({ x: (p.x - ca.x) / (ba.w || 1), y: (p.y - ca.y) / (ba.h || 1) }), nb = p => ({ x: (p.x - cb.x) / (bb.w || 1), y: (p.y - cb.y) / (bb.h || 1) });
  for (let r = 0; r < n; r++) { let d = 0; for (let i = 0; i < n; i++) { const p = na(a.pts[i]), q = nb(b.pts[(i + r) % n]); d += (p.x - q.x) ** 2 + (p.y - q.y) ** 2; } if (d < bd) { bd = d; best = r; } }
  return { closed: true, pts: b.pts.map((_, i) => b.pts[(i + best) % n]) };
}
const okMix = (c0, c1, t) => { const A = toOk(col(c0)), B = toOk(col(c1)); return fromOk(A.map((v, j) => lerp(v, B[j], t))); };
const asGrad = (p, like) => isGrad(p) ? p : { type: like.type, g: clone(like.g || { x0: 0, y0: .5, x1: 1, y1: .5 }), stops: [{ o: 0, c: col(p.color), a: 1 }, { o: 1, c: col(p.color), a: 1 }], opacity: p.opacity ?? 1, on: p.on };
// Peinture intermédiaire : couleurs en OKLab, arrêts appariés sur l'ensemble des positions des deux dégradés, axe interpolé
function mixPaint(a, b, t) {
  if (!b) return clone(a);
  if (a.type === 'solid' && b.type === 'solid') return { ...clone(a), color: okMix(a.color, b.color, t), opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, t) };
  if ((isGrad(a) || a.type === 'solid') && (isGrad(b) || b.type === 'solid')) {
    const A = asGrad(a, isGrad(b) ? b : a), B = asGrad(b, A), os = [...new Set([...A.stops, ...B.stops].map(s => round(s.o, 4)))].sort((x, y) => x - y);
    const ga = A.g || { x0: 0, y0: .5, x1: 1, y1: .5 }, gb = B.g || ga;
    return { ...clone(a), type: t < .5 ? A.type : B.type, g: Object.fromEntries(['x0', 'y0', 'x1', 'y1'].map(k => [k, lerp(ga[k], gb[k], t)])),
      stops: os.map(o => ({ o, c: okMix(stopsColor(A.stops, o), stopsColor(B.stops, o), t), a: lerp(stopsAlpha(A.stops, o), stopsAlpha(B.stops, o), t) })), opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, t) };
  }
  return clone(t < .5 ? a : b);
}
function blendObjects(steps) {
  const ns = sels().filter(VEC); if (ns.length !== 2) return toast('Sélectionne exactement deux formes ou tracés à mélanger');
  const [A, B] = ns, ga = geom(A).filter(s => s.pts.length > 1).map(clone), gb = geom(B).filter(s => s.pts.length > 1).map(clone), k = Math.min(ga.length, gb.length);
  if (!k) return toast('Ces objets n’ont pas de tracé à mélanger');
  const pairs = [];
  for (let i = 0; i < k; i++) { let a = ga[i], b = gb[i]; if (a.closed !== b.closed) { a = { ...a, closed: false }; b = { ...b, closed: false }; } equalize(a, b); pairs.push([a, alignSub(a, b)]); }
  const out = [];
  for (let s = 1; s <= steps; s++) {
    const t = s / (steps + 1), L = (x, y) => lerp(x, y, t);
    const subs = pairs.map(([a, b]) => ({ closed: a.closed, pts: a.pts.map((p, i) => { const q = b.pts[i]; return { ...P(L(p.x, q.x), L(p.y, q.y), p.k, L(p.ix, q.ix), L(p.iy, q.iy), L(p.ox, q.ox), L(p.oy, q.oy)) }; }) }));
    const n = mkPath(subs, A.fills.map((f, i) => mixPaint(f, B.fills[i], t)), A.strokes.map((f, i) => { const m = mixPaint(f, B.strokes[i], t); if (B.strokes[i]) m.width = L(f.width, B.strokes[i].width); return m; }), `Étape ${s}`);
    n.opacity = L(A.opacity ?? 1, B.opacity ?? 1); n.rule = A.rule || 'nonzero'; out.push(n);
  }
  const g = mkGroup([], 'Mélange'), at = lift(ns); g.children = [A, ...out, B]; at.insert(g); S.sel = new Set([g.id]); commit(`Mélange en ${steps} étapes`);
  if (ga.length !== gb.length) toast('Les deux objets n’ont pas le même nombre de sous-tracés : seuls les premiers sont mélangés');
}
let blendSteps = 6;
CMD.push(C('blend', 'Mélanger deux objets…', () => { if (sels().filter(VEC).length !== 2) return toast('Sélectionne exactement deux formes ou tracés à mélanger'); ask('Nombre d’étapes', blendSteps, v => { blendSteps = clamp(Math.round(v), 1, 200); blendObjects(blendSteps); }); }));
// Filet pas encore validé : re-sélectionner son objet (outil Sélection) ramène l'outil Filet dessus.
// On attend la fin du clic ou du glisser ; une sélection déjà vue ne relance rien (sinon on ne pourrait plus quitter l'outil).
function meshResume() {
  setTimeout(() => {
    if (D || S.tool !== 'select' || !doc) return; const k = [...S.sel].join(); if (k === meshResume.k) return; meshResume.k = k;
    const ns = selected(); if (ns.length !== 1 || ns[0].locked) return; let n = ns[0];
    // un groupe (ou une boîte) qui ne contient qu'un filet en attente : on va droit à cet objet
    if (!meshPending(n) && n.children) { const c = []; eachNode(k => { if (meshPending(k) && !k.locked && !k.hidden) c.push(k); }, n.children); if (c.length !== 1) return; n = c[0]; setSel([n.id]); meshResume.k = n.id; }
    if (meshPending(n)) { S.meshObj = null; setTool('mesh'); S.meshObj = n.id; toast('Filet pas encore validé : retouche-le, puis Valider'); }
  });
}
meshResume.k = '';
// Filet en attente : tant qu'il n'a pas été validé (les filets faits avant cette marque comptent comme en attente)
const meshPending = n => { const m = n && !n.hidden && tools.mesh.meshOf(n); return !!m && m.edit !== false; };
// Entrée valide le filet en cours d'édition
addEventListener('keydown', e => {
  if (S.tool !== 'mesh' || e.key !== 'Enter' || typing(e) || document.querySelector('dialog[open], .pop')) return;
  const n = tools.mesh.target(); if (n && tools.mesh.meshOf(n)) { e.preventDefault(); tools.mesh.validate(); }
});
