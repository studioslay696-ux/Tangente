// Outils de forme : pointes de flèche, déformation libre et perspective, poignées d'arrondi des coins.

// ---------- Pointes de flèche ----------
// Le contour porte head0 (début) et head1 (fin) et headSize (en % ; 100 = quatre fois l'épaisseur).
// Les pointes sont des formes pleines, de la couleur du contour, posées aux extrémités des sous-tracés ouverts.
const HEADS = [['none', 'Aucune'], ['arrow', 'Flèche'], ['dart', 'Flèche effilée'], ['open', 'Chevron'], ['circle', 'Rond'], ['square', 'Carré'], ['bar', 'Barre']];
const hasHeads = s => (s.head0 && s.head0 !== 'none') || (s.head1 && s.head1 !== 'none');
// Extrémité d'un sous-tracé : le point et la direction vers l'extérieur (tangente de la courbe)
function endOf(sub, last) {
  let c = seg(sub, last ? segCount(sub) - 1 : 0); if (last) c = [c[3], c[2], c[1], c[0]];
  const E = c[0], q = [c[1], c[2], c[3]].find(p => dist(p, E) > 1e-6); if (!q) return null;
  const l = dist(E, q); return { E, d: { x: (E.x - q.x) / l, y: (E.y - q.y) / l } };
}
function headPoly(kind, E, d, L, w) {
  const n = { x: -d.y, y: d.x }, at = (a, b) => ({ x: E.x + d.x * a + n.x * b, y: E.y + d.y * a + n.y * b });
  switch (kind) {
    case 'arrow': return [at(.6 * L, 0), at(-.4 * L, .45 * L), at(-.4 * L, -.45 * L)];
    case 'dart': return [at(.6 * L, 0), at(-.5 * L, .42 * L), at(-.18 * L, 0), at(-.5 * L, -.42 * L)];
    case 'open': { const t = Math.max(w, L * .12) * 1.3; return [at(.45 * L, 0), at(-.45 * L, .5 * L), at(-.45 * L - t * .6, .5 * L - t * .8), at(.45 * L - t * 1.6, 0), at(-.45 * L - t * .6, -.5 * L + t * .8), at(-.45 * L, -.5 * L)]; }
    case 'circle': { const r = .36 * L; return Array.from({ length: 28 }, (_, i) => ({ x: E.x + r * Math.cos(i / 28 * 2 * Math.PI), y: E.y + r * Math.sin(i / 28 * 2 * Math.PI) })); }
    case 'square': { const h = .3 * L; return [at(h, h), at(-h, h), at(-h, -h), at(h, -h)]; }
    case 'bar': { const h = Math.max(w, L * .1) / 2; return [at(h, .5 * L), at(-h, .5 * L), at(-h, -.5 * L), at(h, -.5 * L)]; }
  }
  return null;
}
function arrowSubs(subs, s) {
  if (!hasHeads(s) || !(s.width > 0)) return [];
  const L = s.width * 4 * (s.headSize ?? 100) / 100, out = [];
  for (const sub of subs) {
    if (sub.closed || sub.pts.length < 2) continue;
    for (const [k, last] of [[s.head0, false], [s.head1, true]]) {
      if (!k || k === 'none') continue; const e = endOf(sub, last); if (!e) continue;
      const poly = headPoly(k, e.E, e.d, L, s.width); if (poly) out.push({ closed: true, pts: poly.map(p => P(p.x, p.y)) });
    }
  }
  return out;
}
function headsUI(p, ed, i, show) {
  if (!show) return [];
  return [pick('Début du trait', p.head0 || 'none', HEADS, v => ed(i, q => { q.head0 = v; }, 'Pointe de début')),
    pick('Fin du trait', p.head1 || 'none', HEADS, v => ed(i, q => { q.head1 = v; }, 'Pointe de fin')),
    hasHeads(p) ? num('Taille des pointes', p.headSize ?? 100, v => ed(i, q => { q.headSize = v; }, 'Taille des pointes'), { min: 10, max: 1000, unit: ' %', key: 'hs' + i }) : null].filter(Boolean);
}

// ---------- Déformation libre et perspective ----------
// Homographie qui envoie le carré unité sur le quadrilatère q (haut gauche, haut droite, bas droite, bas gauche)
function sqToQuad([a, b, c, d]) {
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dx3 = a.x - b.x + c.x - d.x, dy1 = b.y - c.y, dy2 = d.y - c.y, dy3 = a.y - b.y + c.y - d.y;
  const den = dx1 * dy2 - dx2 * dy1, g = Math.abs(den) < 1e-12 ? 0 : (dx3 * dy2 - dx2 * dy3) / den, h = Math.abs(den) < 1e-12 ? 0 : (dx1 * dy3 - dx3 * dy1) / den;
  return [b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y, g, h, 1];
}
function inv3(m) {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-14) return null; const k = 1 / det;
  return [A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k];
}
const mul3 = (m, n) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => m[r * 3] * n[c] + m[r * 3 + 1] * n[3 + c] + m[r * 3 + 2] * n[6 + c]));
const homog = (from, to) => { const s = inv3(sqToQuad(from)); return s && mul3(sqToQuad(to), s); };
const hApp = (H, p) => { const w = H[6] * p.x + H[7] * p.y + H[8]; return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w }; };
// Une homographie ne garde pas les courbes de Bézier : on recoupe les longs segments pour que l'image reste fidèle
function densify(sub, maxLen) {
  for (let i = 0, guard = 0; i < segCount(sub) && guard < 400; guard++) { if (bezLen(seg(sub, i)) > maxLen) sub.pts[insertPoint(sub, i, .5)].d = 1; else i++; } // d : point ajouté pour la déformation, retiré à la validation
}
function distortLeaf(n, H, maxLen, skipped) {
  if (n.type === 'group') { n.children.forEach(c => distortLeaf(c, H, maxLen, skipped)); return; }
  if (n.type === 'shape' || n.type === 'bool') toPathNode(n);
  if (n.type !== 'path') { skipped.add(n.type); return; }
  n.subs.forEach(s => {
    densify(s, maxLen);
    s.pts.forEach(p => {
      const a = hApp(H, p), i = hApp(H, { x: p.x + p.ix, y: p.y + p.iy }), o = hApp(H, { x: p.x + p.ox, y: p.y + p.oy });
      Object.assign(p, { x: a.x, y: a.y, ix: i.x - a.x, iy: i.y - a.y, ox: o.x - a.x, oy: o.y - a.y });
      if (p.k === 's' || p.k === 'u') p.k = 'a'; // la perspective casse la symétrie des poignées
    });
  });
}
// ---------- Grille de déformation ----------
// Une grille de nœuds (c colonnes × r lignes de cases). Chaque case est un quadrilatère ; un point y a des
// coordonnées (u, v) entre 0 et 1, et suit sa case quand on en tire les nœuds (interpolation bilinéaire).
const latAt = (L, i, j) => L.p[j * (L.c + 1) + i];
function latBox(b, c, r) { const p = []; for (let j = 0; j <= r; j++) for (let i = 0; i <= c; i++) p.push({ x: b.x + b.w * i / c, y: b.y + b.h * j / r }); return { c, r, p }; }
function latEval(L, { i, j, u, v }) {
  const a = latAt(L, i, j), b = latAt(L, i + 1, j), c = latAt(L, i + 1, j + 1), d = latAt(L, i, j + 1);
  return { x: (1 - u) * (1 - v) * a.x + u * (1 - v) * b.x + u * v * c.x + (1 - u) * v * d.x, y: (1 - u) * (1 - v) * a.y + u * (1 - v) * b.y + u * v * c.y + (1 - u) * v * d.y };
}
// Case et (u, v) d'un point : Newton dans chaque case, la plus proche gagne (un point hors grille est extrapolé)
function latInv(L, p) {
  let best = null, bd = Infinity;
  for (let j = 0; j < L.r; j++) for (let i = 0; i < L.c; i++) {
    const a = latAt(L, i, j), b = latAt(L, i + 1, j), c = latAt(L, i + 1, j + 1), d = latAt(L, i, j + 1); let u = .5, v = .5;
    for (let k = 0; k < 12; k++) {
      const q = latEval(L, { i, j, u, v }), fx = q.x - p.x, fy = q.y - p.y;
      const ux = (1 - v) * (b.x - a.x) + v * (c.x - d.x), uy = (1 - v) * (b.y - a.y) + v * (c.y - d.y), vx = (1 - u) * (d.x - a.x) + u * (c.x - b.x), vy = (1 - u) * (d.y - a.y) + u * (c.y - b.y);
      const det = ux * vy - uy * vx; if (Math.abs(det) < 1e-12) break;
      const du = (fx * vy - fy * vx) / det, dv = (ux * fy - uy * fx) / det; u -= du; v -= dv; if (Math.abs(du) + Math.abs(dv) < 1e-10) break;
    }
    const r = latEval(L, { i, j, u, v }); if (!(dist(r, p) < 1e-4 * (1 + Math.abs(p.x) + Math.abs(p.y)))) continue; // Newton n'a pas abouti dans cette case
    const out = Math.max(0, -u, u - 1) + Math.max(0, -v, v - 1);
    if (out < bd) { bd = out; best = { i, j, u, v }; } if (out === 0) return best;
  }
  return best;
}
// Nouvelle finesse : les nœuds sont pris sur la grille actuelle, la déformation déjà faite ne bouge pas
function latResample(L, c, r) {
  const p = []; for (let j = 0; j <= r; j++) for (let i = 0; i <= c; i++) {
    const U = i / c * L.c, V = j / r * L.r, ci = Math.min(L.c - 1, Math.floor(U)), cj = Math.min(L.r - 1, Math.floor(V)); p.push(latEval(L, { i: ci, j: cj, u: U - ci, v: V - cj }));
  }
  return { c, r, p };
}
// Ajouter une colonne et/ou une ligne qui passe par un point de la grille
function latInsert(L, q, col, row) {
  const N = { c: L.c + (col ? 1 : 0), r: L.r + (row ? 1 : 0), p: [] }, us = [], vs = [];
  for (let i = 0; i <= L.c; i++) { us.push([i, 0]); if (col && i === q.i) us.push([i, q.u]); }
  for (let j = 0; j <= L.r; j++) { vs.push([j, 0]); if (row && j === q.j) vs.push([j, q.v]); }
  for (const [j, v] of vs) for (const [i, u] of us) { const ci = Math.min(L.c - 1, i), cj = Math.min(L.r - 1, j); N.p.push(latEval(L, { i: ci, j: cj, u: i > ci ? 1 : u, v: j > cj ? 1 : v })); }
  return N;
}
const latCorners = L => [latAt(L, 0, 0), latAt(L, L.c, 0), latAt(L, L.c, L.r), latAt(L, 0, L.r)];
// Chaque segment est recalculé pour passer exactement par l'image de 4 de ses points (bouts, 1/3 et 2/3).
// Déformer les poignées comme des points les envoyait parfois dans une autre case de la grille : la courbe faisait
// alors une petite boucle, que les pinceaux calligraphiques remplissaient (bavure).
const distortMap = (n, F) => {
  n.subs.forEach(s => {
    const N = segCount(s), A = s.pts.map(p => F(p)), out = [];
    for (let i = 0; i < N; i++) {
      const c = seg(s, i), a = A[i], b = A[(i + 1) % s.pts.length], q1 = F(bezAt(c, 1 / 3)), q2 = F(bezAt(c, 2 / 3));
      const r1 = { x: 27 * q1.x - 8 * a.x - b.x, y: 27 * q1.y - 8 * a.y - b.y }, r2 = { x: 27 * q2.x - a.x - 8 * b.x, y: 27 * q2.y - a.y - 8 * b.y };
      out.push({ c1: { x: (2 * r1.x - r2.x) / 18, y: (2 * r1.y - r2.y) / 18 }, c2: { x: (2 * r2.x - r1.x) / 18, y: (2 * r2.y - r1.y) / 18 } });
    }
    s.pts.forEach((p, i) => {
      const a = A[i], o = out[i], ii = out[(i - 1 + s.pts.length) % s.pts.length], hasIn = s.closed || i > 0;
      Object.assign(p, { x: a.x, y: a.y, ox: o ? o.c1.x - a.x : 0, oy: o ? o.c1.y - a.y : 0, ix: hasIn && ii ? ii.c2.x - a.x : 0, iy: hasIn && ii ? ii.c2.y - a.y : 0 });
      if (p.k === 's' || p.k === 'u') p.k = 'a';
    });
  });
};
function distortAll(c, F) { if (c.type === 'group') c.children.forEach(k => distortAll(k, F)); else if (c.type === 'path') distortMap(c, F); }

// ---------- Mode Courbe : enveloppe à plat ----------
// Les formes d'origine restent en mémoire ; chaque réglage les redessine à travers une surface souple qui passe
// par les nœuds (Catmull-Rom dans les deux sens). Pas de perspective : on courbe dans le plan (arcs, arches, vagues).
// Les styles tout faits sont des formules exactes ; dès qu'on tire un nœud, la surface suit les nœuds.
const ENV_STYLES = [['arc', 'Arc'], ['arche', 'Arche'], ['renfle', 'Renflement'], ['gonfle', 'Gonflement'], ['drapeau', 'Drapeau'], ['vague', 'Vague'], ['poisson', 'Poisson'], ['montee', 'Montée']];
S.env = { style: 'arc', bend: 50, dir: 'h' };
function envPreset(style, bend, dir, box) {
  const vert = dir === 'v', W = vert ? box.h : box.w, H = vert ? box.w : box.h, b = clamp(bend, -100, 100) / 100;
  const f = (u, v) => { // coordonnées locales : x de 0 à W, y de 0 à H, courbure vers le haut quand b > 0
    const x = u * W, y = v * H, s = 2 * u - 1;
    switch (style) {
      case 'arc': { // la ligne du milieu devient un arc de même longueur, les verticales rayonnent du centre
        const th = Math.abs(b) * Math.PI; if (th < 1e-4) return { x, y };
        const R = W / th, up = b > 0, yy = up ? y : H - y, r = R + H / 2 - yy, a = (u - .5) * th, Y = H / 2 + R - r * Math.cos(a);
        return { x: W / 2 + r * Math.sin(a), y: up ? Y : H - Y };
      }
      case 'arche': return { x, y: y - b * H * .5 * (1 - s * s) };
      case 'renfle': return { x, y: H / 2 + (y - H / 2) * (1 + b * (1 - s * s)) };
      case 'gonfle': { const t = 2 * v - 1; return { x: W / 2 + (x - W / 2) * (1 + b * .5 * (1 - t * t)), y: H / 2 + (y - H / 2) * (1 + b * .5 * (1 - s * s)) }; }
      case 'drapeau': return { x, y: y - b * H * .5 * Math.sin(2 * Math.PI * u) };
      case 'vague': return { x, y: y - b * H * .35 * Math.sin(4 * Math.PI * u) };
      case 'poisson': return { x, y: H / 2 + (y - H / 2) * (1 + b * (.6 * Math.sin(Math.PI * u) - .4 * u)) };
      case 'montee': return { x, y: y - b * H * .5 * (u * u * (3 - 2 * u)) + b * H * .25 };
    }
    return { x, y };
  };
  return (u, v) => { const q = vert ? f(v, u) : f(u, v); return vert ? { x: box.x + q.y, y: box.y + q.x } : { x: box.x + q.x, y: box.y + q.y }; };
}
const envIdx = (us, u) => { const n = us.length - 1; let k = 0; while (k < n - 1 && u > us[k + 1]) k++; return k + (u - us[k]) / (us[k + 1] - us[k]); };
function envGet(L, i, j) {
  if (i < 0) { const a = envGet(L, 0, j), b = envGet(L, 1, j); return { x: 2 * a.x - b.x, y: 2 * a.y - b.y }; }
  if (i > L.c) { const a = envGet(L, L.c, j), b = envGet(L, L.c - 1, j); return { x: 2 * a.x - b.x, y: 2 * a.y - b.y }; }
  if (j < 0) { const a = envGet(L, i, 0), b = envGet(L, i, 1); return { x: 2 * a.x - b.x, y: 2 * a.y - b.y }; }
  if (j > L.r) { const a = envGet(L, i, L.r), b = envGet(L, i, L.r - 1); return { x: 2 * a.x - b.x, y: 2 * a.y - b.y }; }
  return latAt(L, i, j);
}
const crom = (a, b, c, d, t) => { const t2 = t * t, t3 = t2 * t; return { x: .5 * (2 * b.x + (c.x - a.x) * t + (2 * a.x - 5 * b.x + 4 * c.x - d.x) * t2 + (3 * b.x - a.x - 3 * c.x + d.x) * t3), y: .5 * (2 * b.y + (c.y - a.y) * t + (2 * a.y - 5 * b.y + 4 * c.y - d.y) * t2 + (3 * b.y - a.y - 3 * c.y + d.y) * t3) }; };
function envSurf(E, u, v) {
  if (E.fn) return E.fn(u, v);
  const L = E.L, m = E.mode || 'curve';
  if (m === 'persp' && L.c === 1 && L.r === 1) { const H = homog([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], latCorners(L)); if (H) return hApp(H, { x: u, y: v }); }
  const U = envIdx(L.us, u), V = envIdx(L.vs, v), ci = clamp(Math.floor(U), 0, L.c - 1), cj = clamp(Math.floor(V), 0, L.r - 1);
  if (m !== 'curve' && !E.smooth) return latEval(L, { i: ci, j: cj, u: U - ci, v: V - cj }); // Angles : chaque case suit ses quatre nœuds, pli net sur les lignes de la grille
  const row = j => crom(envGet(L, ci - 1, j), envGet(L, ci, j), envGet(L, ci + 1, j), envGet(L, ci + 2, j), U - ci);
  return crom(row(cj - 1), row(cj), row(cj + 1), row(cj + 2), V - cj);
}
// Nœuds placés sur la surface actuelle, aux positions us × vs
function envNodes(E, us, vs) { const p = []; for (const v of vs) for (const u of us) p.push(envSurf(E, u, v)); return { c: us.length - 1, r: vs.length - 1, p, us, vs }; }
const envSpan = n => Array.from({ length: n + 1 }, (_, i) => i / n);
function envStart() {
  const ns = selected(), box = unionBox(ns.map(bounds)); if (!box || box.w <= 0 || box.h <= 0) return null;
  const skipped = new Set(), max = Math.max(2, Math.hypot(box.w, box.h) / 60);
  const base = ns.map(n => { const c = clone(n); delete c.warp; distortLeaf(c, [1, 0, 0, 0, 1, 0, 0, 0, 1], max, skipped); return c; });
  if (skipped.size) toast('Le texte, les images et les symboles ne se déforment pas : convertis-les d’abord en tracés');
  const E = { box, base, mode: S.distort, smooth: S.distSmooth, fn: null, L: null }; E.L = envNodes({ fn: (u, v) => ({ x: box.x + u * box.w, y: box.y + v * box.h }) }, envSpan(S.distGrid.c), envSpan(S.distGrid.r)); return E;
}
function envApply(E) {
  const { box } = E, F = p => envSurf(E, (p.x - box.x) / box.w, (p.y - box.y) / box.h);
  E.base.forEach(b => { const n = nodeOf(b.id); if (!n) return; const c = clone(b); distortAll(c, F); Object.assign(n, c); });
}
const envCopy = E => ({ ...E, L: { ...E.L, p: E.L.p.map(q => ({ ...q })), us: [...E.L.us], vs: [...E.L.vs] } });
// Point (u, v) de la surface le plus proche d'un clic (recherche sur une grille fine)
function envFind(E, p) { let best = null, bd = Infinity; for (let j = 0; j <= 40; j++) for (let i = 0; i <= 40; i++) { const q = envSurf(E, i / 40, j / 40), d = dist(q, p); if (d < bd) { bd = d; best = { u: i / 40, v: j / 40, d }; } } return best; }

S.distort = 'free'; S.distGrid = { c: 1, r: 1 }; S.distSmooth = false; // Lisse : la grille Libre se courbe d'une case à l'autre au lieu de faire des angles
// Une seule grille par objet, quel que soit le mode : la forme d'origine est gardée, et le mode dit seulement
// comment la forme suit les nœuds (à plat, en courbe souple, en perspective). Changer de mode garde la grille.
const DIST_LABEL = { free: 'Déformation libre', curve: 'Enveloppe', persp: 'Perspective' };
tools.distort = {
  name: 'Déformation libre', key: 'shift+d', cursor: 'default',
  help: 'Glisse un nœud ; cadre ou Maj + clic pour en prendre plusieurs. Double-clic sur un bord : ajoute des nœuds. La grille reste sur l’objet jusqu’à Valider (Entrée).',
  stamp: () => [...S.sel].sort().join() + '@' + hist.cur,
  env() { // session liée à l'état courant ; l'annulation retrouve la session de l'état précédent
    this.envs ||= new Map(); const k = this.stamp();
    if (!this.envs.has(k)) {
      if (!S.sel.size) return null;
      const W = sharedWarp(); let E;
      if (W) { // grille restée sur l'objet : on la reprend telle quelle, avec son mode
        E = { box: { ...W.box }, base: selected().map(n => n.warp.base), mode: W.mode, smooth: !!W.smooth, preset: W.preset, fn: W.preset && W.mode === 'curve' ? envPreset(W.preset.style, W.preset.bend, W.preset.dir, W.box) : null, L: latCopy(W.L) };
        if (W.preset) S.env = { ...W.preset }; S.distort = W.mode; S.distGrid = { c: W.L.c, r: W.L.r };
      } else E = envStart();
      if (!E) return null; this.envs.set(k, E);
    }
    const E = this.envs.get(k); if (E.mode) S.distort = E.mode; S.distSmooth = !!E.smooth; // le bouton suit le mode de la grille (aussi après une annulation)
    return E;
  },
  lat() { return this.env()?.L || null; },
  quad() { const L = this.lat(); return L && latCorners(L); },
  node(s) { const L = this.lat(), tol = matchMedia('(pointer: coarse)').matches ? 16 : 9; if (!L) return -1; let bi = -1, bd = tol; L.p.forEach((c, i) => { const d = dist(toScr(c), s); if (d < bd) { bd = d; bi = i; } }); return bi; },
  hover(p, s) { return this.node(s) >= 0 ? 'move' : 'default'; },
  nodeSel() { // nœuds choisis, oubliés quand la sélection d'objets change
    const k = [...S.sel].sort().join(), n = this.envs?.get(this.stamp())?.L.p.length || 0;
    if (this.dselFor !== k || !this.dsel) { this.dsel = new Set(); this.dselFor = k; }
    for (const i of this.dsel) if (i >= n) this.dsel.delete(i); return this.dsel;
  },
  // Clic sur un nœud : Maj l'ajoute ou le retire ; sinon il devient le seul choisi s'il ne l'était pas déjà
  grab(i, e) { const ds = this.nodeSel(); if (e.shiftKey) { ds.has(i) ? ds.delete(i) : ds.add(i); refresh(); return null; } if (!ds.has(i)) { ds.clear(); ds.add(i); } return new Set(ds); },
  envSet(E, label, key) { envApply(E); warpSave(E); commit(label, key); this.envs.set(this.stamp(), E); renderUI(); },
  // Grille changée sans toucher à la forme (nœuds ajoutés) : gardée sur l'objet quand même
  gridSet(N, label, key) { warpSave(N); commit(label, key); this.envs.set(this.stamp(), N); renderUI(); },
  setMode(v) {
    const E = S.sel.size ? this.env() : null; S.distort = v;
    if (E && sharedWarp()) { const N = envCopy(E); N.mode = v; if (v !== 'curve') { N.fn = null; N.preset = null; } this.envSet(N, 'Mode ' + { free: 'libre', curve: 'courbe', persp: 'perspective' }[v]); }
    else if (E) E.mode = v;
    renderUI(); refresh();
  },
  setSmooth(v) {
    const E = S.sel.size ? this.env() : null; S.distSmooth = v;
    if (E && sharedWarp()) { const N = envCopy(E); N.smooth = v; this.envSet(N, v ? 'Grille lisse' : 'Grille en angles'); }
    else if (E) E.smooth = v;
    renderUI(); refresh();
  },
  down(e, p, s) {
    const E = S.sel.size ? this.env() : null, i = E ? this.node(s) : -1;
    if (i >= 0) { const sel = this.grab(i, e); if (sel) D = { mode: 'env', i, sel, E0: E, p0: p }; return; }
    if (e.dbl && E) { const q = envFind(E, p); if (q && q.d * S.view.z < 40) { // double-clic : colonne et/ou ligne qui passe par là
      const onH = q.v < .06 || q.v > .94, onV = q.u < .06 || q.u > .94, us = [...E.L.us], vs = [...E.L.vs];
      if (onH || !onV) { const u = clamp(q.u, .02, .98); if (!us.some(x => Math.abs(x - u) < .02)) { us.push(u); us.sort((a, b) => a - b); } }
      if (onV || !onH) { const v = clamp(q.v, .02, .98); if (!vs.some(x => Math.abs(x - v) < .02)) { vs.push(v); vs.sort((a, b) => a - b); } }
      const N = { ...E, L: envNodes(E, us, vs) }; S.distGrid = { c: N.L.c, r: N.L.r }; this.nodeSel().clear(); this.gridSet(N, 'Subdiviser la grille'); return;
    } }
    if (E) { D = { mode: 'nmarq', p0: p, p, keep: e.shiftKey ? new Set(this.nodeSel()) : new Set() }; return; } // glisser : cadre de sélection des nœuds
    this.clickPick(p);
  },
  clickPick(p) { const h = hitAt(p); if (h) { if (!S.sel.has(h.id) || S.sel.size > 1) setSel([h.id]); } else setSel([]); this.nodeSel().clear(); refresh(); },
  move(e, p) {
    if (!D) return; D.last = [e, p];
    if (D.mode === 'nmarq') {
      if (!D.did && dist(p, D.p0) * S.view.z < 3) return; D.did = true; D.p = p; const b = boxOf([D.p0, p]), ds = this.nodeSel();
      ds.clear(); D.keep.forEach(k => ds.add(k)); this.lat().p.forEach((q, k) => { if (inBox(b, q)) ds.add(k); }); refresh({ ui: false }); return;
    }
    if (D.mode !== 'env' || (!D.did && dist(p, D.p0) * S.view.z < 2)) return;
    const L0 = D.E0.L, E = envCopy(D.E0), t = snapPt(p, e), o = L0.p[D.i], dx = t.x - o.x, dy = t.y - o.y;
    E.mode = S.distort; E.fn = null; E.preset = null; // tirer un nœud : la surface suit les nœuds, plus la formule du style
    const ci = [0, L0.c, (L0.c + 1) * (L0.r + 1) - 1, L0.r * (L0.c + 1)].indexOf(D.i);
    if (S.distort === 'persp' && ci >= 0 && D.sel.size === 1) { // perspective : le voisin sur le même bord bouge en miroir, toute la grille suit
      const q0 = latCorners(L0), q = q0.map(c => ({ ...c })), horiz = Math.abs(dx) >= Math.abs(dy), j = horiz ? [1, 0, 3, 2][ci] : [3, 2, 1, 0][ci];
      q[ci] = horiz ? { x: q0[ci].x + dx, y: q0[ci].y } : { x: q0[ci].x, y: q0[ci].y + dy };
      q[j] = horiz ? { x: q0[j].x - dx, y: q0[j].y } : { x: q0[j].x, y: q0[j].y - dy };
      const H = homog(q0, q); if (!H) return; E.L.p = L0.p.map(c => hApp(H, c));
    } else nodesMove(L0.p, E.L.p, D.sel, dx, dy);
    envApply(E); D.E = E; D.did = true; refresh({ ui: false });
  },
  up() {
    const d = D; D = null; snapLines = [];
    if (d?.mode === 'nmarq') { if (!d.did) this.clickPick(d.p0); else refresh(); return; }
    if (!d?.did || !d.E) return;
    warpSave(d.E); commit(DIST_LABEL[d.E.mode] || 'Déformation libre'); this.envs.set(this.stamp(), d.E);
  },
  overlay(ctx) {
    const E = D?.E || (S.sel.size ? this.env() : null); if (!E) return; const L = E.L;
    const s = L.p.map(toScr), at = (i, j) => s[j * (L.c + 1) + i];
    ctx.save(); ctx.strokeStyle = BLEU;
    if (E.mode === 'curve' || E.fn || E.smooth) { // lignes de la grille, suivies sur la surface
      const curve = (fn, edge) => { ctx.lineWidth = edge ? 1.5 : 1; ctx.globalAlpha = edge ? 1 : .55; ctx.beginPath(); for (let k = 0; k <= 48; k++) { const q = toScr(fn(k / 48)); k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); } ctx.stroke(); };
      L.vs.forEach((v, j) => curve(u => envSurf(E, u, v), j === 0 || j === L.r)); L.us.forEach((u, i) => curve(v => envSurf(E, u, v), i === 0 || i === L.c));
    } else {
      if (L.c === 1 && L.r === 1 && E.mode === 'persp') { ctx.globalAlpha = .4; ctx.lineWidth = 1; for (const t of [1 / 3, 2 / 3]) { line(ctx, toScr(envSurf(E, t, 0)), toScr(envSurf(E, t, 1))); line(ctx, toScr(envSurf(E, 0, t)), toScr(envSurf(E, 1, t))); } ctx.globalAlpha = 1; }
      for (let j = 0; j <= L.r; j++) for (let i = 0; i <= L.c; i++) { // bords de cases : plus épais sur le pourtour
        const p = at(i, j); for (const [a, b] of [[i + 1, j], [i, j + 1]]) { if (a > L.c || b > L.r) continue; const edge = (j === b && (j === 0 || j === L.r)) || (i === a && (i === 0 || i === L.c)); ctx.lineWidth = edge ? 1.5 : 1; ctx.globalAlpha = edge ? 1 : .6; line(ctx, p, at(a, b)); }
      }
    }
    ctx.globalAlpha = 1; ctx.lineWidth = 1.5; const ds = this.nodeSel();
    for (let j = 0; j <= L.r; j++) for (let i = 0; i <= L.c; i++) { const p = at(i, j), corner = (i === 0 || i === L.c) && (j === 0 || j === L.r); ctx.fillStyle = ds.has(j * (L.c + 1) + i) ? BLEU : '#fff'; if (corner) { ctx.fillRect(p.x - 5, p.y - 5, 10, 10); ctx.strokeRect(p.x - 5, p.y - 5, 10, 10); } else { ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, 7); ctx.fill(); ctx.stroke(); } }
    if (D?.mode === 'nmarq' && D.did) { const r = boxOf([toScr(D.p0), toScr(D.p)]); ctx.setLineDash([4, 3]); ctx.lineWidth = 1; ctx.fillStyle = 'rgb(47 91 184 / .08)'; ctx.fillRect(r.x, r.y, r.w, r.h); ctx.strokeRect(r.x, r.y, r.w, r.h); }
    ctx.restore();
  },
  preset(key) { // style tout fait : formule exacte, nœuds posés dessus pour pouvoir retoucher ensuite
    const E0 = this.env(); if (!E0) return; const v = S.env.dir === 'v', fn = envPreset(S.env.style, S.env.bend, S.env.dir, E0.box);
    const c = Math.max(S.distGrid.c, v ? 3 : 6), r = Math.max(S.distGrid.r, v ? 6 : 3), E = { ...E0, mode: 'curve', fn, preset: { ...S.env }, L: null }; E.L = envNodes(E, envSpan(c), envSpan(r)); S.distGrid = { c, r };
    this.nodeSel().clear(); this.envSet(E, 'Enveloppe : ' + ENV_STYLES.find(s => s[0] === S.env.style)[1], key);
  },
  opts() {
    const L = S.sel.size ? this.lat() : null, cv = S.distort === 'curve';
    const fine = (k, l) => num(l, L ? L[k] : S.distGrid[k], v => {
      v = clamp(Math.round(v), 1, 12); S.distGrid[k] = v; const E = S.sel.size ? this.env() : null;
      if (E) { const N = { ...E, L: envNodes(E, k === 'c' ? envSpan(v) : E.L.us, k === 'r' ? envSpan(v) : E.L.vs) }; this.nodeSel().clear(); this.gridSet(N, 'Subdiviser la grille', 'dg'); }
      refresh();
    }, { min: 1, max: 12, key: 'dg' + k });
    const out = [el('div', { class: 'seg' }, [['free', 'Libre'], ['curve', 'Courbe'], ['persp', 'Perspective']].map(([v, l]) => el('button', { type: 'button', 'aria-pressed': String(S.distort === v), onclick: () => this.setMode(v) }, l)))];
    if (!cv) out.push(el('div', { class: 'seg', title: 'Angles : pli net sur les lignes de la grille. Lisse : la forme se courbe d’une case à l’autre' }, [[false, 'Angles'], [true, 'Lisse']].map(([v, l]) => el('button', { type: 'button', 'aria-pressed': String(S.distSmooth === v), onclick: () => this.setSmooth(v) }, l))));
    if (cv && S.sel.size) out.push(pick('Style', S.env.style, ENV_STYLES, v => { S.env.style = v; this.preset(); }),
      num('Courbure', S.env.bend, v => { S.env.bend = clamp(Math.round(v), -100, 100); this.preset('env-bend'); }, { min: -100, max: 100, unit: ' %', key: 'envb' }),
      el('div', { class: 'seg' }, [['h', 'Horizontal'], ['v', 'Vertical']].map(([v, l]) => el('button', { type: 'button', 'aria-pressed': String(S.env.dir === v), onclick: () => { S.env.dir = v; this.preset(); } }, l))));
    out.push(fine('c', 'Colonnes'), fine('r', 'Lignes'),
      S.sel.size ? el('button', { class: 'btn', type: 'button', title: 'Repartir d’une grille droite autour de la sélection', onclick: () => { const had = selected().some(n => n.warp); selected().forEach(n => delete n.warp); this.envs?.delete(this.stamp()); if (had) commit('Recadrer la grille'); refresh(); } }, 'Recadrer') : null,
      S.sel.size ? el('button', { class: 'btn plein', type: 'button', title: 'Fige la déformation et retire la grille (Entrée)', onclick: () => bakeWarp() }, 'Valider') : el('span', { class: 'vide' }, 'Clique l’objet à déformer'), ...propUI());
    return out.filter(Boolean);
  },
};
addEventListener('keydown', e => {
  if (S.tool !== 'distort' || e.key !== 'Enter' || typing(e) || document.querySelector('dialog[open], .pop')) return;
  e.preventDefault(); bakeWarp();
});

// ---------- Poignées d'arrondi des coins (Sélection directe) ----------
// Une pastille dans l'angle de chaque point d'angle sélectionné ; la glisser vers l'intérieur arrondit le coin.
function cornerWidgets() {
  const out = [], z = S.view.z, q = ptsSel(); if (q.length > 40) return out;
  for (const o of q) {
    const { sub, i, p } = o; if (p.k !== 'c' || o.node.type !== 'path') continue;
    const n = sub.pts.length, prev = sub.closed ? sub.pts[(i - 1 + n) % n] : sub.pts[i - 1], next = sub.closed ? sub.pts[(i + 1) % n] : sub.pts[i + 1];
    if (!prev || !next) continue;
    const back = [{ x: p.x + p.ix, y: p.y + p.iy }, { x: prev.x + prev.ox, y: prev.y + prev.oy }, prev].find(r => dist(r, p) > 1e-6);
    const fwd = [{ x: p.x + p.ox, y: p.y + p.oy }, { x: next.x + next.ix, y: next.y + next.iy }, next].find(r => dist(r, p) > 1e-6);
    if (!back || !fwd) continue;
    const u1 = { x: (back.x - p.x) / dist(back, p), y: (back.y - p.y) / dist(back, p) }, u2 = { x: (fwd.x - p.x) / dist(fwd, p), y: (fwd.y - p.y) / dist(fwd, p) };
    let bis = { x: u1.x + u2.x, y: u1.y + u2.y }; const bl = Math.hypot(bis.x, bis.y); if (bl < 1e-3) continue; bis = { x: bis.x / bl, y: bis.y / bl };
    const half = Math.acos(clamp(u1.x * u2.x + u1.y * u2.y, -1, 1)) / 2; if (half < .01 || half > Math.PI / 2 - .01) continue;
    const gap = 16 / z, at = { x: p.x + bis.x * (gap + (p.r || 0) / Math.sin(half)), y: p.y + bis.y * (gap + (p.r || 0) / Math.sin(half)) };
    out.push({ id: pid(o.node, o.si, i), p, bis, half, gap, at });
  }
  return out;
}
function cornerHit(s) { const tol = matchMedia('(pointer: coarse)').matches ? 13 : 7; return cornerWidgets().find(w => dist(toScr(w.at), s) < tol) || null; }
function cornerDrag(w, p) {
  const t = (p.x - w.p.x) * w.bis.x + (p.y - w.p.y) * w.bis.y, r = round(Math.max(0, (t - w.gap) * Math.sin(w.half)), 1);
  ptsSel().forEach(o => { if (o.p.k === 'c') o.p.r = r; }); hint(`Arrondi ${String(r).replace('.', ',')}`);
}
function drawCornerWidgets(ctx) {
  for (const w of cornerWidgets()) { const s = toScr(w.at), c = toScr(w.p); ctx.save(); ctx.strokeStyle = BLEU; ctx.globalAlpha = .5; line(ctx, c, s); ctx.globalAlpha = 1; dot(ctx, s, 4.5, '#fff', BLEU); ctx.beginPath(); ctx.arc(s.x, s.y, 2, 0, 7); ctx.fillStyle = BLEU; ctx.fill(); ctx.restore(); }
}

// ---------- Jonctions entre lignes ----------
// Deux bouts de tracés ouverts peuvent partager une jonction (p.j). Les lignes restent des objets séparés,
// mais quand l'une bouge, les bouts reliés des autres suivent. doc.joints garde la dernière position de chaque
// jonction : le bout qui s'en écarte est celui qu'on vient de bouger, les autres le rejoignent.
function jointEnds() {
  const m = new Map(), go = n => { if (n.children) n.children.forEach(go); if (n.type !== 'path') return;
    n.subs.forEach(s => { if (s.closed || s.pts.length < 2) return; for (const p of [s.pts[0], s.pts.at(-1)]) if (p.j) { if (!m.has(p.j)) m.set(p.j, []); m.get(p.j).push(p); } }); };
  doc.nodes.forEach(go); return m;
}
function solveJoints() {
  if (!doc?.joints || !Object.keys(doc.joints).length) return;
  const J = doc.joints, ends = jointEnds();
  for (const j of Object.keys(J)) if (!ends.has(j)) delete J[j];
  for (const [j, list] of ends) {
    const ref = J[j], moved = ref ? list.find(p => Math.abs(p.x - ref.x) > 1e-7 || Math.abs(p.y - ref.y) > 1e-7) : list[0];
    if (!moved) continue; list.forEach(p => { p.x = moved.x; p.y = moved.y; }); J[j] = { x: moved.x, y: moved.y };
  }
}
function linkPoints(a, b) {
  doc.joints ||= {}; const j = a.j || b.j || uid();
  for (const old of [a.j, b.j]) if (old && old !== j) { jointEnds().get(old)?.forEach(p => { p.j = j; }); delete doc.joints[old]; }
  a.j = b.j = j; b.x = a.x; b.y = a.y; doc.joints[j] = { x: a.x, y: a.y };
}
function unjoinSel() {
  let k = 0; const go = n => { if (n.children) n.children.forEach(go); n.subs?.forEach(s => s.pts.forEach(p => { if (p.j) { delete p.j; k++; } })); };
  sels().forEach(go); if (!k) return toast('Aucune ligne reliée dans la sélection');
  solveJoints(); commit('Détacher les lignes'); toast('Lignes détachées : elles bougent de nouveau seules');
}
function drawJoints(ctx) {
  if (!doc.joints || !Object.keys(doc.joints).length || !(S.tool === 'line' || S.sel.size)) return;
  const ids = new Set(selected().map(n => n.id)), show = new Set();
  const go = n => { if (n.children) n.children.forEach(go); if (n.type !== 'path' || (S.tool !== 'line' && !ids.has(n.id))) return; n.subs.forEach(s => { if (!s.closed) for (const p of [s.pts[0], s.pts.at(-1)]) if (p?.j) show.add(p.j); }); };
  doc.nodes.forEach(go);
  ctx.save(); ctx.lineWidth = 1.5; ctx.strokeStyle = BLEU; ctx.fillStyle = '#fff';
  for (const j of show) { const q = doc.joints[j]; if (!q) continue; const s = toScr(q); ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.restore();
}

// ---------- Grille gardée sur l'objet jusqu'à Valider ----------
// n.warp garde la grille (et, en mode Courbe, la forme d'origine) ; si l'objet a été modifié ailleurs depuis,
// la signature ne correspond plus et l'outil repart d'une grille droite.
function geoSig(n) { let a = 0, k = 0; const go = q => { q.children?.forEach(go); q.subs?.forEach(s => s.pts.forEach(p => { a += p.x * 1.37 + p.y * .73 + p.ox * .11 + p.iy * .07; k++; })); }; go(n); return k + ':' + a.toFixed(2); }
const latCopy = L => ({ ...L, p: L.p.map(q => ({ ...q })), ...(L.us ? { us: [...L.us], vs: [...L.vs] } : {}) });
function sharedWarp() {
  const ns = selected(), w = ns[0]?.warp; if (!w?.base) return null;
  return ns.every(n => n.warp?.wid === w.wid && n.warp.base && n.warp.sig === geoSig(n)) ? w : null;
}
function warpSave(E) {
  const wid = sharedWarp()?.wid || uid();
  selected().forEach(n => { const base = E.base.find(b => b.id === n.id); if (base) n.warp = { wid, mode: E.mode || S.distort, smooth: !!E.smooth, box: { ...E.box }, L: latCopy(E.L), preset: E.preset || null, base, sig: geoSig(n) }; });
}
// ---------- Valider : on retire les points ajoutés pour suivre la grille ----------
// Entre deux points d'origine, les morceaux sont remplacés par une seule courbe (moindres carrés, bouts et directions
// des poignées gardés). Si l'écart dépasse la tolérance, on garde le point ajouté du milieu et on recommence de chaque côté.
function fitCubic(cubs) {
  const P0 = cubs[0][0], P3 = cubs.at(-1)[3], S = [];
  cubs.forEach((c, k) => { for (let j = k ? 1 : 0; j <= 8; j++) S.push(bezAt(c, j / 8)); });
  const L = [0]; for (let i = 1; i < S.length; i++) L.push(L[i - 1] + dist(S[i - 1], S[i])); const tot = L.at(-1) || 1, U = L.map(l => l / tot);
  const dir = (a, b, c) => { let d = { x: b.x - a.x, y: b.y - a.y }; if (Math.hypot(d.x, d.y) < 1e-9) d = { x: c.x - a.x, y: c.y - a.y }; const l = Math.hypot(d.x, d.y) || 1; return { x: d.x / l, y: d.y / l }; };
  const t1 = dir(P0, cubs[0][1], cubs[0][2]), t2 = dir(P3, cubs.at(-1)[2], cubs.at(-1)[1]);
  let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  S.forEach((p, i) => {
    const u = U[i], b0 = (1 - u) ** 3, b1 = 3 * u * (1 - u) ** 2, b2 = 3 * u * u * (1 - u), b3 = u ** 3, A1 = { x: t1.x * b1, y: t1.y * b1 }, A2 = { x: t2.x * b2, y: t2.y * b2 };
    const r = { x: p.x - (b0 + b1) * P0.x - (b2 + b3) * P3.x, y: p.y - (b0 + b1) * P0.y - (b2 + b3) * P3.y };
    c00 += A1.x * A1.x + A1.y * A1.y; c01 += A1.x * A2.x + A1.y * A2.y; c11 += A2.x * A2.x + A2.y * A2.y; x0 += A1.x * r.x + A1.y * r.y; x1 += A2.x * r.x + A2.y * r.y;
  });
  const det = c00 * c11 - c01 * c01, ch = dist(P0, P3); let a1 = det ? (x0 * c11 - x1 * c01) / det : 0, a2 = det ? (c00 * x1 - c01 * x0) / det : 0;
  if (!(a1 > ch * 1e-3) || !(a2 > ch * 1e-3) || a1 > 3 * tot || a2 > 3 * tot) a1 = a2 = tot / 3;
  const c = [P0, { x: P0.x + t1.x * a1, y: P0.y + t1.y * a1 }, { x: P3.x + t2.x * a2, y: P3.y + t2.y * a2 }, P3];
  const F = Array.from({ length: 81 }, (_, k) => bezAt(c, k / 80)), err = S.reduce((m, p) => { let d = Infinity; for (let k = 0; k < 80; k++) { const a = F[k], b = F[k + 1], vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1, t = clamp(((p.x - a.x) * vx + (p.y - a.y) * vy) / l2, 0, 1); d = Math.min(d, Math.hypot(a.x + vx * t - p.x, a.y + vy * t - p.y)); } return Math.max(m, d); }, 0);
  return { c, err };
}
function refitRun(cubs, tol) {
  if (cubs.length === 1) return [{ c: cubs[0] }];
  const f = fitCubic(cubs); if (f.err <= tol) return [{ c: f.c }];
  const h = cubs.length >> 1; return [...refitRun(cubs.slice(0, h), tol), ...refitRun(cubs.slice(h), tol)];
}
function unwarpSub(s, tol) {
  const n = s.pts.length, real = s.pts.map((p, i) => p.d ? -1 : i).filter(i => i >= 0);
  if (real.length === n || !real.length) { s.pts.forEach(p => delete p.d); return; }
  const runs = [];
  for (let k = 0; k < real.length; k++) { const a = real[k], b = k + 1 < real.length ? real[k + 1] : (s.closed ? real[0] + n : null); if (b === null) break; runs.push([a, b]); }
  if (!s.closed && real.at(-1) !== n - 1) { s.pts.forEach(p => delete p.d); return; } // ouvert finissant sur un point ajouté : on garde tout
  const pt = i => s.pts[i % n];
  // Reconstruction : on parcourt les courbes ajustées, en posant un point à chaque jonction
  const pts = []; const first = { ...pt(real[0]) }; delete first.d; pts.push(first);
  for (const [a, b] of runs) {
    const cubs = []; for (let i = a; i < b; i++) cubs.push(seg(s, i % n));
    const fits = refitRun(cubs, tol);
    fits.forEach((f, k) => {
      const prev = pts.at(-1), c = f.c; prev.ox = c[1].x - prev.x; prev.oy = c[1].y - prev.y;
      const last = k === fits.length - 1, src = last ? pt(b) : null;
      const q = last ? { ...src } : { x: c[3].x, y: c[3].y, k: 'a', ix: 0, iy: 0, ox: 0, oy: 0 }; delete q.d;
      q.ix = c[2].x - q.x; q.iy = c[2].y - q.y; if (!last) { q.ox = 0; q.oy = 0; }
      if (last && s.closed && b % n === real[0]) { pts[0].ix = q.ix; pts[0].iy = q.iy; } else pts.push(q);
    });
  }
  s.pts = pts;
}
function unwarpNode(n, tol) { if (n.children) n.children.forEach(c => unwarpNode(c, tol)); else if (n.type === 'path') n.subs.forEach(s => unwarpSub(s, tol)); }
function bakeWarp() {
  const ns = selected().filter(n => n.warp); ns.forEach(n => { delete n.warp; const b = bounds(n); unwarpNode(n, Math.max(.08, Math.max(b.w, b.h) / 2500)); });
  if (ns.length) commit('Valider la déformation'); setTool('select');
}

// ---------- Édition proportionnelle (comme Blender) ----------
// Les points voisins suivent le point tiré, de moins en moins avec la distance, jusqu'au rayon.
S.prop = { on: false, r: 80, fall: 'douce' };
const PROP_FALLS = [['douce', 'Douce'], ['lineaire', 'Linéaire'], ['pointue', 'Pointue'], ['racine', 'Racine'], ['sphere', 'Sphère'], ['constante', 'Constante']];
function propW(d) {
  const x = d / S.prop.r; if (x >= 1) return 0; const t = 1 - x;
  switch (S.prop.fall) { case 'lineaire': return t; case 'pointue': return t * t; case 'racine': return Math.sqrt(t); case 'sphere': return Math.sqrt(1 - x * x); case 'constante': return 1; default: return t * t * (3 - 2 * t); }
}
// Sélection directe : les points non sélectionnés des tracés édités, avec leur distance au plus proche point tiré
function propStart(D) {
  if (!S.prop.on) return; const sel = [...S.pts].map(ptOf).filter(Boolean).map(r => ({ x: r.p.x, y: r.p.y })); D.prop = [];
  editable().forEach(n => n.subs.forEach((s, a) => s.pts.forEach((p, b) => { if (S.pts.has(pid(n, a, b))) return; let d = Infinity; for (const q of sel) d = Math.min(d, dist(p, q)); D.prop.push({ p, x: p.x, y: p.y, d }); })));
}
function propMove(D, dx, dy) { if (!D.prop) return; for (const o of D.prop) { const w = propW(o.d); o.p.x = o.x + w * dx; o.p.y = o.y + w * dy; } }
// Grille de déformation : les nœuds voisins suivent le nœud tiré
function nodesMove(p0, p, sel, dx, dy) {
  sel.forEach(i => { p[i] = { x: p0[i].x + dx, y: p0[i].y + dy }; }); if (!S.prop.on) return;
  p0.forEach((q, j) => { if (sel.has(j)) return; let d = Infinity; sel.forEach(i => { d = Math.min(d, dist(q, p0[i])); }); const w = propW(d); p[j] = { x: q.x + w * dx, y: q.y + w * dy }; });
}
function propWheel(e) {
  if (!S.prop.on || !D?.last || !['pts', 'node', 'env'].includes(D.mode)) return false;
  S.prop.r = clamp(S.prop.r * (e.deltaY < 0 ? 1.12 : 1 / 1.12), 1, 1e5); tools[S.tool].move(...D.last); hint(`Rayon d’influence : ${Math.round(S.prop.r)}`); renderUI(); return true;
}
function drawProp(ctx) {
  if (!S.prop.on || !D?.last || !['pts', 'node', 'env'].includes(D.mode)) return; const c = toScr(D.last[1]);
  ctx.save(); ctx.strokeStyle = BLEU; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.arc(c.x, c.y, S.prop.r * S.view.z, 0, 7); ctx.stroke(); ctx.restore();
}
const toggleProp = () => { S.prop.on = !S.prop.on; toast(S.prop.on ? 'Édition proportionnelle activée : la molette règle le rayon pendant le glisser' : 'Édition proportionnelle désactivée'); renderUI(); refresh(); };
function propUI() {
  return [el('label', { class: 'case', title: 'Les points voisins suivent, de moins en moins avec la distance (Alt+O). Pendant le glisser, la molette change le rayon.' },
    el('input', { type: 'checkbox', checked: S.prop.on, onchange: q => { S.prop.on = q.target.checked; renderUI(); refresh(); } }), 'Proportionnel'),
    S.prop.on && num('Rayon', S.prop.r, v => { S.prop.r = clamp(v, 1, 1e5); refresh(); }, { min: 1, max: 100000, key: 'propr' }),
    S.prop.on && pick('Atténuation', S.prop.fall, PROP_FALLS, v => { S.prop.fall = v; refresh(); })].filter(Boolean);
}
CMD.push(C('propedit', 'Édition proportionnelle', toggleProp, 'alt+o'));

// ---------- Sélection de points et de nœuds, à la Blender ----------
// Agit sur les points (Sélection directe) ou sur les nœuds de la grille (Déformation libre).
function pointCtx() {
  if (S.tool === 'distort' && tools.distort.lat()) return 'grid';
  if (S.tool === 'direct' && editable().length) return 'pts';
  return null;
}
function ptAllIds() { const o = []; editable().forEach(n => n.subs.forEach((s, si) => s.pts.forEach((_, i) => o.push(pid(n, si, i))))); return o; }
// Voisins d'un point le long de son tracé, ou d'un nœud dans la grille
function ptNeighbors(id) {
  const r = ptOf(id); if (!r) return []; const n = r.sub.pts.length, o = [];
  for (const d of [-1, 1]) { let j = r.i + d; if (j < 0 || j >= n) { if (!r.sub.closed) continue; j = (j + n) % n; } o.push(pid(r.node, r.si, j)); }
  return o;
}
function gridNeighbors(L, k) { const c = L.c + 1, i = k % c, j = Math.floor(k / c), o = []; if (i > 0) o.push(k - 1); if (i < L.c) o.push(k + 1); if (j > 0) o.push(k - c); if (j < L.r) o.push(k + c); return o; }
function selOp(op) {
  const ctx = pointCtx(); if (!ctx) { toast('Ces commandes agissent sur les points (Sélection directe) ou les nœuds de la grille (Déformation libre)'); return; }
  const t = tools.distort, L = ctx === 'grid' ? t.lat() : null, all = ctx === 'grid' ? L.p.map((_, i) => i) : ptAllIds();
  let cur = ctx === 'grid' ? t.nodeSel() : S.pts; const nb = k => ctx === 'grid' ? gridNeighbors(L, k) : ptNeighbors(k); let next;
  switch (op) {
    case 'all': next = new Set(all); break;
    case 'none': next = new Set(); break;
    case 'inv': next = new Set(all.filter(k => !cur.has(k))); break;
    case 'grow': next = new Set(cur); cur.forEach(k => nb(k).forEach(q => next.add(q))); break;
    case 'shrink': next = new Set([...cur].filter(k => nb(k).every(q => cur.has(q)))); break;
    case 'linked': { // tout le tracé (ou toute la grille) de chaque point choisi
      if (ctx === 'grid') { next = cur.size ? new Set(all) : new Set(); break; }
      next = new Set(cur); cur.forEach(k => { const r = ptOf(k); r?.sub.pts.forEach((_, i) => next.add(pid(r.node, r.si, i))); }); break;
    }
    case 'checker': { const base = cur.size ? all.filter(k => cur.has(k)) : all; next = new Set(base.filter((_, i) => i % 2 === 0)); break; }
    case 'random': next = new Set(all.filter(() => Math.random() < .5)); break;
    case 'ends': if (ctx === 'grid') { next = new Set([0, L.c, L.p.length - 1, L.p.length - 1 - L.c]); break; } // les coins de la grille
      next = new Set(); editable().forEach(n => n.subs.forEach((s, si) => { if (!s.closed && s.pts.length) { next.add(pid(n, si, 0)); next.add(pid(n, si, s.pts.length - 1)); } })); break;
    case 'similar': { // même type de point que ceux déjà choisis (angle, lisse…)
      if (ctx === 'grid') { toast('Les nœuds de la grille n’ont pas de type'); return; }
      const kinds = new Set([...cur].map(k => ptOf(k)?.p.k).filter(Boolean)); if (!kinds.size) { toast('Choisis d’abord un point'); return; }
      next = new Set(all.filter(k => kinds.has(ptOf(k)?.p.k))); break;
    }
  }
  if (ctx === 'grid') t.dsel = next; else S.pts = next;
  hint(`${next.size} ${ctx === 'grid' ? 'nœud' : 'point'}${next.size > 1 ? 's' : ''} sur ${all.length}`); refresh();
}
CMD.push(C('ptall', 'Points : tout sélectionner', () => selOp('all')), C('ptnone', 'Points : désélectionner', () => selOp('none'), 'alt+a'),
  C('ptinv', 'Points : inverser la sélection', () => selOp('inv')), C('ptgrow', 'Points : agrandir aux voisins', () => selOp('grow'), 'alt++'),
  C('ptshrink', 'Points : réduire aux voisins', () => selOp('shrink'), 'alt+-'), C('ptlinked', 'Points : tout le tracé relié', () => selOp('linked'), 'ctrl+l'),
  C('ptchecker', 'Points : un sur deux', () => selOp('checker')), C('ptrandom', 'Points : sélection aléatoire', () => selOp('random')),
  C('ptends', 'Points : extrémités (coins de la grille)', () => selOp('ends')), C('ptsimilar', 'Points : même type', () => selOp('similar')));
// Ctrl+A et Ctrl+I suivent le contexte : points et nœuds d'abord, puis les objets ou les pixels
for (const [id, op] of [['all', 'all'], ['pinv', 'inv']]) { const c = cmd(id), run = c.run; c.run = () => { if (op === 'all' ? pointCtx() === 'grid' : pointCtx()) selOp(op); else run(); }; }
MENUS['Sélection'].unshift('ptall', 'ptnone', 'ptinv', 'ptgrow', 'ptshrink', 'ptlinked', 'ptchecker', 'ptrandom', 'ptends', 'ptsimilar', '-');
