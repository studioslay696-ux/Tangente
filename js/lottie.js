// Animations Lottie (fichiers JSON d'After Effects / LottieFiles).
// Une animation importée devient un groupe vectoriel : ses formes sont recalculées à chaque image pendant la lecture,
// donc elle se déplace, se redimensionne, s'exporte (image en cours) et se fige en vecteurs comme n'importe quel groupe.
// Lu : calques de formes, solides, nuls, précompositions, parents, images clés avec courbes de vitesse, tracés, rectangles,
// ellipses, étoiles, remplissages, contours (pointillés compris), réduction de tracé (trim). Approchés : dégradés (couleur moyenne).
// Ignorés : masques, caches (mattes), textes, images, effets.
'use strict';

const LOT = new Map(); // source → animation lue
const isLottie = j => j && Array.isArray(j.layers) && j.fr > 0 && j.w > 0 && j.h > 0 && j.op != null;
function lottieJson(src) {
  if (LOT.has(src)) return LOT.get(src);
  const b = bitmaps.get(src);
  if (b?.blob && !b.reading) { b.reading = true; b.blob.text().then(t => { LOT.set(src, JSON.parse(t)); eachNode(n => { if (n.lottie?.src === src) lottieBuild(n); }); refresh(); }).catch(() => {}); }
  return null;
}

// ---------- Valeurs animées ----------
const lotFirst = v => Array.isArray(v) ? v[0] : v ?? 0;
function lotEase(x1, y1, x2, y2) { // courbe de vitesse (cubic-bezier)
  if (x1 === y1 && x2 === y2) return t => t;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = u => ((ax * u + bx) * u + cx) * u, Y = u => ((ay * u + by) * u + cy) * u, dX = u => (3 * ax * u + 2 * bx) * u + cx;
  return t => { let u = t; for (let i = 0; i < 8; i++) { const e = X(u) - t, d = dX(u); if (Math.abs(e) < 1e-5 || Math.abs(d) < 1e-6) break; u -= e / d; }
    if (!(u >= 0 && u <= 1) || Math.abs(X(u) - t) > 1e-3) { let lo = 0, hi = 1; u = t; for (let i = 0; i < 30; i++) { if (X(u) < t) lo = u; else hi = u; u = (lo + hi) / 2; } }
    return Y(u); };
}
const lotShapeLerp = (a, b, e) => ({ c: a.c, v: a.v.map((p, i) => lotLerp(p, b.v?.[i] || p, e)), i: a.i.map((p, i) => lotLerp(p, b.i?.[i] || p, e)), o: a.o.map((p, i) => lotLerp(p, b.o?.[i] || p, e)) });
function lotLerp(a, b, e) {
  if (typeof a === 'number') return a + ((typeof b === 'number' ? b : a) - a) * e;
  if (Array.isArray(a)) return a.map((v, i) => typeof v === 'object' && v ? (v.v ? lotShapeLerp(v, b?.[i] || v, e) : lotLerp(v, b?.[i], e)) : v + ((b?.[i] ?? v) - v) * e);
  if (a && a.v) return lotShapeLerp(a, b || a, e);
  return a;
}
function lotVal(p, t) {
  if (!p) return undefined;
  const k = p.k, anim = Array.isArray(k) && k.length && typeof k[0] === 'object' && k[0] && k[0].t !== undefined;
  if (!anim) return k;
  if (t <= k[0].t) return k[0].s ?? k[0].e;
  for (let i = 0; i < k.length; i++) {
    const a = k[i], b = k[i + 1];
    if (b && t >= b.t) continue;
    const s = a.s ?? k[i - 1]?.e; if (!b || a.h) return s;
    const end = a.e ?? b.s ?? s, u = (t - a.t) / ((b.t - a.t) || 1);
    const e = a.o && a.i ? lotEase(lotFirst(a.o.x), lotFirst(a.o.y), lotFirst(a.i.x), lotFirst(a.i.y))(u) : u;
    return lotLerp(s, end, e);
  }
  return k.at(-1).s ?? k.at(-2)?.e;
}
const lotNum = (p, t, d = 0) => { const v = lotVal(p, t); return v === undefined ? d : lotFirst(v); };
function lotTr(ks, t) { // transformation d'un calque ou d'un groupe
  if (!ks) return { M: ID, o: 1 };
  const a = lotVal(ks.a, t) || [0, 0], s = lotVal(ks.s, t) || [100, 100], r = lotNum(ks.r ?? ks.rz, t);
  const p = ks.p?.s ? [lotNum(ks.p.x, t), lotNum(ks.p.y, t)] : lotVal(ks.p, t) || [0, 0];
  const M = mul(mTrans(p[0], p[1]), mul(mRot(r), mul(mScale((s[0] ?? 100) / 100, (s[1] ?? s[0] ?? 100) / 100), mTrans(-(a[0] || 0), -(a[1] || 0)))));
  return { M, o: ks.o ? lotNum(ks.o, t, 100) / 100 : 1 };
}
const lotHex = c => { if (!Array.isArray(c)) return '#000000'; const k = c.slice(0, 3).some(v => v > 1) ? 1 : 255; return rgbHex(c.slice(0, 3).map(v => clamp(Math.round(v * k), 0, 255))); };

// ---------- Formes ----------
const LOT_SHAPES = new Set(['sh', 'rc', 'el', 'sr']);
function lotSubs(it, t) {
  if (it.ty === 'sh') { let k = lotVal(it.ks, t); if (Array.isArray(k)) k = k[0]; if (!k?.v?.length) return [];
    return [{ closed: !!k.c, pts: k.v.map((v, i) => { const a = k.i?.[i] || [0, 0], o = k.o?.[i] || [0, 0]; return P(v[0], v[1], 'c', a[0], a[1], o[0], o[1]); }) }]; }
  if (it.ty === 'rc') { const p = lotVal(it.p, t) || [0, 0], s = lotVal(it.s, t) || [0, 0], r = Math.min(lotNum(it.r, t), s[0] / 2, s[1] / 2), x = p[0] - s[0] / 2, y = p[1] - s[1] / 2;
    const q = { closed: true, pts: [P(x, y), P(x + s[0], y), P(x + s[0], y + s[1]), P(x, y + s[1])] }; if (r > 0) { q.pts.forEach(z => { z.r = r; }); return [roundCorners(q)]; } return [q]; }
  if (it.ty === 'el') { const p = lotVal(it.p, t) || [0, 0], s = lotVal(it.s, t) || [0, 0], rx = s[0] / 2, ry = s[1] / 2, k = .5523, [cx, cy] = p;
    return [{ closed: true, pts: [P(cx, cy - ry, 'c', -rx * k, 0, rx * k, 0), P(cx + rx, cy, 'c', 0, -ry * k, 0, ry * k), P(cx, cy + ry, 'c', rx * k, 0, -rx * k, 0), P(cx - rx, cy, 'c', 0, ry * k, 0, -ry * k)] }]; }
  if (it.ty === 'sr') { const p = lotVal(it.p, t) || [0, 0], n = Math.max(3, Math.round(lotNum(it.pt, t, 5))), ro = lotNum(it.or, t), ri = lotNum(it.ir, t), rot = lotNum(it.r, t) * Math.PI / 180, star = it.sy !== 2, pts = [];
    const m = star ? 2 * n : n; for (let i = 0; i < m; i++) { const a = rot - Math.PI / 2 + i * Math.PI * 2 / m, r = star && i % 2 ? ri : ro; pts.push(P(p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r)); }
    return [{ closed: true, pts }]; }
  return [];
}
// Réduction de tracé : ne garder que la portion [début, fin] (+ décalage) de chaque sous-tracé
function lotTrim(subs, tm, t) {
  let s = lotNum(tm.s, t) / 100, e = lotNum(tm.e, t, 100) / 100; const o = lotNum(tm.o, t) / 360; if (s > e) [s, e] = [e, s];
  if (e - s >= .9999) return subs; if (e - s <= 1e-4) return [];
  const out = [];
  for (const sub of flattenSubs(subs, .6)) {
    const pts = sub.closed ? [...sub.pts, sub.pts[0]] : sub.pts; if (pts.length < 2) continue;
    const acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + dist(pts[i - 1], pts[i])); const T = acc.at(-1); if (!T) continue;
    const at = d => { let i = 1; while (i < acc.length - 1 && acc[i] < d) i++; const u = (d - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1); return P(pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u); };
    const piece = (a, b) => { const q = [at(a)]; for (let i = 0; i < acc.length; i++) if (acc[i] > a && acc[i] < b) q.push(P(pts[i].x, pts[i].y)); q.push(at(b)); out.push({ closed: false, pts: q }); };
    let a = ((s + o) % 1 + 1) % 1, b = a + (e - s);
    if (b <= 1) piece(a * T, b * T); else { piece(a * T, T); piece(0, (b - 1) * T); }
  }
  return out;
}
// Les formes d'un groupe jusqu'à l'élément k (non compris), avec les réductions de tracé qui les suivent
function lotGeom(vis, k, M, t) {
  const o = [];
  for (let j = 0; j < k; j++) {
    const it = vis[j]; let g = LOT_SHAPES.has(it.ty) ? lotSubs(it, t) : it.ty === 'gr' ? lotGroupGeom(it.it || [], t) : null; if (!g?.length) continue;
    for (let m = j + 1; m < k; m++) if (vis[m].ty === 'tm') g = lotTrim(g, vis[m], t);
    o.push(...mapSubs(g, M));
  }
  return o;
}
function lotGroupGeom(items, t) { const vis = items.filter(i => !i.hd && i.ty !== 'tr'), tr = items.find(i => i.ty === 'tr'); const g = lotGeom(vis, vis.length, ID, t); return tr ? mapSubs(g, lotTr(tr, t).M) : g; }
function lotPaint(it, subs, M, op, t, name) {
  const sc = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) || 1, grad = it.ty === 'gf' || it.ty === 'gs';
  let color = lotHex(lotVal(it.c, t));
  if (grad) { const g = lotVal(it.g?.k, t) || [], n = it.g?.p || 2, cs = []; for (let i = 0; i < n; i++) cs.push(g.slice(i * 4 + 1, i * 4 + 4)); // couleur moyenne des arrêts
    color = lotHex([0, 1, 2].map(c => cs.reduce((a, v) => a + (v[c] || 0), 0) / (cs.length || 1))); }
  const opacity = clamp(lotNum(it.o, t, 100) / 100 * op, 0, 1);
  if (it.ty === 'fl' || it.ty === 'gf') { const n = mkPath(subs, [{ type: 'solid', color, opacity, on: true }], [], name); n.rule = it.r === 2 ? 'evenodd' : 'nonzero'; return n; }
  const dash = (it.d || []).filter(d => d.n !== 'o').map(d => lotNum(d.v, t) * sc);
  return mkPath(subs, [], [{ ...clone(S.stroke), color, opacity, width: lotNum(it.w, t, 1) * sc, cap: ['butt', 'butt', 'round', 'square'][it.lc || 2] || 'round', join: ['miter', 'miter', 'round', 'bevel'][it.lj || 2] || 'round', dash: dash.length > 1 ? dash : [], align: 'center' }], name);
}
// Un groupe de formes, de bas en haut : le dernier élément est dessous ; un style colore les formes qui le précèdent
function lotGroup(items, M, op, t, out, name) {
  const tr = items.find(i => i.ty === 'tr'), T = tr ? lotTr(tr, t) : { M: ID, o: 1 }; M = mul(M, T.M); op *= T.o; if (op <= 0) return;
  const vis = items.filter(i => !i.hd && i.ty !== 'tr');
  for (let k = vis.length - 1; k >= 0; k--) {
    const it = vis[k];
    if (it.ty === 'gr') lotGroup(it.it || [], M, op, t, out, it.nm || name);
    else if (it.ty === 'fl' || it.ty === 'st' || it.ty === 'gf' || it.ty === 'gs') { const subs = lotGeom(vis, k, M, t); if (subs.length) out.push(lotPaint(it, subs, M, op, t, it.nm || name)); }
  }
}
// Les calques : le premier de la liste est au-dessus
function lotLayers(layers, t, M0, op0, out, j, depth) {
  const byInd = new Map(layers.map(l => [l.ind, l])), lt = l => (t - (l.st || 0)) / (l.sr || 1);
  const mat = (l, guard = 0) => { const p = l.parent != null && byInd.get(l.parent), m = lotTr(l.ks, lt(l)).M; return p && guard < 20 ? mul(mat(p, guard + 1), m) : m; };
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i]; if (l.hd || l.td || t < (l.ip ?? -Infinity) || t >= (l.op ?? Infinity)) continue;
    const M = mul(M0, mat(l)), op = op0 * (l.ks?.o ? lotNum(l.ks.o, lt(l), 100) / 100 : 1); if (op <= 0) continue;
    if (l.ty === 4) lotGroup(l.shapes || [], M, op, lt(l), out, l.nm || 'Forme');
    else if (l.ty === 1) { const w = l.sw || 0, h = l.sh || 0; out.push(mkPath(mapSubs([{ closed: true, pts: [P(0, 0), P(w, 0), P(w, h), P(0, h)] }], M), [{ type: 'solid', color: col(l.sc || '#000000'), opacity: op, on: true }], [], l.nm || 'Solide')); }
    else if (l.ty === 0 && depth < 8) { const a = (j.assets || []).find(x => x.id === l.refId); if (!a?.layers) continue;
      const ct = l.tm ? lotNum(l.tm, lt(l)) * j.fr : lt(l); lotLayers(a.layers, ct, M, op, out, j, depth + 1); }
  }
}
// Recalcule les formes du groupe à l'image n.lottie.t
function lottieBuild(n) {
  const L = n.lottie, j = L && lottieJson(L.src); if (!j) return;
  const out = []; try { lotLayers(j.layers, L.t, L.M, 1, out, j, 0); } catch (e) { console.warn('Lottie', e); }
  const frameBox = mkPath(mapSubs([{ closed: true, pts: [P(0, 0), P(j.w, 0), P(j.w, j.h), P(0, j.h)] }], L.M), [], [], 'Cadre de l’animation');
  n.children = [frameBox, ...out]; n.children.forEach((c, i) => { c.id = n.id + '-' + i; });
}

// ---------- Import ----------
function importLottie(j, text, name) {
  const src = uid(); bitmaps.set(src, { canvas: null, blob: new Blob([text], { type: 'application/json' }), used: Date.now() }); LOT.set(src, j);
  const b = doc.boards[0], k = Math.min(1, b.w * .8 / j.w, b.h * .8 / j.h), M = mul(mTrans(b.x + (b.w - j.w * k) / 2, b.y + (b.h - j.h * k) / 2), mScale(k, k));
  const g = mkGroup([], name || j.nm || 'Animation'); g.lottie = { src, M, t: j.ip || 0, play: true, speed: 1 }; lottieBuild(g);
  addNode(g); S.sel = new Set([g.id]); setTool('select'); commit('Importer une animation');
  toast(`Animation importée : ${round((j.op - j.ip) / j.fr, 1).toString().replace('.', ',')} s à ${j.fr} images/s. Elle joue en boucle ; réglages dans l’inspecteur.`);
}
{
  const imp0 = importFile;
  importFile = async function (file, mode) {
    if (/\.json$/i.test(file.name) || file.type === 'application/json') {
      let j = null, t = ''; try { t = await file.text(); j = JSON.parse(t); } catch { /* pas du JSON : laissé à l'import habituel */ }
      if (j?.format === 'tangente-pliage') { if (!curPack()) { toast('Crée d’abord un packaging (mode Packaging) pour lui appliquer cette animation de pliage.'); return; } foldImport(t, file.name); return; }
      if (isLottie(j)) { if (mode === 'open') { toast(`${file.name} est une animation Lottie : utilise Fichier › Importer pour l’ajouter au dessin.`); return; } importLottie(j, t, file.name.replace(/\.json$/i, '')); return; }
    }
    return imp0.apply(this, arguments);
  };
}

// ---------- Lecture ----------
// Toutes les animations en lecture avancent ensemble ; l'image ne change que si le temps a avancé d'une image
let lotLast = 0;
function lottieLoop(now) {
  let any = false, moved = false;
  if (doc?.nodes && !lotDragging()) eachNode(n => {
    const L = n.lottie; if (!L) return; any = true; if (!L.play || n.hidden) return; const j = lottieJson(L.src); if (!j) return;
    const len = Math.max(1, j.op - j.ip), f = j.ip + Math.floor((now / 1000 * j.fr * (L.speed || 1)) % len); if (f === L.t) return;
    L.t = f; lottieBuild(n); moved = true;
  });
  if (moved) refresh({ ui: false });
  if (any) requestAnimationFrame(lottieLoop); else setTimeout(() => requestAnimationFrame(lottieLoop), 400);
}
const lotDragging = () => typeof D !== 'undefined' && !!D; // pendant un glissé, l'outil travaille sur des copies : on n'y touche pas
requestAnimationFrame(lottieLoop);

// ---------- Inspecteur ----------
function lottiePanel(n) {
  const L = n.lottie, j = lottieJson(L.src); if (!j) return bloc('Animation', null, el('p', { class: 'vide' }, 'Chargement de l’animation…'));
  const set = (label, fn) => edit(label, q => { if (q.lottie) { fn(q.lottie); lottieBuild(q); } }, q => !!q.lottie);
  const fr = el('input', { type: 'range', min: j.ip, max: j.op - 1, step: 1, value: L.t, 'aria-label': 'Image affichée' });
  fr.addEventListener('input', () => { L.play = false; L.t = +fr.value; lottieBuild(n); refresh({ ui: false }); lab.textContent = `Image ${L.t}`; });
  fr.addEventListener('change', () => { L.play = false; commit('Image de l’animation', 'lotframe'); });
  const lab = el('span', {}, `Image ${L.t}`);
  return bloc('Animation Lottie', null,
    el('p', { class: 'vide' }, `${j.w} × ${j.h}, ${j.fr} images/s, ${round((j.op - j.ip) / j.fr, 2).toString().replace('.', ',')} s`),
    el('div', { class: 'rangee' },
      el('button', { type: 'button', class: 'btn', onclick: () => set(L.play ? 'Pause' : 'Lecture', q => { q.play = !q.play; }) }, L.play ? 'Pause' : 'Lecture'),
      el('button', { type: 'button', class: 'btn', onclick: () => set('Début de l’animation', q => { q.play = false; q.t = j.ip; }) }, 'Début')),
    el('label', { class: 'curseur' }, lab, fr),
    el('div', { class: 'grille' }, num('Vitesse', (L.speed || 1) * 100, v => set('Vitesse de l’animation', q => { q.speed = clamp(v, 5, 800) / 100; }), { min: 5, max: 800, unit: ' %', key: 'lotv' })),
    el('div', { class: 'rangee' }, el('button', { type: 'button', class: 'btn', title: 'Garde l’image affichée comme un groupe de formes ordinaires, modifiables', onclick: () => edit('Figer l’animation', q => { delete q.lottie; q.name = q.name + ' (figée)'; }, q => !!q.lottie) }, 'Figer en vecteurs')),
    el('p', { class: 'vide' }, 'Les masques, caches, textes et images de l’animation ne sont pas lus ; les dégradés prennent leur couleur moyenne.'));
}
{
  const ri0 = renderInspector;
  renderInspector = function () {
    ri0.apply(this, arguments);
    const ns = selected(); if (ns.length !== 1 || !ns[0].lottie) return;
    const root = $('#inspecteur'), p = lottiePanel(ns[0]), first = root.querySelector('.bloc'); first ? first.after(p) : root.prepend(p);
  };
}
