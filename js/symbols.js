// Symboles et motifs.
//   doc.symbols  : [{ id, name, nodes }]              un maître, dessiné par ses instances
//   instance     : { type:'symbol', ref, m, over }    over.t = textes, over.c = couleurs propres à l'instance
//   doc.patterns : [{ id, name, nodes, x, y, w, h, layout, gx, gy }]   une tuile et son pavage
//   peinture     : { type:'pattern', ref, t:{ x, y, s, a } }           t = placement du motif dans l'objet
//   doc.edit     : pendant la modification d'un maître, doc.nodes contient ce maître et doc.edit garde la page
'use strict';

const symDef = id => doc.symbols?.find(s => s.id === id);
const patDef = id => doc.patterns?.find(s => s.id === id);
const editing = (kind, id, vid) => doc.edit?.kind === kind && doc.edit.id === id && (vid === undefined || (doc.edit.vid || null) === (vid || null));
const symNodes = (id, vid = null) => { const d = symDef(id), v = d && varOf(d, vid); if (editing('symbol', id, v ? v.id : null)) return doc.nodes; return v ? v.nodes : d?.nodes || []; };
const patNodes = id => editing('pattern', id) ? doc.nodes : patDef(id)?.nodes || [];
const allLists = d => [d.nodes, d.edit?.nodes, ...(d.symbols || []).flatMap(s => [s.nodes, ...(s.variants || []).map(v => v.nodes)]), ...(d.patterns || []).map(s => s.nodes)].filter(Boolean);
// Un texte sur tracé doit retrouver son tracé, même à l'intérieur d'un maître
const anyNode = id => { for (const l of allLists(doc)) { const r = locate(id, l); if (r) return r.node; } return null; };
// Copie avec de nouveaux identifiants, en gardant les liens texte et tracé internes
function freshAll(ns) {
  const map = new Map(), jm = new Map(); const go = n => { const o = n.id; n.id = uid(); map.set(o, n.id); n.subs?.forEach(s => s.pts.forEach(p => freshJ(p, jm))); kids(n).forEach(go); }; ns.forEach(go);
  eachNode(n => { if (n.onPath && map.has(n.onPath)) n.onPath = map.get(n.onPath); }, ns); return ns;
}
// Une définition ne peut pas se contenir elle-même
function reaches(ns, kind, id, seen = new Set()) {
  let r = false; eachNode(n => {
    if (r) return; const refs = [...(n.type === 'symbol' ? [['symbol', n.ref]] : []), ...[...(n.fills || []), ...(n.strokes || [])].filter(p => p.type === 'pattern').map(p => ['pattern', p.ref])];
    for (const [k, i] of refs) { if (k === kind && i === id) { r = true; return; } if (seen.has(k + i)) continue; seen.add(k + i); if (reaches(k === 'symbol' ? symAll(i) : patNodes(i), kind, id, seen)) { r = true; return; } }
  }, ns); return r;
}
const loops = ns => doc.edit && reaches(ns, doc.edit.kind, doc.edit.id);
const usable = (kind, d) => !doc.edit || !(editing(kind, d.id) || loops(kind === 'symbol' ? symAll(d.id) : d.nodes));

// ---------- Instances ----------
let symDepth = 0;
function expand(n) {
  const ns = symNodes(n.ref, n.var), o = n.over; if (!o || (!Object.keys(o.t || {}).length && !Object.keys(o.c || {}).length && !Object.keys(o.h || {}).length)) return ns;
  const paint = (p, k) => { const c = o.c?.[k]; let r = c ? { ...p, color: c } : p; if (p.stops) r = { ...r, stops: p.stops.map((s, j) => o.c?.[`${k}.${j}`] ? { ...s, c: o.c[`${k}.${j}`] } : s) }; return r; };
  const go = q => { const r = { ...q }, id = okey(q); if (o.t?.[id] !== undefined) r.text = o.t[id]; if (o.h?.[id] !== undefined) r.hidden = o.h[id]; for (const k of ['fills', 'strokes', 'fx']) if (q[k]) r[k] = q[k].map((p, i) => paint(p, `${id}.${k}.${i}`)); if (q.children) r.children = q.children.map(go); return r; };
  return ns.map(go);
}
// Garde-fou : même un fichier abîmé qui boucle ne bloque pas le studio
const inside = (fn, stop) => { if (symDepth > 6) return stop; symDepth++; try { return fn(); } finally { symDepth--; } };
const symBox = n => inside(() => unionBox(expand(n).filter(c => !c.hidden).map(bounds)), null) || { x: 0, y: 0, w: 1, h: 1 };
const symGeom = n => inside(() => mapSubs(expand(n).filter(c => !c.hidden).flatMap(geom), n.m), []);
const hasAdjust = ns => ns.some(n => n.type === 'adjust' || (n.children && hasAdjust(n.children)));
function drawSymbol(ctx, n, k) {
  inside(() => {
    const ns = expand(n), iso = hasAdjust(ns), x = iso ? tempLayer(ctx) : ctx, s = Math.sqrt(Math.abs(n.m[0] * n.m[3] - n.m[1] * n.m[2]));
    x.save(); x.transform(...n.m); ns.forEach(c => drawNode(x, c, k * s)); x.restore(); if (iso) dropLayer(ctx, x, 1, 'normal', ''); // un réglage interne ne déborde pas
  });
}
function hitSymbol(n, p, tol) {
  return inside(() => { const s = Math.sqrt(Math.abs(n.m[0] * n.m[3] - n.m[1] * n.m[2])) || 1, q = app(inv(n.m), p), ns = expand(n); for (let i = ns.length - 1; i >= 0; i--) if (hitNode({ ...ns[i], locked: false }, q, tol / s, false)) return n; return null; }, null);
}
const nextName = (list, base0) => { let i = 1; while (list.some(s => s.name === `${base0} ${i}`)) i++; return `${base0} ${i}`; };
function pathLinksOk(ns) { // un texte et son tracé restent du même côté
  const inIds = new Set(), all = []; eachNode(n => inIds.add(n.id), ns); eachNode(n => { if (n.type === 'text' && n.onPath && nodeOf(n.onPath)) all.push(n); });
  return all.every(t => inIds.has(t.id) === inIds.has(t.onPath));
}
function createSymbol() {
  const ns = sels(), b = unionBox(ns.map(bounds)); if (!ns.length || !b) return toast('Sélectionne les objets qui formeront le symbole');
  if (!pathLinksOk(ns)) return toast('Sélectionne aussi le texte courbe et le tracé qui le porte');
  const list = doc.symbols ||= [], d = { id: uid(), name: ns.length === 1 && ns[0].type !== 'symbol' ? ns[0].name : nextName(list, 'Symbole'), nodes: ns }, at = lift(ns);
  ns.forEach(n => transform(n, mTrans(-b.x, -b.y))); list.push(d);
  const i = { ...base('symbol', d.name), ref: d.id, m: mTrans(b.x, b.y), over: {} }; at.insert(i); S.sel = new Set([i.id]); S.pts.clear(); setTool('select'); commit('Créer un symbole'); toast('Symbole créé. Il t’attend dans le panneau quand rien n’est sélectionné.');
}
function placeSymbol(id, p = toDoc({ x: vue.clientWidth / 2, y: vue.clientHeight / 2 })) {
  const d = symDef(id); if (!d) return; if (!usable('symbol', d)) return toast('Un symbole ne peut pas se contenir lui-même');
  const n = { ...base('symbol', d.name), ref: id, m: ID, over: {} }, b = symBox(n); n.m = mTrans(round(p.x - b.x - b.w / 2), round(p.y - b.y - b.h / 2)); addNode(n); S.sel = new Set([n.id]); setTool('select'); commit('Placer un symbole');
}
// Agrandit aussi contours, arrondis et effets, que transform() laisse tels quels
function scaleLook(n, s) {
  n.strokes?.forEach(q => { q.width *= s; q.dash = (q.dash || []).map(v => v * s); }); n.fx?.forEach(f => { f.blur *= s; if (f.dx !== undefined) { f.dx *= s; f.dy *= s; } });
  [...(n.fills || []), ...(n.strokes || [])].forEach(p => { if (p.type === 'pattern') { const t = patT(p); p.t = { x: t.x * s, y: t.y * s, s: t.s * s, a: t.a }; } });
  if (n.r) n.r *= s; n.subs?.forEach(q => q.pts.forEach(p => { if (p.r) p.r *= s; })); if (n.mask?.feather) n.mask.feather *= s; kids(n).forEach(c => scaleLook(c, s));
}
function detached(n) {
  const ns = freshAll(clone(expand(n))), s = Math.sqrt(Math.abs(n.m[0] * n.m[3] - n.m[1] * n.m[2])); ns.forEach(c => { if (Math.abs(s - 1) > 1e-6) scaleLook(c, s); transform(c, n.m); });
  const g = mkGroup(ns, n.name); Object.assign(g, { opacity: n.opacity, blend: n.blend, fx: n.fx, ...(n.mask ? { mask: n.mask } : {}), ...(n.hidden ? { hidden: true } : {}), ...(n.locked ? { locked: true } : {}) }); return g;
}
function detachSymbol() {
  const ns = need(n => n.type === 'symbol', 'Sélectionne une instance de symbole'); if (!ns.length) return; const ids = ns.map(n => { const g = detached(n); replaceNode(n.id, g); return g.id; });
  S.sel = new Set(ids); commit('Détacher du symbole');
}
function mapNodes(list, fn) { for (let i = 0; i < list.length; i++) { const r = fn(list[i]); if (r === null) { list.splice(i--, 1); continue; } list[i] = r; if (r.children) mapNodes(r.children, fn); } }
function deleteSymbol(id, keep = true) { // les instances restent, sous forme d'objets normaux
  allLists(doc).forEach(l => mapNodes(l, n => n.type === 'symbol' && n.ref === id ? (keep ? detached(n) : null) : n)); doc.symbols = doc.symbols.filter(s => s.id !== id);
}
const mainColor = ns => { const l = leaves(ns).flatMap(n => [...(n.fills || []), ...(n.strokes || [])]).find(p => p.type === 'solid' && isOn(p)); return l ? l.color : '#808080'; };
function deletePattern(id) { // les objets prennent la couleur principale du motif
  const c = mainColor(patNodes(id)), fix = p => { if (p.type === 'pattern' && p.ref === id) { p.type = 'solid'; p.color = c; } };
  allLists(doc).forEach(l => eachNode(n => [...(n.fills || []), ...(n.strokes || [])].forEach(fix), l)); [S.fill, S.stroke].forEach(fix); doc.patterns = doc.patterns.filter(s => s.id !== id);
}

// ---------- Modifier un maître ----------
let viewBack = null;
function putBack() { // range le maître et rend la page
  const E = doc.edit, d = E.kind === 'symbol' ? symDef(E.id) : patDef(E.id), empty = !doc.nodes.length, b = doc.boards[0];
  const v = E.vid && d && varOf(d, E.vid); if (v) v.nodes = doc.nodes; else if (d) { d.nodes = doc.nodes; if (E.kind === 'pattern') Object.assign(d, { x: b.x, y: b.y, w: b.w, h: b.h }); }
  doc.nodes = E.nodes; doc.boards = E.boards; doc.guides = E.guides; doc.sel = null; delete doc.edit;
  if (v && empty) { d.variants = d.variants.filter(q => q !== v); toast('Variante vide supprimée'); }
  else if (d && empty) { E.kind === 'symbol' ? deleteSymbol(E.id, false) : deletePattern(E.id); toast(E.kind === 'symbol' ? 'Symbole vide supprimé' : 'Motif vide supprimé'); }
  S.sel.clear(); S.pts.clear(); S.scope = null; S.maskEdit = null; S.quick = false; pen = null; return d;
}
function enterEdit(kind, id, vid = null) {
  endEdit?.(); if (doc.edit) putBack(); else viewBack = { ...S.view };
  const d = kind === 'symbol' ? symDef(id) : patDef(id); if (!d) return; const v = kind === 'symbol' && varOf(d, vid), src = v || d, bg = doc.boards[0].bg, b = kind === 'symbol' ? unionBox(src.nodes.map(bounds)) || { x: 0, y: 0, w: 200, h: 200 } : d;
  doc.edit = { kind, id, ...(v ? { vid: v.id } : {}), nodes: doc.nodes, boards: doc.boards, guides: doc.guides }; doc.nodes = src.nodes; src.nodes = []; doc.guides = []; doc.sel = null;
  doc.boards = [{ id: 'maitre', name: `${kind === 'symbol' ? 'Symbole' : 'Tuile'} « ${d.name} »${d.variants?.length ? `, ${varLabel(d, v || { id: null, vals: d.vals })}` : ''}`, x: b.x, y: b.y, w: b.w, h: b.h, bg }];
  S.sel.clear(); S.pts.clear(); S.scope = null; S.maskEdit = null; S.quick = false; setTool('select'); commit(kind === 'symbol' ? 'Ouvrir le symbole' : 'Ouvrir le motif'); fitEdit();
}
function fitEdit() { const b = doc.boards[0], p = doc.edit?.kind === 'pattern' ? 1 : .35; fitBox({ x: b.x - b.w * p, y: b.y - b.h * p, w: b.w * (1 + 2 * p), h: b.h * (1 + 2 * p) }); }
function exitEdit() {
  if (!doc.edit) return; endEdit?.(); if (pen) endPen(); const k = doc.edit.kind, d = putBack(); setTool('select'); commit(k === 'symbol' ? 'Terminer le symbole' : 'Terminer le motif');
  if (viewBack) { S.view = viewBack; viewBack = null; refresh(); } else fitAll(); return d;
}
// Supprimer le maître ouvert : on revient d'abord à la page normale (sinon elle resterait la tuile d'un motif disparu)
function leaveEditOf(id) {
  if (doc.edit?.id !== id) return; endEdit?.(); if (pen) endPen(); putBack(); setTool('select');
  if (viewBack) { S.view = viewBack; viewBack = null; } else fitAll();
}
const editBar = () => doc.edit ? [el('button', { class: 'btn plein', onclick: exitEdit }, doc.edit.kind === 'symbol' ? 'Terminer le symbole' : 'Terminer le motif')] : [];

// ---------- Motifs ----------
const patT = p => ({ x: 0, y: 0, s: 1, a: 0, ...p.t });
// Repère d'un motif. Les formes et les textes ont leur matrice ; un tracé a son ancre (p.o) : le motif ne glisse plus
// quand on déplace un point ou que le cadre de l'objet change. Sans ancre (ancien document), le coin du cadre.
const ownFrame = n => n.type === 'shape' || (n.type === 'text' && !n.onPath);
const patFrame = (p, n) => { if (p.o && !ownFrame(n)) return mTrans(p.o.x, p.o.y); const q = gradPts(p, n); return mul(q.M, mTrans(q.box.x, q.box.y)); };
const patMat = (p, n) => { const t = patT(p), k = t.k; return mul(patFrame(p, n), mul(mTrans(t.x, t.y), mul(mRot(t.a), k ? mul(mScale(t.s, t.s), [k[0], k[1], k[2], k[3], 0, 0]) : mScale(t.s, t.s)))); };
// Écrit la place voulue L (matrice du motif sur la page) dans p.t, relative au repère actuel
function setPatPlace(p, n, L) {
  if (!ownFrame(n)) p.o = { x: L[4], y: L[5] };
  const R = mul(inv(patFrame(p, n)), L), a = Math.atan2(R[1], R[0]) * 180 / Math.PI, s = Math.hypot(R[0], R[1]) || 1, K = mul(inv(mul(mRot(a), mScale(s, s))), [R[0], R[1], R[2], R[3], 0, 0]);
  const plain = Math.abs(K[0] - 1) + Math.abs(K[1]) + Math.abs(K[2]) + Math.abs(K[3] - 1) < 1e-7;
  p.t = { x: R[4], y: R[5], s, a, ...(plain ? {} : { k: [K[0], K[1], K[2], K[3]] }) };
}
// Donne une ancre aux motifs des tracés qui n'en ont pas, à la place qu'ils occupent : rien ne bouge à l'écran
function anchorPatterns(d = doc) {
  eachNode(n => { if (ownFrame(n)) return; for (const p of [...(n.fills || []), ...(n.strokes || [])]) if (p.type === 'pattern' && !p.o) { const q = gradPts(p, n); p.o = { x: q.box.x, y: q.box.y }; } }, allLists(d).flat().filter(Boolean));
}
const patLive = d => editing('pattern', d.id) ? { ...d, ...(({ x, y, w, h }) => ({ x, y, w, h }))(doc.boards[0]) } : d;
// Plus petite cellule qui se répète en grille, et la place des tuiles dedans
function cellOf(d) {
  const w = Math.max(.5, d.w + (d.gx || 0)), h = Math.max(.5, d.h + (d.gy || 0)), hy = Math.max(.5, d.h * .75 + (d.gy || 0));
  return d.layout === 'brick' ? { w, h: 2 * h, off: [[0, 0], [w / 2, h]] } : d.layout === 'column' ? { w: 2 * w, h, off: [[0, 0], [w, h / 2]] } : d.layout === 'hex' ? { w, h: 2 * hy, off: [[0, 0], [w / 2, hy]] } : { w, h, off: [[0, 0]] };
}
const inkBox = ns => { const b = unionBox(ns.filter(n => !n.hidden).map(bounds)); if (!b) return null; const p = Math.max(0, ...leaves(ns).flatMap(n => [...(n.strokes || []).map(strokeMax), ...(n.fx || []).map(f => 2 * f.blur + Math.abs(f.dx || 0) + Math.abs(f.dy || 0))])); return { x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p }; };
// Décalages de toutes les copies qui touchent la cellule : un dessin qui dépasse revient par l'autre bord
function copiesOf(d, ns) {
  const c = cellOf(d), b = inkBox(ns), o = []; if (!b) return o; const X = b.x - d.x, Y = b.y - d.y;
  for (const [ox, oy] of c.off) for (let j = Math.max(-12, Math.floor(-(Y + b.h + oy) / c.h)); j <= Math.min(12, Math.ceil((c.h - Y - oy) / c.h)); j++) for (let i = Math.max(-12, Math.floor(-(X + b.w + ox) / c.w)); i <= Math.min(12, Math.ceil((c.w - X - ox) / c.w)); i++) {
    const x = ox + i * c.w, y = oy + j * c.h; if (X + x < c.w && X + b.w + x > 0 && Y + y < c.h && Y + b.h + y > 0) o.push([x - d.x, y - d.y]);
  }
  return o.sort((a, b2) => a[1] - b2[1] || a[0] - b2[0]);
}
const tiles = new Map();
function patTile(ref, scale, op = 1) {
  const d0 = patDef(ref); if (!d0) return null; const d = patLive(d0), ns = patNodes(ref), c = cellOf(d);
  let s = 2 ** (Math.ceil(Math.log2(clamp(scale, .01, 200)) * 2) / 2); s = Math.min(s, 2048 / Math.max(c.w, c.h)); const W = Math.max(1, Math.round(c.w * s)), H = Math.max(1, Math.round(c.h * s));
  const js = JSON.stringify([ns, d.x, d.y, c]), key = [ref, W, H, op, js, js.includes('"@') ? JSON.stringify(doc.swatches) : '', js.includes('"symbol"') ? JSON.stringify(doc.symbols) : '', js.includes('"pattern"') ? JSON.stringify(doc.patterns) : ''].join('|');
  let t = tiles.get(key); if (t) { tiles.delete(key); tiles.set(key, t); return t; }
  t = inside(() => {
    const cv = newCanvas(W, H), x = cv.getContext('2d'), M = [W / c.w, 0, 0, H / c.h, 0, 0], iso = hasAdjust(ns);
    for (const [a, b] of copiesOf(d, ns)) { const T = mul(M, mTrans(a, b)); if (iso) { const q = newCanvas(W, H); drawDoc(q.getContext('2d'), T, { bg: false, nodes: ns, raw: true }); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(q, 0, 0); } else drawDoc(x, T, { bg: false, nodes: ns, raw: true }); }
    if (op >= 1) return { cv, c }; const o = newCanvas(W, H), y = o.getContext('2d'); y.globalAlpha = op; y.drawImage(cv, 0, 0); return { cv: o, c };
  }, null);
  if (!t) return null; if (bitmapIds({ nodes: ns }).every(i => bitmaps.get(i)?.canvas)) { tiles.set(key, t); if (tiles.size > 40) tiles.delete(tiles.keys().next().value); } return t;
}
function patPaint(ctx, p, n, back) {
  const T = ctx.getTransform(), M = mul(back, patMat(p, n)), s = Math.sqrt(Math.abs((T.a * T.d - T.b * T.c) * (M[0] * M[3] - M[1] * M[2]))), t = patTile(p.ref, s, p.opacity ?? 1); if (!t) return 'transparent';
  const q = ctx.createPattern(t.cv, 'repeat'); q.setTransform(new DOMMatrix(mul(M, mScale(t.c.w / t.cv.width, t.c.h / t.cv.height)))); return q;
}
// Un tracé pivoté emporte son motif. Les formes et les textes le font déjà par leur matrice.
// Le motif suit l'objet : déplacé, tourné, et agrandi avec lui ; « taille fixe » (p.fixe) : ses tuiles gardent leur taille.
function keepPattern(n, T) {
  const ps = [...(n.fills || []), ...(n.strokes || [])].filter(p => p.type === 'pattern'); if (!ps.length) return null;
  const a = Math.atan2(T[1], T[0]) * 180 / Math.PI, flip = T[0] * T[3] - T[1] * T[2] < 0;
  const L = ps.map(p => { const W = patMat(p, n), o = app(T, { x: W[4], y: W[5] });
    return { p, L: p.fixe ? mul(mTrans(o.x, o.y), mul(flip ? ID : mRot(a), [W[0], W[1], W[2], W[3], 0, 0])) : mul(T, W) }; });
  return () => L.forEach(({ p, L }) => setPatPlace(p, n, L));
}
// Aperçu répété autour de la tuile pendant sa modification
function drawTiling(ctx, k) {
  const d = patLive(patDef(doc.edit.id) || {}), b = doc.boards[0], c = cellOf(d), R = { x: b.x - 2 * b.w, y: b.y - 2 * b.h, w: 5 * b.w, h: 5 * b.h }, bg = b.bg ? col(b.bg) : cssVar('--panneau'), i0 = inkBox(doc.nodes); if (!i0) return;
  ctx.save(); ctx.fillStyle = bg; ctx.beginPath(); ctx.rect(R.x, R.y, R.w, R.h); ctx.fill(); ctx.clip();
  if (!hasAdjust(doc.nodes)) for (const [ox, oy] of c.off) for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const x = ox + i * c.w, y = oy + j * c.h; if ((x || y) && hitsBox({ ...i0, x: i0.x + x, y: i0.y + y }, R)) { ctx.save(); ctx.translate(x, y); doc.nodes.forEach(n => drawNode(ctx, n, k)); ctx.restore(); } }
  ctx.restore();
}
function veilTiling(ctx) { const b = doc.boards[0], q = new Path2D(); q.rect(b.x - 2 * b.w, b.y - 2 * b.h, 5 * b.w, 5 * b.h); q.rect(b.x, b.y, b.w, b.h); ctx.save(); ctx.globalAlpha = .5; ctx.fillStyle = b.bg ? col(b.bg) : cssVar('--panneau'); ctx.fill(q, 'evenodd'); ctx.restore(); }

const dotFill = c => [{ type: 'solid', color: c, opacity: 1, on: true }];
const shapeOf = (c, name, ...pts) => mkPath([{ closed: true, pts: pts.map(([x, y]) => P(x, y, 'c')) }], dotFill(c), [], name);
const MODELS = {
  pois: ['Pois', c => ({ w: 24, h: 24, layout: 'brick', gy: -12, nodes: [mkShape('ellipse', 7, 7, 10, 10, { fills: dotFill(c), name: 'Pois' })] })],
  raies: ['Rayures', c => ({ w: 16, h: 16, layout: 'grid', nodes: [mkShape('rect', 0, 0, 16, 6, { fills: dotFill(c), name: 'Rayure' })] })],
  damier: ['Damier', c => ({ w: 32, h: 32, layout: 'grid', nodes: [mkShape('rect', 0, 0, 16, 16, { fills: dotFill(c), name: 'Case' }), mkShape('rect', 16, 16, 16, 16, { fills: dotFill(c), name: 'Case' })] })],
  chevrons: ['Chevrons', c => ({ w: 32, h: 20, layout: 'grid', nodes: [shapeOf(c, 'Chevron', [0, 12], [16, 0], [32, 12], [32, 20], [16, 8], [0, 20])] })],
};
function addModel(k, c) { const [name, mk] = MODELS[k], list = doc.patterns ||= [], d = { id: uid(), name: list.some(p => p.name === name) ? nextName(list, name) : name, x: 0, y: 0, gx: 0, gy: 0, ...mk(c || '#1C3F8F') }; list.push(d); return d; }
function createPattern() {
  const ns = sels().filter(n => n.type !== 'adjust'), b = unionBox(ns.map(bounds)), list = doc.patterns ||= []; if (ns.length && !pathLinksOk(ns)) return toast('Sélectionne aussi le texte courbe et le tracé qui le porte');
  const box = b ? { x: 0, y: 0, w: Math.max(1, round(b.w)), h: Math.max(1, round(b.h)) } : { x: 0, y: 0, w: 120, h: 120 }, d = { id: uid(), name: nextName(list, 'Motif'), ...box, layout: 'grid', gx: 0, gy: 0, nodes: b ? freshAll(clone(ns)) : [] };
  if (b) d.nodes.forEach(n => transform(n, mTrans(-b.x, -b.y))); list.push(d); if (doc.edit && b && loops(d.nodes)) { list.pop(); return toast('Ce motif se contiendrait lui-même'); }
  S.fill = { type: 'pattern', ref: d.id, color: mainColor(d.nodes), opacity: 1, on: true }; enterEdit('pattern', d.id); toast('Dessine dans la tuile : les bords se raccordent tout seuls');
}

// Avec l'outil Dégradé, glisser déplace le motif sans l'objet
{
  const g = tools.gradient, G0 = { ...g };
  const ofPat = n => n?.fills?.findIndex(q => isOn(q) && q.type === 'pattern') ?? -1;
  g.down = function (e, p, s) {
    const h = hitAt(p, { deep: true, list: doc.nodes }), n = h && selected().includes(h) ? h : null, i = ofPat(n); if (i >= 0 && !n.fills.some(q => isOn(q) && isGrad(q))) { D = { pat: i, id: n.id, p0: p, t: patT(n.fills[i]) }; return; }
    if (h && !n && ofPat(h) >= 0) { setSel([h.id]); hint('Glisse pour déplacer le motif dans l’objet.'); return; } G0.down?.call(this, e, p, s);
  };
  g.move = function (e, p, s) {
    if (D?.pat === undefined) { G0.move?.call(this, e, p, s); return; } const n = nodeOf(D.id), f = n?.fills[D.pat]; if (!f) return; const I = inv(patFrame(f, n)), a = app(I, D.p0), b = app(I, p); f.t = { ...D.t, x: D.t.x + b.x - a.x, y: D.t.y + b.y - a.y }; D.did = true; hint(`${round(b.x - a.x, 1)} × ${round(b.y - a.y, 1)}`); refresh({ ui: false });
  };
  g.up = function (e, p, s) { if (D?.pat === undefined) { G0.up?.call(this, e, p, s); return; } const d = D; D = null; hint(); if (d.did) commit('Déplacer le motif'); else refresh(); };
}

// ---------- Commandes ----------
CMD.push(
  C('symbol', 'Créer un symbole', createSymbol, 'ctrl+shift+k'), C('symedit', 'Modifier le symbole', () => { const n = need(q => q.type === 'symbol', 'Sélectionne une instance de symbole')[0]; if (n) enterEdit('symbol', n.ref, n.var); }), C('symdetach', 'Détacher du symbole', detachSymbol),
  C('pattern', 'Créer un motif', createPattern), C('editdone', 'Terminer le symbole ou le motif', () => doc.edit ? exitEdit() : toast('Aucun symbole ni motif ouvert')),
);
scene.addEventListener('drop', e => { const id = e.dataTransfer.getData('text/x-symbole'); if (!id) return; const r = vue.getBoundingClientRect(); placeSymbol(id, toDoc({ x: e.clientX - r.left, y: e.clientY - r.top })); });

// ---------- Panneaux ----------
const vignettes = new Map();
function vignette(kind, d) {
  const ns = kind === 'symbol' ? symNodes(d.id) : patNodes(d.id), key = JSON.stringify([ns, d.layout, d.gx, d.gy, d.w, d.h, doc.swatches]) + (JSON.stringify(ns).includes('"symbol"') ? JSON.stringify(doc.symbols) : ''), old = vignettes.get(kind + d.id); if (old?.key === key) return old.c;
  const W = 88, H = 64, c = newCanvas(W, H), x = c.getContext('2d');
  if (kind === 'symbol') { const b = inkBox(ns); if (b) { const k = Math.min((W - 8) / b.w, (H - 8) / b.h); inside(() => drawDoc(x, [k, 0, 0, k, W / 2 - (b.x + b.w / 2) * k, H / 2 - (b.y + b.h / 2) * k], { bg: false, nodes: ns, raw: true })); } }
  else { const q = cellOf(patLive(d)), k = clamp(56 / Math.max(q.w, q.h), .05, 2), t = patTile(d.id, k); if (t) { const p = x.createPattern(t.cv, 'repeat'); p.setTransform(new DOMMatrix([q.w * k / t.cv.width, 0, 0, q.h * k / t.cv.height, 0, 0])); x.fillStyle = p; x.fillRect(0, 0, W, H); } }
  vignettes.set(kind + d.id, { key, c }); return c;
}
function defRow(kind, d) {
  const get = () => (kind === 'symbol' ? symDef : patDef)(d.id), uses = allLists(doc).reduce((a, l) => { eachNode(n => { if (kind === 'symbol' ? n.type === 'symbol' && n.ref === d.id : [...(n.fills || []), ...(n.strokes || [])].some(p => p.type === 'pattern' && p.ref === d.id)) a++; }, l); return a; }, 0);
  const v = el('button', { class: 'vignette', type: 'button', draggable: kind === 'symbol' ? 'true' : null, title: kind === 'symbol' ? 'Clique pour placer, ou glisse sur la page' : 'Utiliser pour les prochaines formes', 'aria-label': kind === 'symbol' ? `Placer ${d.name}` : `Utiliser ${d.name}`, onclick: () => { if (kind === 'symbol') placeSymbol(d.id); else { S.fill = { type: 'pattern', ref: d.id, color: mainColor(d.nodes), opacity: 1, on: true }; toast(`Les prochaines formes auront le motif « ${d.name} »`); refresh(); } } });
  v.append(vignette(kind, d)); v.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-symbole', d.id); e.dataTransfer.effectAllowed = 'copy'; });
  return el('div', { class: 'peinture' }, v, el('input', { class: 'texte', value: d.name, 'aria-label': 'Nom', title: `${uses} utilisation${uses > 1 ? 's' : ''}`, onchange: e => { get().name = e.target.value.trim() || d.name; commit('Renommer'); } }), ib('pencil', `Modifier ${d.name}`, () => enterEdit(kind, d.id)),
    ib('minus', `Supprimer ${d.name}`, () => { leaveEditOf(d.id); kind === 'symbol' ? deleteSymbol(d.id) : deletePattern(d.id); commit(kind === 'symbol' ? 'Supprimer un symbole' : 'Supprimer un motif'); if (uses) toast(kind === 'symbol' ? 'Symbole supprimé. Ses instances sont devenues des groupes.' : 'Motif supprimé. Les objets ont pris sa couleur principale.'); }));
}
function defPanels() {
  const p = doc.patterns || [];
  return [bloc('Motifs', ib('plus', 'Dessiner un nouveau motif', createPattern), S.fill?.type === 'pattern' && el('div', { class: 'rangee', style: 'margin-bottom:8px;gap:8px;align-items:center;flex-wrap:nowrap' }, el('span', { class: 'vide', style: 'flex:1' }, `Prochaines formes : motif « ${patDef(S.fill.ref)?.name || '?'} »`), el('button', { class: 'btn', type: 'button', onclick: () => { S.fill = { ...S.fill, type: 'solid', color: S.fill.color || '#2B5FB3' }; delete S.fill.ref; toast('Les prochaines formes seront sans motif'); refresh(); } }, 'Sans motif')), p.length ? p.map(d => defRow('pattern', d)) : el('p', { class: 'vide' }, 'Dessine une tuile avec le bouton +, ou choisis Motif dans la couleur d’un objet.'))];
}
const LAYOUTS = [['grid', 'Grille'], ['brick', 'Brique, lignes décalées'], ['column', 'Brique, colonnes décalées'], ['hex', 'Hexagone']];
function editPanel() { // à la place des plans de travail pendant la modification
  const E = doc.edit, d = E.kind === 'symbol' ? symDef(E.id) : patDef(E.id); if (!d) return bloc('Maître introuvable', null, ...editBar());
  if (E.kind === 'symbol') return bloc(`Symbole « ${d.name} »`, null, el('p', { class: 'vide' }, 'Toutes ses copies suivront tes changements. Échap ou Terminer pour revenir à la page.'), variantEditor(d), el('div', { class: 'grille', style: 'margin-top:8px' }, el('button', { class: 'btn plein large', onclick: exitEdit }, 'Terminer le symbole')));
  const b = doc.boards[0], sb = (k, v) => { doc.boards[0][k] = v; commit('Taille de la tuile', 'tu' + k); }, sd = (k, v) => { patDef(E.id)[k] = v; commit('Pavage', 'pv' + k); };
  return bloc(`Motif « ${d.name} »`, null, el('div', { class: 'grille' }, el('div', { class: 'large' }, pick('Pavage', d.layout, LAYOUTS, v => sd('layout', v))), num('L', b.w, v => sb('w', v), { min: 1, max: 4000, key: 'tw', title: 'Largeur de la tuile' }), num('H', b.h, v => sb('h', v), { min: 1, max: 4000, key: 'th', title: 'Hauteur de la tuile' }),
    num('Écart X', d.gx || 0, v => sd('gx', v), { min: -2000, max: 4000, key: 'gx' }), num('Écart Y', d.gy || 0, v => sd('gy', v), { min: -2000, max: 4000, key: 'gy' }), el('button', { class: 'btn large', onclick: () => { const q = unionBox(doc.nodes.map(bounds)); if (q) { Object.assign(doc.boards[0], { x: q.x, y: q.y, w: Math.max(1, q.w), h: Math.max(1, q.h) }); commit('Ajuster la tuile'); fitEdit(); } } }, 'Ajuster la tuile au dessin'), el('button', { class: 'btn plein large', onclick: exitEdit }, 'Terminer le motif')));
}
// Couleurs du maître, regroupées par valeur
function colorSlots(ns) {
  const m = new Map(), add = (c, k) => { if (c) { if (!m.has(c)) m.set(c, []); m.get(c).push(k); } };
  eachNode(n => { for (const k of ['fills', 'strokes', 'fx']) n[k]?.forEach((p, i) => { const s = `${okey(n)}.${k}.${i}`; if (isGrad(p)) p.stops.forEach((q, j) => add(q.c, `${s}.${j}`)); else if (k === 'fx' ? p.color : p.type === 'solid') add(p.color, s); }); }, ns.flatMap(function vis(n) { return n.hidden ? [] : [n.type === 'bool' ? { ...n, children: [] } : n.children ? { ...n, children: n.children.flatMap(vis) } : n]; })); return m;
}
function symbolBody(n) { // contenu de la carte « Symbole » des modificateurs
  const d = symDef(n.ref); if (!d) return el('p', { class: 'vide' }, 'Le maître de cette instance n’existe plus.');
  const ns = symNodes(n.ref, n.var), texts = []; eachNode(q => { if (q.type === 'text' && !q.hidden) texts.push(q); }, ns); const o = n.over || {}, set = (k, fn) => edit(k === 't' ? 'Texte de l’instance' : k === 'h' ? 'Calques de l’instance' : 'Couleur de l’instance', q => { q.over = { ...q.over, [k]: { ...q.over?.[k] } }; fn(q.over[k]); }, q => q.id === n.id), own = Object.keys(o.t || {}).length + Object.keys(o.c || {}).length + Object.keys(o.h || {}).length, cs = [...colorSlots(ns)];
  return el('div', { class: 'grille' },
    ...instanceVariants(n, set), el('button', { class: 'btn', onclick: () => enterEdit('symbol', n.ref, n.var) }, 'Modifier le symbole'), own > 0 ? el('button', { class: 'btn', onclick: () => edit('Revenir au symbole d’origine', q => { q.over = {}; }, q => q.id === n.id) }, 'Revenir à l’origine') : el('span'),
    doc.symbols.length > 1 && el('div', { class: 'large' }, pick('Remplacer par', n.ref, doc.symbols.filter(s => s.id === n.ref || usable('symbol', s)).map(s => [s.id, s.name]), v => edit('Remplacer le symbole', q => { const a = bounds(q); q.ref = v; q.name = symDef(v).name; q.over = {}; delete q.var; const b = bounds(q); transform(q, mTrans(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2)); }, q => q.id === n.id))),
    texts.map(t => { const k = okey(t); return el('label', { class: 'large surcharge' }, el('span', {}, t.name), el('textarea', { class: 'texte', rows: Math.min(4, (o.t?.[k] ?? t.text).split('\n').length), 'aria-label': `Texte : ${t.name}`, 'data-k': 'ov' + k, value: o.t?.[k] ?? t.text, onchange: e => set('t', z => { if (e.target.value === t.text) delete z[k]; else z[k] = e.target.value; }) })); }),
    cs.length > 0 && el('div', { class: 'large' }, el('p', { class: 'vide', style: 'margin-bottom:5px' }, 'Couleurs de cette copie'), el('div', { class: 'nuances' }, cs.map(([c, ks]) => { const cur = o.c?.[ks[0]] || c; return chip({ type: 'solid', color: cur, opacity: 1 }, `Changer ${col(cur)} dans cette copie`, a => { const px = { color: col(cur) }; openPicker(a, { list: () => nodeOf(n.id) ? [px] : [], done: () => set('c', z => ks.forEach(k => { z[k] = px.color; })), none: null }); }); }))));
}
// Partie « Motif » du sélecteur de couleur
function patternPicker({ list, apply, draw }) {
  const p = list()[0], t = patT(p), ps = (doc.patterns || []).filter(d => usable('pattern', d)), st = (k, v) => apply(q => { q.t = { ...patT(q), [k]: v }; }, 'Placer le motif'), known = patDef(p.ref);
  const none = el('button', { class: 'vignette sans-motif', type: 'button', title: 'Sans motif : revenir à la couleur unie', 'aria-label': 'Sans motif', onclick: () => { apply(q => { q.type = 'solid'; q.color ||= '#17242E'; }, 'Sans motif'); draw(); } }, el('span', {}, 'Sans motif'));
  return [ps.length ? el('div', { class: 'motifs' }, none, ps.map(d => { const b = el('button', { class: 'vignette', type: 'button', title: d.name, 'aria-label': d.name, 'aria-pressed': String(p.ref === d.id), onclick: () => { apply(q => { q.ref = d.id; }, 'Choisir un motif'); draw(); } }); const c = vignette('pattern', d), k = newCanvas(c.width, c.height); k.getContext('2d').drawImage(c, 0, 0); b.append(k); return b; })) : null,
    known && el('div', { class: 'grille' }, num('Échelle', t.s * 100, v => st('s', v / 100), { min: 1, max: 5000, step: 5, unit: ' %', key: 'ms' }), num('Angle', -t.a, v => st('a', -v), { min: -360, max: 360, unit: '°', key: 'ma' }), num('X', t.x, v => st('x', v), { key: 'mx' }), num('Y', t.y, v => st('y', v), { key: 'my' }), el('button', { class: 'btn large', type: 'button', onclick: () => { closePops(); enterEdit('pattern', p.ref); } }, 'Modifier ce motif'), el('label', { class: 'case large', title: 'Coché : les tuiles gardent leur taille quand tu agrandis l’objet, le motif se prolonge. Décoché : le motif grandit avec l’objet.' }, el('input', { type: 'checkbox', checked: !!p.fixe, onchange: e => { apply(q => { if (e.target.checked) q.fixe = true; else delete q.fixe; }, 'Taille du motif'); draw(); } }), 'Taille fixe quand l’objet change de taille'), el('button', { class: 'btn large', type: 'button', title: 'Transforme le motif en vraies formes, découpées par l’objet : il ne bougera plus quand tu modifies ou déplaces la forme', onclick: () => { closePops(); applyPattern(); } }, 'Appliquer le motif (le figer)')),
    el('div', {}, el('p', { class: 'vide', style: 'margin-bottom:5px' }, 'Ajouter un modèle'), el('div', { class: 'modeles' }, Object.entries(MODELS).map(([k, [l]]) => el('button', { class: 'btn', type: 'button', onclick: () => { const d = addModel(k, p.color); apply(q => { q.ref = d.id; }, 'Ajouter un motif'); draw(); } }, l))))];
}

// ---------- Appliquer un motif : le figer en formes ----------
// Le motif devient un masque d'écrêtage : les tuiles, en vrais objets, découpées par la forme de l'objet.
// Les autres remplissages et les contours restent dessous et dessus, à leur place ; opacité, fusion, effets et masque passent au groupe.
const hasPatFill = n => (n.fills || []).some(p => p.type === 'pattern' && isOn(p) && patDef(p.ref));
function patternTiles(n, p) {
  const d = patLive(patDef(p.ref)), ns = patNodes(p.ref), c = cellOf(d), M = patMat(p, n), Mi = inv(M), b = bounds(n), offs = copiesOf(d, ns); if (!b || !offs.length) return [];
  const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => app(Mi, { x, y }));
  const i0 = Math.floor(Math.min(...pts.map(q => q.x)) / c.w) - 1, i1 = Math.ceil(Math.max(...pts.map(q => q.x)) / c.w) + 1, j0 = Math.floor(Math.min(...pts.map(q => q.y)) / c.h) - 1, j1 = Math.ceil(Math.max(...pts.map(q => q.y)) / c.h) + 1;
  if ((i1 - i0) * (j1 - j0) * offs.length > 6000) return null; // beaucoup trop de tuiles
  const src = mkGroup(clone(ns), d.name), sb = bounds(src), out = [], jm = new Map(); if (!sb) return [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const [a, bb] of offs) {
    const T = mul(M, mTrans(i * c.w + a, j * c.h + bb)), q = [[sb.x, sb.y], [sb.x + sb.w, sb.y], [sb.x, sb.y + sb.h], [sb.x + sb.w, sb.y + sb.h]].map(([x, y]) => app(T, { x, y }));
    const xs = q.map(z => z.x), ys = q.map(z => z.y); if (!hitsBox({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }, b)) continue;
    const g = freshIds(clone(src), jm); g.name = d.name; transform(g, T); out.push(g);
  }
  return out;
}
function applyPattern(list = sels()) {
  const ns = list.filter(hasPatFill); if (!ns.length) { toast('Sélectionne un objet rempli par un motif'); return; }
  let done = 0, big = 0;
  for (const n of ns) {
    const q = locate(n.id); if (!q) continue; const parts = [], fills = n.fills, k = fills.findIndex(p => p.type === 'pattern' && isOn(p) && patDef(p.ref)), p = fills[k];
    const tiles = patternTiles(n, p); if (!tiles) { big++; continue; }
    const bare = o => { const c = freshIds(clone(n)); delete c.opacity; delete c.blend; delete c.fx; delete c.mask; return Object.assign(c, o); };
    const below = fills.slice(0, k), above = fills.slice(k + 1);
    if (below.some(isOn)) parts.push(bare({ fills: below, strokes: [], name: n.name + ' (fond)' }));
    const clipShape = bare({ fills: [], strokes: [], name: 'Forme de découpe' });
    const G = mkGroup([...tiles, clipShape], 'Motif « ' + (patDef(p.ref)?.name || 'motif') + ' »'); G.clip = true; if ((p.opacity ?? 1) < 1) G.opacity = p.opacity;
    parts.push(G);
    if (above.some(isOn) || (n.strokes || []).some(isOn)) parts.push(bare({ fills: above, name: n.name + ' (contour)' }));
    const W = mkGroup(parts, n.name + ' (motif appliqué)'); for (const k2 of ['opacity', 'blend', 'fx', 'mask', 'hidden', 'locked']) if (n[k2] !== undefined) W[k2] = clone(n[k2]);
    q.list.splice(q.i, 1, W); S.sel.delete(n.id); S.sel.add(W.id); done++;
  }
  if (done) commit('Appliquer le motif');
  toast(done ? `Motif appliqué : il fait maintenant partie du dessin et ne bougera plus.` + (big ? ` ${big} objet${big > 1 ? 's' : ''} ignoré${big > 1 ? 's' : ''} : motif trop petit pour sa taille (plus de 6000 tuiles).` : '')
    : 'Motif trop petit par rapport à l’objet (plus de 6000 tuiles) : agrandis l’échelle du motif avant de l’appliquer.');
}
