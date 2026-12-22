// Pinceaux vectoriels. Le tracé reste un tracé : le pinceau ne fait que l'habiller.
//   contour.brush = id d'un pinceau ; doc.brushes = [{ id, name, kind, ... }]
//   kind 'calli'   : plume elliptique (angle, round) ; l'épaisseur suit le sens du trait
//   kind 'art'     : un dessin étiré tout le long du tracé
//   kind 'pattern' : un dessin répété, chaque copie suit la courbe (gap = écart relatif)
//   kind 'scatter' : des copies posées le long du tracé (spacing, scatter, size, rot, follow)
//   art = [{ subs, rule, fills, strokes }] et box = sa boîte ; tint = prend la couleur du contour
// L'épaisseur du contour donne la hauteur du dessin, et le profil de largeur s'y applique aussi.
'use strict';

// ---------- Pinceaux fournis ----------
const artOf = (...ds) => ds.map(([d, rule = 'nonzero']) => ({ subs: fromPaper(paper.PathItem.create(d)), rule, fills: [{ type: 'solid', color: '#17242E', opacity: 1, on: true }], strokes: [] }));
const withBox = b => { b.box = unionBox(b.art.map(p => subsBounds(p.subs))); return b; };
const BRUSHES = [
  { id: 'b-plume', name: 'Plume plate', kind: 'calli', angle: 45, round: .12 },
  { id: 'b-biseau', name: 'Biseau', kind: 'calli', angle: -20, round: .3 },
  { id: 'b-ovale', name: 'Plume ovale', kind: 'calli', angle: 60, round: .6 },
  { id: 'b-encre', name: 'Encre', kind: 'art', tint: true, art: artOf(['M0 50C20 22 60 10 120 15C220 23 330 38 400 49C330 60 220 75 120 85C60 90 20 78 0 50Z']) },
  { id: 'b-sec', name: 'Pinceau sec', kind: 'art', tint: true, art: artOf(['M0 14C90 4 260 6 400 18C260 22 90 24 0 14Z'], ['M14 36C120 28 250 30 380 40C250 46 120 46 14 36Z'], ['M0 58C110 50 270 50 400 60C270 66 110 68 0 58Z'], ['M24 82C120 74 230 76 360 84C230 90 120 92 24 82Z']) },
  { id: 'b-chaine', name: 'Chaînette', kind: 'pattern', tint: true, gap: -.22, art: artOf(['M2 50C2 33 24 20 50 20C76 20 98 33 98 50C98 67 76 80 50 80C24 80 2 67 2 50ZM16 50C16 60 31 68 50 68C69 68 84 60 84 50C84 40 69 32 50 32C31 32 16 40 16 50Z', 'evenodd']) },
  { id: 'b-points', name: 'Pointillé rond', kind: 'pattern', tint: true, gap: .35, art: artOf(['M0 50C0 22 22 0 50 0C78 0 100 22 100 50C100 78 78 100 50 100C22 100 0 78 0 50Z']) },
  { id: 'b-zigzag', name: 'Zigzag', kind: 'pattern', tint: true, gap: 0, art: artOf(['M0 76L50 0L100 76L100 100L50 24L0 100Z']) },
  { id: 'b-confettis', name: 'Confettis', kind: 'scatter', tint: true, spacing: 1.3, scatter: .9, size: .6, rot: 180, follow: false, art: artOf(['M0 50C0 22 22 0 50 0C78 0 100 22 100 50C100 78 78 100 50 100C22 100 0 78 0 50Z']) },
  { id: 'b-feuilles', name: 'Feuilles', kind: 'scatter', tint: true, spacing: .8, scatter: .35, size: .3, rot: 35, follow: true, art: artOf(['M0 50C25 8 70 4 100 50C70 96 25 92 0 50Z']) },
].map(b => b.art ? withBox(b) : b);
const allBrushes = () => [...(doc.brushes || []), ...BRUSHES.filter(b => !doc.brushes?.some(o => o.id === b.id))];
const brushDef = id => id && (doc.brushes?.find(b => b.id === id) || BRUSHES.find(b => b.id === id));
const brushOf = s => s?.brush ? brushDef(s.brush) : null;
const banded = s => { const b = brushOf(s); return b ? b.kind === 'calli' : hasWp(s); }; // dessiné comme une bande pleine
const brushReach = s => { const b = brushOf(s); return b?.kind === 'scatter' ? 1 + (b.scatter || 0) * 2 + (b.size || 0) : 1; };
// Plume : demi-épaisseur relative selon la direction du trait
function nibFn(s) {
  const b = brushOf(s); if (b?.kind !== 'calli') return null; const a = -(b.angle || 0) * Math.PI / 180, r = clamp(b.round ?? .2, .02, 1), ca = Math.cos(a), sa = Math.sin(a);
  return p => { const nx = p.ty, ny = -p.tx, c = nx * ca + ny * sa, s2 = -nx * sa + ny * ca; return Math.sqrt(c * c + r * r * s2 * s2); };
}

// ---------- Déformer un dessin le long du tracé ----------
function railFind(R, d) { // recherche dichotomique
  let lo = 0, hi = R.length - 1; if (d <= R[0].d) return { ...R[0], d }; if (d >= R[hi].d) return { ...R[hi], d };
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (R[m].d < d) lo = m; else hi = m; }
  const a = R[lo], b = R[hi], t = (d - a.d) / (b.d - a.d || 1), tx = lerp(a.tx, b.tx, t), ty = lerp(a.ty, b.ty, t), l = Math.hypot(tx, ty) || 1; return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), tx: tx / l, ty: ty / l, d };
}
// Un point du dessin (x le long, y en travers) devient un point autour du tracé
function bender(R, closed, f, W, box, d0, d1) {
  const T = R.at(-1).d;
  return q => {
    const u = (q.x - box.x) / (box.w || 1), v = (q.y - box.y - box.h / 2) / (box.h || 1); let d = d0 + u * (d1 - d0), extra = 0;
    if (closed) d = ((d % T) + T) % T; else { const c = clamp(d, 0, T); extra = d - c; d = c; }
    const p = railFind(R, d), m = (v < 0 ? f.l : f.r)(d / T, p) * W * -v; return { x: p.x + p.tx * extra + p.ty * m, y: p.y + p.ty * extra - p.tx * m };
  };
}
function bendSubs(subs, map, dens) { // les courbes deviennent des suites de petits segments
  return subs.map(s => {
    const pts = []; for (let i = 0; i < segCount(s); i++) { const c = seg(s, i), line = isLine(c), N = clamp(Math.ceil(bezLen(c) * dens / 3), 1, 400); for (let k = 0; k < N; k++) pts.push(map(line ? mid(c[0], c[3], k / N) : bezAt(c, k / N))); }
    if (!s.closed && s.pts.length) pts.push(map(s.pts.at(-1))); return { closed: s.closed, pts: pts.map(p => P(p.x, p.y)) };
  }).filter(s => s.pts.length > 1);
}
const lookScaled = (p, k) => { const o = clone(p); o.strokes = o.strokes.map(q => ({ ...q, width: q.width * k, dash: (q.dash || []).map(v => v * k) })); return o; };
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hashStr = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h; };

// Morceaux à peindre, dans le repère de l'objet : [{ subs, rule, fills, strokes }]
const brushCache = new Map();
function brushParts(n, subs, s, b = brushOf(s)) {
  if (!b?.art?.length || !b.box) return []; const key = JSON.stringify([n.id, subs, s.width, s.wp, b]), hit = brushCache.get(key); if (hit) return hit;
  const W = s.width, box = b.box, out = [];
  for (const sub of subs) {
    const R = railOf(sub); if (R.length < 2) continue; const T = R.at(-1).d, f = hasWp(s) ? widthFns(s.wp, sub.closed) : { l: () => 1, r: () => 1 };
    if (b.kind === 'art' || b.kind === 'pattern') {
      const k = W / (box.h || 1), len = box.w * k * (1 + (b.gap || 0)), count = b.kind === 'art' ? 1 : clamp(Math.round(T / Math.max(.5, len)), 1, 2000), step = T / count, part = b.kind === 'art' ? T : step / (1 + (b.gap || 0));
      for (let i = 0; i < count; i++) { const map = bender(R, sub.closed, f, W, box, i * step, i * step + part), dens = Math.max(1, part / (box.w || 1)); for (const p of b.art) { const q = bendSubs(p.subs, map, dens); if (q.length) out.push({ ...lookScaled(p, k), subs: q }); } }
    } else if (b.kind === 'scatter') {
      const rnd = mulberry(hashStr(n.id + (s.brush || ''))), gapD = Math.max(.5, W * (b.spacing ?? 1)), count = Math.min(3000, Math.max(1, Math.floor(T / gapD) + (sub.closed ? 0 : 1))), c0 = { x: box.x + box.w / 2, y: box.y + box.h / 2 }, big = Math.max(box.w, box.h) || 1;
      for (let i = 0; i < count; i++) {
        const d = sub.closed ? i * T / count : count === 1 ? T / 2 : i * gapD + (T - (count - 1) * gapD) / 2, p = railFind(R, d), m = (f.l(d / T) + f.r(d / T)) / 2, size = W * m * Math.max(.05, 1 + (rnd() * 2 - 1) * (b.size || 0)), off = (rnd() * 2 - 1) * (b.scatter || 0) * W * m;
        const a = (rnd() * 2 - 1) * (b.rot || 0) + (b.follow ? Math.atan2(p.ty, p.tx) * 180 / Math.PI : 0), M = mul(mTrans(p.x + p.ty * off, p.y - p.tx * off), mul(mRot(a), mul(mScale(size / big, size / big), mTrans(-c0.x, -c0.y))));
        for (const q of b.art) out.push({ ...lookScaled(q, size / big), subs: mapSubs(q.subs, M) });
      }
    }
  }
  if (brushCache.size > 300) brushCache.delete(brushCache.keys().next().value); brushCache.set(key, out); return out;
}
const tinted = (q, s) => ({ fills: q.fills.some(isOn) ? [s] : [], strokes: q.strokes.filter(isOn).map(z => ({ ...s, width: z.width, cap: z.cap, join: z.join, dash: z.dash })) });
function drawBrush(ctx, n, subs, s, b) {
  const parts = brushParts(n, subs, s, b); if (!parts.length) return;
  if (b.tint) { const st = paintStyle(ctx, s, n); for (const q of parts) { const path = toPath2D(q.subs); if (q.fills.some(isOn)) { ctx.fillStyle = st; ctx.fill(path, q.rule || 'nonzero'); } for (const z of q.strokes.filter(isOn)) if (z.width > 0) { ctx.strokeStyle = st; setStroke(ctx, z); ctx.stroke(path); } } return; }
  ctx.globalAlpha *= s.opacity ?? 1; for (const q of parts) { const t = { ...mkPath(q.subs, q.fills, q.strokes), rule: q.rule || 'nonzero' }; drawGeom(ctx, t, q.subs); }
}
function thin(pts, tol) { // Douglas-Peucker, mesuré au segment : retire les points alignés
  if (pts.length < 4) return pts; const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
  while (st.length) { const [i, j] = st.pop(), a = pts[i], b = pts[j], l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2; let m = -1, md = tol; for (let k = i + 1; k < j; k++) { const q = pts[k], t = l2 ? clamp(((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / l2, 0, 1) : 0, d = dist(q, mid(a, b, t)); if (d > md) { md = d; m = k; } } if (m > 0) { keep[m] = 1; st.push([i, m], [m, j]); } }
  return pts.filter((_, i) => keep[i]);
}
// Objets vectoriels équivalents, pour « Vectoriser le contour »
function brushNodes(n, s) {
  const b = brushOf(s), subs = geom(n), { width, align, cap, join, dash, wp, brush, ...paintOnly } = clone(s);
  if (b.kind === 'calli') return [mkPath(bandPath(subs, s), [paintOnly], [], n.name + ' (pinceau)')];
  return brushParts(n, subs, s, b).map(q => {
    const z = b.tint ? tinted(q, paintOnly) : { fills: clone(q.fills), strokes: clone(q.strokes) };
    const o = mkPath(b.kind === 'scatter' ? clone(q.subs) : q.subs.map(u => ({ closed: u.closed, pts: thin(u.pts, .01) })), z.fills, z.strokes, n.name + ' (pinceau)'); o.rule = q.rule || 'nonzero'; if (!b.tint && (s.opacity ?? 1) < 1) o.opacity = s.opacity; return o;
  });
}

// ---------- Créer, modifier, retirer ----------
const KINDS = { art: 'Artistique', pattern: 'Motif', scatter: 'Dispersion', calli: 'Calligraphique' };
function createBrush(kind) {
  const ns = sels(), ls = leaves(ns).filter(n => !n.hidden); if (!ns.length) return toast('Sélectionne le dessin qui servira de pinceau');
  if (ls.some(n => !VEC(n))) return toast('Un pinceau se fait avec des formes et des tracés. Convertis d’abord le texte, les symboles et les images.');
  const art = ls.map(n => ({ subs: geom(n), rule: n.rule || 'nonzero', fills: clone(n.fills.filter(p => isOn(p) && p.type !== 'pattern')), strokes: clone(n.strokes.filter(p => isOn(p) && p.width > 0 && p.type !== 'pattern')).map(q => { delete q.brush; delete q.wp; q.align = 'center'; return q; }) })).filter(p => p.subs.length && (p.fills.length || p.strokes.length));
  if (!art.length) return toast('Ce dessin n’a ni remplissage ni contour visible'); const box0 = unionBox(art.map(p => subsBounds(p.subs)));
  if (kind === 'art' && box0.w < box0.h) art.forEach(p => { p.subs = mapSubs(p.subs, mRot(-90, { x: box0.x + box0.w / 2, y: box0.y + box0.h / 2 })); }); // un dessin vertical se couche le long du tracé
  const list = doc.brushes ||= [], b = withBox({ id: uid(), name: nextName(list, `Pinceau ${KINDS[kind].toLowerCase()}`), kind, tint: false, art, ...(kind === 'pattern' ? { gap: 0 } : kind === 'scatter' ? { spacing: 1.2, scatter: .4, size: .3, rot: 0, follow: true } : {}) });
  list.push(b); S.vbrush = b.id; commit('Créer un pinceau'); toast('Pinceau créé. Prends le pinceau vectoriel (Maj+B) pour t’en servir.');
}
// Retouche d'un pinceau fourni : il est d'abord copié dans le document
function tuneBrush(id, fn, label) { let b = doc.brushes?.find(q => q.id === id); if (!b) { const o = BRUSHES.find(q => q.id === id); if (!o) return; b = clone(o); (doc.brushes ||= []).push(b); } fn(b); commit(label, 'br' + id + label); }
function deleteBrush(id) {
  const fix = s => { if (s.brush === id) delete s.brush; }; doc.brushes = (doc.brushes || []).filter(b => b.id !== id);
  if (!BRUSHES.some(b => b.id === id)) { allLists(doc).forEach(l => eachNode(n => n.strokes?.forEach(fix), l)); fix(S.stroke); if (S.vbrush === id) S.vbrush = 'b-plume'; }
}

// ---------- Fenêtre des pinceaux ----------
const brushThumbs = new Map();
function brushThumb(id, W = 96, H = 24) {
  const b = brushDef(id), ink = rgbHex(cssRgb('--encre')), key = JSON.stringify([b, ink, W, H]), old = brushThumbs.get(id); if (old?.key === key) { const c = newCanvas(old.c.width, old.c.height); c.getContext('2d').drawImage(old.c, 0, 0); c.style.width = W + 'px'; return c; }
  const dpr = Math.min(2, devicePixelRatio || 1), c = newCanvas(W * dpr, H * dpr), x = c.getContext('2d'); c.style.width = W + 'px'; x.scale(dpr, dpr);
  const w = !b ? 2 : b.kind === 'calli' ? 7 : b.kind === 'scatter' ? 6 : 12, n = mkPath([{ closed: false, pts: [P(8, H / 2, 'a', 0, 0, 22, -14), P(W - 8, H / 2, 'a', -22, 14, 0, 0)] }], [], [{ type: 'solid', color: ink, opacity: 1, on: true, width: w, align: 'center', cap: 'round', join: 'round', dash: [], ...(b ? { brush: id } : {}) }]);
  n.id = 'apercu'; drawGeom(x, n, n.subs); brushThumbs.set(id, { key, c }); const r = newCanvas(c.width, c.height); r.getContext('2d').drawImage(c, 0, 0); r.style.width = W + 'px'; return r;
}
function brushSettings(b, draw) {
  const t = (k, l, v, f, o) => num(l, v, z => { tuneBrush(b.id, q => { q[k] = f(z); }, 'Régler le pinceau'); draw(); }, o), tint = () => el('label', { class: 'case large' }, el('input', { type: 'checkbox', checked: !!b.tint, onchange: e => { tuneBrush(b.id, q => { q.tint = e.target.checked; }, 'Régler le pinceau'); draw(); } }), 'Prendre la couleur du contour');
  if (b.kind === 'calli') return [t('angle', 'Angle', b.angle || 0, v => v, { min: -180, max: 180, unit: '°', key: 'ba' }), t('round', 'Rondeur', (b.round ?? .2) * 100, v => clamp(v / 100, .02, 1), { min: 2, max: 100, unit: ' %', key: 'br' })];
  if (b.kind === 'art') return [tint()];
  if (b.kind === 'pattern') return [t('gap', 'Écart', (b.gap || 0) * 100, v => clamp(v / 100, -.9, 10), { min: -90, max: 1000, unit: ' %', key: 'bg' }), tint()];
  return [t('spacing', 'Espacement', (b.spacing ?? 1) * 100, v => Math.max(.05, v / 100), { min: 5, max: 2000, unit: ' %', key: 'bs' }), t('scatter', 'Dispersion', (b.scatter || 0) * 100, v => Math.max(0, v / 100), { min: 0, max: 1000, unit: ' %', key: 'bd' }),
    t('size', 'Taille ±', (b.size || 0) * 100, v => clamp(v / 100, 0, .95), { min: 0, max: 95, unit: ' %', key: 'bz' }), t('rot', 'Rotation ±', b.rot || 0, v => clamp(v, 0, 180), { min: 0, max: 180, unit: '°', key: 'bo' }),
    el('label', { class: 'case large' }, el('input', { type: 'checkbox', checked: b.follow !== false, onchange: e => { tuneBrush(b.id, q => { q.follow = e.target.checked; }, 'Régler le pinceau'); draw(); } }), 'Tourner avec le tracé'), tint()];
}
// get() renvoie le contour concerné, apply(fn, libellé) le modifie
function openBrushes(anchor, get, apply) {
  closePops(); const box = el('div', { class: 'pop pinceaux', role: 'dialog', 'aria-label': 'Pinceau' });
  const draw = () => {
    const s = get(); if (!s) { closePops(); return; } const cur = brushOf(s), row = (id, name, own) => el('div', { class: 'profil' }, el('button', { type: 'button', 'aria-pressed': String((s.brush || null) === id || (!cur && !id)), onclick: () => { apply(q => { if (id) q.brush = id; else delete q.brush; }, 'Choisir un pinceau'); draw(); } }, brushThumb(id), el('span', {}, name)), own && ib('minus', `Supprimer ${name}`, () => { deleteBrush(id); commit('Supprimer un pinceau'); draw(); }));
    const groups = ['calli', 'art', 'pattern', 'scatter'].map(k => [k, allBrushes().filter(b => b.kind === k)]).filter(g => g[1].length);
    box.replaceChildren(el('div', { class: 'liste-pinceaux' }, row(null, 'Trait simple'), groups.map(([k, bs]) => [el('p', { class: 'vide' }, KINDS[k]), bs.map(b => row(b.id, b.name, !BRUSHES.some(o => o.id === b.id)))])),
      cur ? el('div', { class: 'grille' }, el('p', { class: 'vide large' }, `Réglages de « ${cur.name} », pour tous ses traits`), ...brushSettings(cur, draw), BRUSHES.some(o => o.id === cur.id) && doc.brushes?.some(o => o.id === cur.id) && el('button', { class: 'btn large', type: 'button', onclick: () => { doc.brushes = doc.brushes.filter(o => o.id !== cur.id); commit('Rétablir le pinceau'); draw(); } }, 'Rétablir les réglages d’origine'))
        : el('p', { class: 'vide' }, 'Pour faire ton propre pinceau : sélectionne un dessin, puis Objet, Créer un pinceau.'));
  };
  draw(); document.body.append(box); placePop(box, anchor.getBoundingClientRect());
}
const brushButton = (s, get, apply) => { const b = brushOf(s); return el('button', { class: 'btn choix-profil', type: 'button', title: 'Pinceau', 'aria-haspopup': 'dialog', 'aria-label': `Pinceau : ${b ? b.name : 'trait simple'}`, onclick: e => openBrushes(e.currentTarget, get, apply) }, brushThumb(b ? b.id : null, 84, 16), el('span', {}, b ? b.name : 'Trait simple')); };

// ---------- Outil ----------
S.vbrush = 'b-plume'; S.vbWidth = 14; // le pinceau a sa propre épaisseur : 2 px ne montrerait rien
tools.vbrush = {
  ...tools.pencil, brush: true, name: 'Pinceau vectoriel', key: 'shift+b', help: 'Peins des traits qui restent des tracés. Le pinceau se change à tout moment dans le panneau Contours.',
};
CMD.push(C('brushart', 'Créer un pinceau artistique', () => createBrush('art')), C('brushpat', 'Créer un pinceau motif', () => createBrush('pattern')), C('brushsca', 'Créer un pinceau de dispersion', () => createBrush('scatter')));
