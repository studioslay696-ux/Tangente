// Commandes : menus, raccourcis et palette partagent cette liste.
'use strict';

const VEC = n => ['path', 'shape', 'bool'].includes(n.type);
const sels = () => selected().filter(n => !n.locked);
const need = (f, msg) => { const s = sels().filter(f); if (!s.length) toast(msg); return s; };

// Remplace un objet par un autre au même endroit de la pile
function replaceNode(id, ...by) { const q = locate(id); q.list.splice(q.i, 1, ...by); }
// Une forme (rectangle, polygone, étoile, ellipse) devient un tracé à ses vrais points, pour la Sélection directe :
// son arrondi passe sur chaque coin (p.r), qu'on peut ensuite régler coin par coin.
function shapeToPoints(n) {
  if (n.type !== 'shape' || n.locked) return false;
  const sc = Math.sqrt(Math.abs(n.m[0] * n.m[3] - n.m[1] * n.m[2])), r = n.kind !== 'ellipse' ? (n.r || 0) * sc : 0, subs = mapSubs(shapeSubs(n), n.m);
  subs.forEach(s => s.pts.forEach(p => { if (p.k === 'c') p.r = r; }));
  toPathNode(n); n.subs = subs; return true;
}
function shapesToPoints(list) { const done = list.filter(shapeToPoints); if (done.length) { commit(done.length > 1 ? 'Formes en tracés (points modifiables)' : 'Forme en tracé (points modifiables)'); toast('Forme convertie en tracé : ses points se choisissent un par un. Ctrl+Z pour revenir à la forme.'); } return done.length; }
function toPathNode(n) { // conversion explicite, sur place
  if (n.type === 'path') return n;
  const subs = geom(n);
  Object.assign(n, { type: 'path', subs, rule: n.rule || 'nonzero' });
  for (const k of ['kind', 'w', 'h', 'r', 'sides', 'inner', 'm', 'op', 'children']) delete n[k];
  return n;
}
// Retire les objets sélectionnés et renvoie-les avec le point d'insertion du plus haut
function lift(ns) {
  const top = locate(ns.at(-1).id), list = top.list, anchor = list.slice(top.i + 1).find(n => !ns.includes(n));
  ns.forEach(n => { const q = locate(n.id); q.list.splice(q.i, 1); });
  return { insert: n => list.splice(anchor ? list.indexOf(anchor) : list.length, 0, n) };
}
function group(clip = false) {
  const ns = sels(); if (!ns.length) return toast('Sélectionne des objets à grouper');
  if (clip && (ns.length < 2 || !VEC(ns.at(-1)))) return toast('Place une forme vectorielle au-dessus des objets à découper');
  const g = mkGroup([], clip ? 'Masque d’écrêtage' : 'Groupe'), at = lift(ns); g.children = ns; if (clip) g.clip = true;
  at.insert(g); S.sel = new Set([g.id]); commit(clip ? 'Masque d’écrêtage' : 'Grouper');
}
// ---------- Boîtes ----------
// Comme les collections de Blender : des dossiers pour ranger les calques. Une boîte se plie, se masque et se
// verrouille d'un coup, mais un clic sur le dessin vise toujours l'objet qu'elle contient, jamais la boîte entière.
// Une boîte vide reste en place.
const isBox = n => n?.type === 'group' && !!n.box;
const unbox = list => list.flatMap(n => isBox(n) ? unbox(n.children) : [n]);
function newBox() {
  const ns = sels(), names = []; eachNode(n => { if (isBox(n)) names.push(n); });
  const b = { ...mkGroup([], nextName(names, 'Boîte')), box: true };
  if (ns.length) { const at = lift(ns); b.children = ns; at.insert(b); } else doc.nodes.push(b);
  unfolded.add(b.id); S.scope = null; S.sel = new Set(ns.length ? ns.map(n => n.id) : [b.id]);
  commit(ns.length ? 'Ranger dans une boîte' : 'Nouvelle boîte'); toast(ns.length ? `Rangé dans « ${b.name} »` : `« ${b.name} » créée : glisse des calques dedans`);
}
function ungroup() {
  const gs = need(n => n.children, 'Sélectionne un groupe'); if (!gs.length) return;
  const ids = [];
  gs.forEach(g => {
    let out = g.children;
    if (g.type === 'group' && g.rep) out = repMats(g).flatMap((M, i) => g.children.map(c => { const k = i ? freshIds(clone(c)) : c; transform(k, M); return k; }));
    // symétrie vivante : un tracé dont un bout touche l'axe est soudé à son reflet (un seul point au raccord)
    if (g.type === 'group' && g.rep?.mode === 'mirror') { const n = g.children.length; out = out.filter((c, i) => { if (i < n) { const k = out[i + n]; if (c.type === 'path' && k?.type === 'path' && !c.lpe?.length && !k.lpe?.length) { const w = weldSubs([...c.subs, ...k.subs], .5); if (w.length < c.subs.length + k.subs.length) { c.subs = w; out[i + n] = null; } } } return !!c; }); }
    replaceNode(g.id, ...out); ids.push(...out.map(n => n.id));
  });
  S.sel = new Set(ids); commit('Dégrouper');
}
function boolean(op) {
  const one = sels();
  if (one.length === 1 && one[0].type === 'bool') { one[0].op = op; one[0].name = BOOL_NAMES[op]; commit(BOOL_NAMES[op]); return; }
  const ns = one.filter(VEC); if (ns.length < 2) return toast('Sélectionne au moins deux formes');
  const src = op === 'subtract' ? ns[0] : ns.at(-1), b = { ...base('bool', BOOL_NAMES[op]), op, rule: 'nonzero', fills: clone(src.fills), strokes: clone(src.strokes) };
  const at = lift(ns); b.children = ns; at.insert(b); S.sel = new Set([b.id]); commit(BOOL_NAMES[op]);
}
const BOOL_NAMES = { union: 'Union', subtract: 'Soustraction', intersect: 'Intersection', exclude: 'Exclusion' };
function flatten() {
  const ns = need(n => ['shape', 'bool'].includes(n.type), 'Sélectionne une forme dynamique ou un booléen'); if (!ns.length) return;
  ns.forEach(toPathNode); commit('Convertir en tracé');
}
function outlineStroke() {
  const ns = need(n => VEC(n) && n.strokes.some(s => isOn(s) && s.width > 0), 'Sélectionne un objet avec un contour'); if (!ns.length) return;
  const ids = [];
  ns.forEach(n => {
    const s = n.strokes.find(q => isOn(q) && q.width > 0); let U = null;
    if (brushOf(s) && !banded(s)) { const parts = brushNodes(n, s); n.strokes = n.strokes.filter(q => q !== s); const o = parts.length === 1 ? parts[0] : mkGroup(parts, n.name + ' (pinceau)'); if (!parts.length) return; if (n.fills.some(isOn) || n.strokes.some(isOn)) replaceNode(n.id, n, o); else replaceNode(n.id, o); ids.push(o.id); return; }
    if (banded(s)) U = toPaper(bandPath(geom(n), s)); else geom(n).forEach(sub => { const it = paperjsOffset.PaperOffset.offsetStroke(toPaperSub(sub), s.width / 2, { cap: s.cap === 'square' ? 'butt' : s.cap, join: s.join, insert: false }); U = U ? U.unite(it, { insert: false }) : it; });
    const { width, align, cap, join, dash, wp, brush, ...paintOnly } = clone(s), o = mkPath(fromPaper(U), [paintOnly], [], n.name + ' (contour)');
    n.strokes = n.strokes.filter(q => q !== s);
    if (n.fills.some(isOn)) replaceNode(n.id, n, o); else replaceNode(n.id, o);
    ids.push(o.id);
  });
  S.sel = new Set(ids); commit('Vectoriser le contour');
}
function offsetPath(d) {
  const ns = need(VEC, 'Sélectionne un tracé fermé'); if (!ns.length) return;
  const ids = [];
  ns.forEach(n => {
    const it = paperjsOffset.PaperOffset.offset(toPaper(geom(n), n.rule), d, { join: 'round', insert: false }), subs = fromPaper(it); if (!subs.length) return;
    const o = mkPath(subs, clone(n.fills), clone(n.strokes), n.name + ' (décalé)'); d > 0 ? replaceNode(n.id, o, n) : replaceNode(n.id, n, o); ids.push(o.id);
  });
  if (!ids.length) return toast('Décalage trop grand pour cette forme');
  S.sel = new Set(ids); commit('Décaler le tracé');
}
function simplify() {
  const ns = need(n => n.type === 'path', 'Sélectionne un tracé'); if (!ns.length) return;
  const count = () => ns.reduce((a, n) => a + n.subs.reduce((b, s) => b + s.pts.length, 0), 0), before = count();
  ns.forEach(n => {
    const b = bounds(n), tol = Math.max(b.w, b.h) / 300;
    n.subs = n.subs.flatMap(s => { if (s.pts.length < 4) return [s]; const p = toPaperSub(s); p.flatten(tol / 4); p.simplify(tol ** 2); const r = fromPaper(p); return r[0] && r[0].pts.length < s.pts.length ? r : [s]; });
  });
  S.pts.clear(); const after = count(); if (after === before) return toast('Ce tracé est déjà au plus simple');
  commit('Simplifier'); toast(`${before} points réduits à ${after}`);
}
function join() {
  const ns = need(n => n.type === 'path', 'Sélectionne un ou deux tracés ouverts'); if (!ns.length) return;
  const open = ns.flatMap(n => n.subs.filter(s => !s.closed && s.pts.length > 1).map(s => ({ n, s })));
  if (!open.length) return toast('Ces tracés sont déjà fermés');
  const fuse = s => { const a = s.pts[0], b = s.pts.at(-1); if (dist(a, b) < .5 && s.pts.length > 2) { a.ix = b.ix; a.iy = b.iy; s.pts.pop(); } s.closed = true; };
  if (open.length === 1) fuse(open[0].s);
  else {
    const [A, B] = open, a = A.s, b = B.s, ends = [[a.pts.at(-1), b.pts[0], 0, 0], [a.pts.at(-1), b.pts.at(-1), 0, 1], [a.pts[0], b.pts[0], 1, 0], [a.pts[0], b.pts.at(-1), 1, 1]].sort((p, q) => dist(p[0], p[1]) - dist(q[0], q[1]))[0];
    const after = beforeJoin(A.n, B.n, ends[2] ? { closed: false, pts: [...a.pts].reverse().map(p => ({ ...p, ix: p.ox, iy: p.oy, ox: p.ix, oy: p.iy })) } : a, ends[3] ? { closed: false, pts: [...b.pts].reverse().map(p => ({ ...p, ix: p.ox, iy: p.oy, ox: p.ix, oy: p.iy })) } : b, ends[2], ends[3]);
    if (ends[2]) reverseSub(a); if (ends[3]) reverseSub(b);
    const l = a.pts.at(-1), f = b.pts[0]; if (dist(l, f) < .5) { l.ox = f.ox; l.oy = f.oy; l.k = 'c'; b.pts.shift(); }
    after?.(); a.pts.push(...b.pts); B.n.subs = B.n.subs.filter(s => s !== b); if (!B.n.subs.length) { replaceNode(B.n.id); S.sel.delete(B.n.id); }
  }
  S.pts.clear(); commit('Joindre');
}
const ptsSel = () => [...S.pts].map(ptOf).filter(Boolean);
function setKinds(k) { const q = ptsSel(); if (!q.length) return toast('Sélectionne des points avec la sélection directe'); q.forEach(o => setKind(o.sub, o.i, k)); commit('Type de point'); }
function average(axis) {
  const q = ptsSel(); if (q.length < 2) return toast('Sélectionne au moins deux points');
  for (const a of axis) { const m = q.reduce((s, o) => s + o.p[a], 0) / q.length; q.forEach(o => { o.p[a] = m; }); }
  commit('Aligner les points');
}
// Subdiviser comme dans Blender : des coupes régulières (même longueur) sur les segments entre les points choisis.
// Un seul point choisi : ses deux segments voisins. Coupes et lissage se règlent encore juste après (sans nouvel état).
let subdivLast = null; // { h: état d'historique créé, before: [[id, subs]], pts: points choisis au départ }
const ptsKey = () => [...S.pts].sort().join(), subdivLive = () => subdivLast && subdivLast.h === hist.cur && subdivLast.out === ptsKey(); // le réglage ne vaut que tant que rien d'autre n'a changé
function subdivide(again = false) {
  S.subCuts ??= 1; S.subSmooth ??= 0;
  if (again && subdivLive()) { subdivLast.before.forEach(([id, subs]) => { const n = nodeOf(id); if (n) n.subs = clone(subs); }); S.pts = new Set(subdivLast.pts); }
  else { again = false; subdivLast = null; }
  const q = ptsSel(); if (!q.length) return toast('Choisis des points avec la sélection directe');
  const groups = new Map(); q.forEach(o => { const k = o.node.id + '|' + o.si; if (!groups.has(k)) groups.set(k, { o, set: new Set() }); groups.get(k).set.add(o.i); });
  const work = []; // [sub, segments]
  groups.forEach(({ o, set }) => { const s = o.sub, n = s.pts.length, segs = []; for (let i = 0; i < segCount(s); i++) if (set.has(i) && set.has((i + 1) % n)) segs.push(i); work.push({ o, s, set, segs }); });
  // aucun segment entre deux points choisis : un coin (deux voisins) se biseaute, un bout de ligne coupe son segment
  let bevel = false;
  if (!work.some(w => w.segs.length)) work.forEach(w => { const s = w.s, n = s.pts.length; w.bev = []; w.set.forEach(i => { if (n > 2 && (s.closed || (i > 0 && i < n - 1))) { w.bev.push(i); bevel = true; } else [i, s.closed ? (i - 1 + n) % n : i - 1].forEach(j => { if (j >= 0 && j < segCount(s) && !w.segs.includes(j)) w.segs.push(j); }); }); });
  if (bevel) work.forEach(w => w.bev?.forEach(i => { w.s.pts[i]._v = 1; }));
  if (!bevel && !work.some(w => w.segs.length)) return toast('Pas de segment à couper ici');
  const before = [...new Set(work.map(w => w.o.node))].map(n => [n.id, clone(n.subs)]), start = [...S.pts];
  const cuts = clamp(Math.round(S.subCuts), 1, 64), sm = clamp(S.subSmooth, 0, 100) / 100;
  work.forEach(({ s, set, segs }) => {
    set.forEach(i => { s.pts[i]._on = 1; });
    segs.sort((a, b) => b - a).forEach(i => {
      const N = s.pts.length, a = s.pts[i], b = s.pts[(i + 1) % N], c = seg(s, i), line = isLine(c);
      // lissage : sur un segment droit, les nouveaux points suivent une courbe qui prolonge les segments voisins
      const pv = s.pts[s.closed ? (i - 1 + N) % N : i - 1], nx = s.pts[s.closed ? (i + 2) % N : i + 2];
      const ta = pv && pv !== b ? { x: (b.x - pv.x) / 2, y: (b.y - pv.y) / 2 } : { x: b.x - a.x, y: b.y - a.y };
      const tb = nx && nx !== a ? { x: (nx.x - a.x) / 2, y: (nx.y - a.y) / 2 } : { x: b.x - a.x, y: b.y - a.y };
      const herm = t => { const t2 = t * t, t3 = t2 * t, h1 = 2 * t3 - 3 * t2 + 1, h2 = t3 - 2 * t2 + t, h3 = -2 * t3 + 3 * t2, h4 = t3 - t2; return { x: h1 * a.x + h2 * ta.x + h3 * b.x + h4 * tb.x, y: h1 * a.y + h2 * ta.y + h3 * b.y + h4 * tb.y }; };
      let idx = i; const made = [];
      for (let j = 1; j <= cuts; j++) { const r = seg(s, idx); idx = insertPoint(s, idx, bezTimeAt(r, bezLen(r) / (cuts + 2 - j))); s.pts[idx]._new = 1; made.push(s.pts[idx]); }
      if (line && sm > 0) made.forEach((p, j) => { const h = herm((j + 1) / (cuts + 1)); p.x += (h.x - p.x) * sm; p.y += (h.y - p.y) * sm; p.k = 'u'; });
    });
    for (let V; (V = s.pts.find(p => p._v));) bevelPoint(s, V, cuts, sm, S.subSize ?? 20);
    autoSmooth(s);
  });
  S.pts = new Set(); work.forEach(({ o, s }) => s.pts.forEach((p, i) => { if (p._on || p._new) S.pts.add(pid(o.node, o.si, i)); delete p._on; delete p._new; }));
  const lab = bevel ? 'Biseauter le coin' : cuts > 1 ? `Subdiviser (${cuts} coupes)` : 'Subdiviser';
  if (again) { subdivLast.out = ptsKey(); hist.nodes[hist.cur].doc = clone(doc); hist.nodes[hist.cur].thumb = null; hist.nodes[hist.cur].label = lab; saveSoon(); refresh(); return; }
  commit(lab); subdivLast = { h: hist.cur, before, pts: start, out: ptsKey() };
}
// Biseau de sommet : le coin V laisse place à cuts segments, de Ps (à « taille » px avant) à Pe (après) ;
// lissage 0 = coupe droite, 100 = arrondi qui suit le coin. Les segments voisins gardent leur courbe.
function bevelPoint(s, V, cuts, sm, size) {
  delete V._v; let i = s.pts.indexOf(V), n = s.pts.length;
  const cB = seg(s, i), lB = bezLen(cB), cA = seg(s, (i - 1 + n) % n), lA = bezLen(cA), w = Math.max(.01, Math.min(size, lA * .499, lB * .499));
  if (lA < .02 || lB < .02) return;
  insertPoint(s, i, bezTimeAt(cB, w)); i = s.pts.indexOf(V); n = s.pts.length;
  insertPoint(s, (i - 1 + n) % n, bezTimeAt(cA, lA - w)); i = s.pts.indexOf(V); n = s.pts.length;
  const ps = s.pts[(i - 1 + n) % n], pe = s.pts[(i + 1) % n], mids = [];
  for (let j = 1; j < cuts; j++) {
    const t = j / cuts, u = 1 - t, l = mid(ps, pe, t), q = { x: u * u * ps.x + 2 * u * t * V.x + t * t * pe.x, y: u * u * ps.y + 2 * u * t * V.y + t * t * pe.y };
    mids.push(P(l.x + (q.x - l.x) * sm, l.y + (q.y - l.y) * sm));
  }
  ps.ox = ps.oy = pe.ix = pe.iy = 0; ps.k = pe.k = 'c'; [ps, pe, ...mids].forEach(p => { p._new = 1; });
  s.pts.splice(s.pts.indexOf(V), 1, ...mids);
}
// Supprimer les segments dont les deux bouts sont choisis : la forme s'ouvre là (ou se coupe en morceaux), les points restent
function deleteSegments() {
  let done = 0;
  for (const n of editable()) {
    const subs = [];
    n.subs.forEach((s, si) => {
      const m = s.pts.length, on = i => S.pts.has(pid(n, si, i)), cut = new Set();
      for (let i = 0; i < (s.closed ? m : m - 1); i++) if (on(i) && on((i + 1) % m) && m > 1) cut.add(i);
      if (!cut.size) { subs.push(s); return; }
      done += cut.size; const runs = []; let run = [];
      const start = s.closed ? ([...cut][0] + 1) % m : 0;
      for (let j = 0; j < m; j++) { const i = (start + j) % m; run.push({ ...s.pts[i] }); if (cut.has(i)) { runs.push(run); run = []; } }
      if (run.length) runs.push(run);
      runs.filter(r => r.length > 1).forEach(r => { Object.assign(r[0], { ix: 0, iy: 0 }); Object.assign(r.at(-1), { ox: 0, oy: 0 }); subs.push({ closed: false, pts: r }); });
    });
    if (done) { n.subs = subs; if (!subs.length) { replaceNode(n.id); S.sel.delete(n.id); } }
  }
  if (!done) { toast('Choisis les deux points de chaque côté du segment à retirer (Sélection directe, A)'); return; }
  S.pts.clear(); commit(done > 1 ? 'Supprimer des segments' : 'Supprimer le segment');
}
function removeSel() {
  const qp = S.pts.size ? ptsSel() : [];
  if (qp.length) {
    const q = qp.sort((a, b) => b.i - a.i); q.forEach(o => removePoint(o.sub, o.i)); S.pts.clear();
    new Set(q.map(o => o.node)).forEach(n => { n.subs = n.subs.filter(s => s.pts.length > 1); if (!n.subs.length) { replaceNode(n.id); S.sel.delete(n.id); } });
    pen = null; commit('Supprimer des points'); return;
  }
  // une zone de pixels sélectionnée n'est effacée que depuis un outil rouge : avec la Sélection, Suppr retire le calque
  if ((tools[S.tool]?.px || tools[S.tool]?.pix || S.quick || !S.sel.size) && clearPixels()) return;
  const ns = sels(); if (!ns.length) return toast(selected().length ? 'Ce calque est verrouillé' : 'Rien à supprimer');
  ns.forEach(n => locate(n.id) && replaceNode(n.id)); prune(); S.sel.clear(); commit('Supprimer');
}
function prune(list = doc.nodes) { for (let i = list.length - 1; i >= 0; i--) if (list[i].children) { prune(list[i].children); if (!list[i].children.length && !list[i].box) { if (S.scope === list[i].id) S.scope = null; list.splice(i, 1); } } }
let clip = [], clipDefs = null, clipStamp = 0; // les symboles et motifs copiés suivent dans un autre document
// Sélection directe avec une partie des points choisis : on copie seulement les segments entre ces points (des tracés ouverts)
function pointsClip() {
  if (S.tool !== 'direct' || !S.pts.size) return null; const out = [];
  for (const n of editable()) n.subs.forEach((s, si) => {
    const k = s.pts.map((_, i) => S.pts.has(pid(n, si, i))), m = s.pts.length; if (!k.some(Boolean) || k.every(Boolean)) return;
    let start = k.findIndex((v, i) => v && !k[(i - 1 + m) % m]); if (!s.closed) start = 0;
    let run = [];
    const flush = () => { if (run.length > 1) { const pts = run.map(p => ({ ...p })); pts[0] = { ...pts[0], ix: 0, iy: 0 }; pts.at(-1).ox = pts.at(-1).oy = 0; out.push(mkPath([{ closed: false, pts }], [], clone(n.strokes?.length ? n.strokes : [newStroke()]), n.name + ' (extrait)')); } run = []; };
    for (let j = 0; j < (s.closed ? m : m); j++) { const i = (start + j) % m; if (k[i]) run.push(s.pts[i]); else flush(); }
    flush();
  });
  return out.length ? out : null;
}
function copy() { const part = pointsClip(), s = part || selected(); if (!s.length) return false; clip = clone(s); clipStamp = Date.now(); clipDefs = clone({ symbols: doc.symbols || [], patterns: doc.patterns || [], brushes: doc.brushes || [] }); if (doc.edit) for (const k of ['symbols', 'patterns']) clipDefs[k] = clipDefs[k].filter(d => d.id !== doc.edit.id); return true; }
function paste(inPlace) {
  if (!clip.length) return; const c = freshAll(clone(clip));
  for (const k of ['symbols', 'patterns', 'brushes']) (clipDefs?.[k] || []).forEach(d => { if (JSON.stringify(c).includes(d.id) || clipDefs.symbols.concat(clipDefs.patterns).some(o => o !== d && JSON.stringify([o.nodes, o.variants]).includes(d.id))) { doc[k] ||= []; if (!doc[k].some(o => o.id === d.id)) doc[k].push(clone(d)); } });
  if (loops(c)) return toast('Un symbole ou un motif ne peut pas se contenir lui-même');
  if (!inPlace) c.forEach(n => transform(n, mTrans(16, 16))); if (!inPlace) clip = clone(c);
  scopeList().push(...c); S.sel = new Set(c.map(n => n.id)); S.pts.clear(); commit('Coller');
}
let lastDup = null;
function duplicateSel(dx = 16, dy = 16, save = true) {
  const ids = [], jm = new Map();
  sels().forEach(n => { const q = locate(n.id), c = freshIds(clone(n), jm); transform(c, mTrans(dx, dy)); q.list.splice(q.i + 1, 0, c); ids.push(c.id); });
  if (!ids.length) return; S.sel = new Set(ids); if (save) commit('Dupliquer');
}
function arrange(dir) {
  const ns = sels(); if (!ns.length) return;
  (dir > 0 ? [...ns].reverse() : ns).forEach(n => {
    const q = locate(n.id), max = q.list.length - 1, to = Math.abs(dir) === 2 ? (dir > 0 ? max : 0) : clamp(q.i + dir, 0, max);
    q.list.splice(q.i, 1); q.list.splice(to, 0, n);
  });
  commit(dir > 0 ? 'Avancer' : 'Reculer');
}
// Alignement : sur la sélection, ou sur le plan de travail si un seul objet est choisi
function align(axis, t) {
  const ns = sels().filter(n => bounds(n)); if (!ns.length) return toast('Sélectionne des objets à aligner');
  const D1 = axis === 'x' ? 'w' : 'h', all = unionBox(ns.map(bounds));
  const c = { x: all.x + all.w / 2, y: all.y + all.h / 2 }, ref = ns.length > 1 ? all : (doc.boards.find(b => inBox(b, c)) || doc.boards[0]);
  ns.forEach(n => { const b = bounds(n), d = ref[axis] + ref[D1] * t - (b[axis] + b[D1] * t); transform(n, axis === 'x' ? mTrans(d, 0) : mTrans(0, d)); });
  commit('Aligner');
}
function distribute(axis) {
  const D1 = axis === 'x' ? 'w' : 'h', q = sels().map(n => ({ n, b: bounds(n) })).filter(o => o.b).sort((a, b) => a.b[axis] - b.b[axis]);
  if (q.length < 3) return toast('Sélectionne au moins trois objets');
  const a = q[0].b, z = q.at(-1).b, gap = (z[axis] + z[D1] - a[axis] - q.reduce((s, o) => s + o.b[D1], 0)) / (q.length - 1); let at = a[axis];
  q.forEach(o => { const d = at - o.b[axis]; transform(o.n, axis === 'x' ? mTrans(d, 0) : mTrans(0, d)); at += o.b[D1] + gap; }); commit('Répartir');
}
function rotateSel(a) {
  const ns = sels(), f = unionBox(ns.map(bounds)); if (!f) return toast('Sélectionne ce que tu veux faire pivoter');
  const c = { x: f.x + f.w / 2, y: f.y + f.h / 2 }; ns.forEach(n => transform(n, mRot(a, c))); commit('Pivoter');
}
function flip(axis) {
  const f = unionBox(sels().map(bounds)); if (!f) return; const c = { x: f.x + f.w / 2, y: f.y + f.h / 2 };
  sels().forEach(n => transform(n, axis === 'x' ? mScale(-1, 1, c) : mScale(1, -1, c))); commit('Symétrie');
}
function repeat(mode) {
  let ns = sels().filter(n => n.type !== 'adjust'); if (!ns.length) return toast('Sélectionne un objet à répéter');
  let g = ns.length === 1 && ns[0].type === 'group' && !ns[0].clip ? ns[0] : null;
  if (!g) { g = mkGroup([], ''); const at = lift(ns); g.children = ns; at.insert(g); }
  delete g.rep; const b = bounds(g), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  g.rep = mode === 'radial' ? { mode, n: 8, cx, cy: b.y + b.h * 1.5 } : mode === 'mirror' ? { mode, angle: 90, cx: b.x + b.w * 1.1, cy } : { mode, n: 4, rows: 3, dx: b.w * 1.2, dy: b.h * 1.2, stagger: false, cx, cy };
  g.name = { radial: 'Répétition radiale', mirror: 'Symétrie vivante', grid: 'Répétition en grille' }[mode]; S.sel = new Set([g.id]); setTool('select'); commit(g.name);
}
function textOnPath() {
  const s = sels(), t = s.find(n => n.type === 'text'), p = s.find(VEC);
  if (t?.onPath && !p) { const b = textBounds(t); if (b) t.m = mTrans(b.x, b.y + b.h); t.onPath = null; commit('Détacher du tracé'); return; }
  if (!t || !p) return toast('Sélectionne un texte et un tracé'); t.onPath = p.id; t.po = t.align === 'center' ? 50 : 0; t.flip = false; S.sel = new Set([t.id]); commit('Texte sur tracé');
}
function addAdjust() { const n = { ...base('adjust', 'Réglage'), adj: { ...ADJ0 } }, s = sels().at(-1), q = s && locate(s.id); q ? q.list.splice(q.i + 1, 0, n) : addNode(n); if (doc.sel) { giveMask(n); doc.sel = null; } S.sel = new Set([n.id]); commit('Calque de réglage'); }
function rasterize() {
  const ns = sels().filter(n => n.type !== 'adjust'); if (!ns.length) return toast('Sélectionne des objets à pixelliser');
  const pad = Math.max(2, ...leaves(ns.flatMap(n => n.type === 'symbol' ? expand(n) : [n])).flatMap(n => [...(n.strokes || []).map(s => strokeMax(s) * 2), ...(n.fx || []).map(f => 2 * f.blur + Math.abs(f.dx || 0) + Math.abs(f.dy || 0))])), b0 = unionBox(ns.map(bounds));
  const b = { x: Math.floor(b0.x - pad), y: Math.floor(b0.y - pad), w: Math.ceil(b0.w + 2 * pad), h: Math.ceil(b0.h + 2 * pad) }, k = Math.min(2, 4096 / Math.max(b.w, b.h)), c = document.createElement('canvas');
  c.width = Math.round(b.w * k); c.height = Math.round(b.h * k); drawDoc(c.getContext('2d'), [k, 0, 0, k, -b.x * k, -b.y * k], { bg: false, nodes: ns });
  const n = mkPixel(addBitmap(c), b.w, b.h, mTrans(b.x, b.y), ns.length === 1 ? ns[0].name : 'Pixellisé'), at = lift(ns); at.insert(n); S.sel = new Set([n.id]); commit('Pixelliser');
}
function nudge(dx, dy) {
  if (S.pts.size) { ptsSel().forEach(o => { o.p.x += dx; o.p.y += dy; }); editable().forEach(n => n.subs.forEach(autoSmooth)); commit('Déplacer des points', 'nudge'); return; }
  const s = sels(); if (!s.length) return; s.forEach(n => transform(n, mTrans(dx, dy))); commit('Déplacer', 'nudge');
}
function selectSame(what) {
  const s = selected()[0]; if (!s?.fills) return toast('Sélectionne un objet de référence'); const k = n => JSON.stringify((n[what] || []).filter(isOn).map(f => f.type === 'solid' ? col(f.color) : f.type === 'pattern' ? f.ref : f.stops)), r = k(s);
  setSel(leaves(doc.nodes).filter(n => n.fills && !n.locked && k(n) === r).map(n => n.id));
}
const ask = (label, val, fn) => { const d = $('#demande'); d.querySelector('label span').textContent = label; const i = d.querySelector('input'); i.value = val; d.onclose = () => { if (d.returnValue === 'ok') { const v = calc(i.value, val); if (v !== null) fn(v); } }; d.returnValue = ''; d.showModal(); i.select(); };

const C = (id, label, run, key = '') => ({ id, label, run, key });
const CMD = [
  C('new', 'Nouveau document', () => $('#nouveau').showModal()),
  C('open', 'Ouvrir un document…', () => $('#fichier').click(), 'ctrl+o'), C('import', 'Importer (Tangente, images, SVG, PSD, pliage, polices)…', () => $('#importer').click(), 'ctrl+shift+i'),
  C('prev', 'Rouvrir le document précédent', () => reopenPrevious()),
  C('save', 'Enregistrer le fichier', () => saveFile(), 'ctrl+s'), C('compact', 'Alléger le stockage…', () => compactStorage()),
  C('export', 'Exporter…', () => openExport(), 'ctrl+shift+e'),
  C('print', 'Imprimer ou PDF…', () => printPdf(), 'ctrl+p'),
  C('undo', 'Annuler', undo, 'ctrl+z'), C('redo', 'Rétablir', redo, 'ctrl+shift+z'),
  C('cut', 'Couper', () => { if (!document.execCommand('cut') && copy()) removeSel(); }, 'ctrl+x'), C('copy', 'Copier', () => { if (!document.execCommand('copy')) copy(); }, 'ctrl+c'),
  C('paste', 'Coller', () => paste(), 'ctrl+v'), C('pastein', 'Coller sur place', () => paste(true), 'ctrl+shift+v'),
  C('dup', 'Dupliquer', () => duplicateSel(), 'ctrl+d'), C('del', 'Supprimer', removeSel, 'delete'),
  C('all', 'Tout sélectionner', () => { if (S.tool === 'direct' && editable().length) { editable().forEach(n => n.subs.forEach((s, si) => s.pts.forEach((_, i) => S.pts.add(pid(n, si, i))))); refresh(); } else setSel(scopeList().filter(n => !n.locked && !n.hidden).map(n => n.id)); }, 'ctrl+a'),
  C('samefill', 'Sélectionner le même remplissage', () => selectSame('fills')), C('samestroke', 'Sélectionner le même contour', () => selectSame('strokes')),
  C('group', 'Grouper', () => group(), 'ctrl+g'), C('ungroup', 'Dégrouper', ungroup, 'ctrl+shift+g'), C('box', 'Nouvelle boîte (range la sélection)', newBox, 'ctrl+alt+g'), C('rename', 'Renommer le calque', () => { const n = selected()[0]; if (!n) return toast('Sélectionne un calque à renommer'); for (let p = locate(n.id)?.parent; p; p = locate(p.id)?.parent) unfolded.add(p.id); renderLayers(); rename(n); }, 'f2'),
  C('clip', 'Créer un masque d’écrêtage', () => group(true), 'ctrl+7'),
  C('front', 'Premier plan', () => arrange(2), 'ctrl+shift+]'), C('fwd', 'Avancer', () => arrange(1), 'ctrl+]'), C('bwd', 'Reculer', () => arrange(-1), 'ctrl+['), C('back', 'Arrière-plan', () => arrange(-2), 'ctrl+shift+['),
  C('union', 'Union', () => boolean('union')), C('subtract', 'Soustraction', () => boolean('subtract')), C('intersect', 'Intersection', () => boolean('intersect')), C('exclude', 'Exclusion', () => boolean('exclude')),
  C('flatten', 'Convertir en tracé', flatten), C('outline', 'Vectoriser le contour', outlineStroke), C('offset', 'Décaler le tracé…', () => ask('Distance (négative vers l’intérieur)', 10, offsetPath)),
  C('simplify', 'Simplifier', simplify), C('subdivide', 'Subdiviser les points choisis', () => subdivide()), C('delseg', 'Supprimer le segment entre les points choisis (Maj+Suppr)', deleteSegments), C('unjoin', 'Détacher les lignes reliées', () => unjoinSel()), C('join', 'Joindre', join, 'ctrl+j'),
  C('reverse', 'Inverser le sens', () => { const n = need(q => q.type === 'path', 'Sélectionne un tracé'); if (n.length) { n.forEach(q => { q.subs.forEach(reverseSub); flipStrokes(q); }); commit('Inverser le sens'); } }),
  C('rotr', 'Pivoter de 90° à droite', () => rotateSel(90), 'ctrl+alt+r'), C('rotl', 'Pivoter de 90° à gauche', () => rotateSel(-90), 'ctrl+alt+l'),
  C('fliph', 'Symétrie horizontale', () => flip('x')), C('flipv', 'Symétrie verticale', () => flip('y')),
  C('radial', 'Répétition radiale', () => repeat('radial')), C('mirror', 'Symétrie vivante (axe déplaçable)', () => repeat('mirror'), 'ctrl+shift+m'), C('grid', 'Répétition en grille', () => repeat('grid')),
  C('textpath', 'Texte sur tracé (ou détacher)', textOnPath),
  C('newpixel', 'Nouveau calque pixel', () => { const n = newPixelLayer(); S.sel = new Set([n.id]); commit('Nouveau calque pixel'); }, 'ctrl+shift+n'),
  C('adjust', 'Nouveau calque de réglage', addAdjust), C('raster', 'Pixelliser', rasterize),
  C('zoomin', 'Zoom avant', () => zoomAt(1.25), 'ctrl++'), C('zoomout', 'Zoom arrière', () => zoomAt(.8), 'ctrl+-'), C('fit', 'Voir tout', fitAll, 'ctrl+0'), C('z100', 'Taille réelle', () => zoomAt(1 / S.view.z), 'ctrl+1'),
  C('fitsel', 'Zoom sur la sélection', () => fitBox(unionBox(selected().map(bounds))), 'ctrl+2'),
  C('wire', 'Vue filaire', () => { S.outline = !S.outline; refresh(); }, 'ctrl+y'), C('snap', 'Magnétisme', () => { S.snap = !S.snap; toast(S.snap ? 'Magnétisme activé' : 'Magnétisme désactivé'); refresh(); }, 'ctrl+shift+;'),
  C('showgrid', 'Grille', () => toggleGrid(), "ctrl+'"),
  C('rulers', 'Règles', () => { S.rulers = !S.rulers; refresh(); }, 'ctrl+r'), C('noguides', 'Effacer les repères', () => { doc.guides = []; commit('Effacer les repères'); }),
  C('theme', 'Thème clair ou sombre', () => { const t = document.documentElement, d = t.dataset.theme === 'sombre' ? 'clair' : 'sombre'; t.dataset.theme = d; localStorage.setItem('tangente-theme', d); refresh(); }),
  C('hist', 'Afficher l’historique', () => { document.body.classList.toggle('sans-histo'); refresh(); }, 'ctrl+h'),
  C('palette', 'Chercher une commande…', () => openPalette(), 'ctrl+k'),
];
CMD.push(C('patapply', 'Appliquer le motif (le figer en formes)', () => applyPattern()), C('hide', 'Masquer la sélection', hideSel, 'h'), C('unhide', 'Tout réafficher', unhideAll, 'alt+h'));
const cmd = id => CMD.find(c => c.id === id);
// H masque ce qui est sélectionné (sans sélection, H reste la Main) ; Alt+H réaffiche tout ce qui a été masqué
function hideSel() {
  const ns = sels().filter(n => !n.hidden); if (!ns.length) { setTool('hand'); return; }
  ns.forEach(n => { n.hidden = true; }); S.sel = new Set(); S.pts.clear(); commit(ns.length > 1 ? `Masquer ${ns.length} objets` : 'Masquer');
}
function unhideAll() {
  let k = 0; eachNode(n => { if (n.hidden) { n.hidden = false; k++; } }, doc.nodes);
  if (!k) { toast('Rien de masqué'); return; } commit('Tout réafficher'); toast(k > 1 ? `${k} objets réaffichés` : '1 objet réaffiché');
}
const MENUS = {
  Fichier: ['new', 'open', 'prev', 'save', 'compact', '-', 'import', 'capture', 'material', '-', 'export', 'toboard', 'print', 'verify'],
  Édition: ['undo', 'redo', '-', 'cut', 'copy', 'paste', 'pastein', 'dup', 'del', '-', 'all', 'samefill', 'samestroke'],
  Objet: ['group', 'ungroup', 'clip', '-', 'symbol', 'symedit', 'symdetach', 'pattern', 'patapply', 'editdone', '-', 'brushart', 'brushpat', 'brushsca', '-', 'blend', 'contrast', '-', 'front', 'fwd', 'bwd', 'back', '-', 'rotr', 'rotl', 'fliph', 'flipv', '-', 'radial', 'mirror', 'grid', '-', 'textpath', 'outtext', 'outkeep', 'raster'],
  Tracé: ['union', 'subtract', 'intersect', 'exclude', '-', 'flatten', 'outline', 'offset', '-', 'simplify', 'join', 'unjoin', 'reverse', '-', 'lpeapply'],
  Calque: ['newpixel', 'adjust', 'box', 'rename', '-', 'hide', 'unhide', '-', 'mask', 'maskinv', 'masksel', 'maskapply', 'maskdel', '-', 'pcopy', 'pcut', 'vlayer'],
  Sélection: ['pall', 'pnone', 'pinv', '-', 'pgrow', 'pshrink', 'pfeather', 'psmooth', '-', 'player', 'pquick', 'ppath', '-', 'pclear', 'pclearout', 'pfill', 'pcopy', 'pcut', 'mask'],
  Affichage: ['zoomin', 'zoomout', 'fit', 'z100', 'fitsel', '-', 'wire', 'proof', 'gamut', 'snap', 'showgrid', 'rulers', 'noguides', '-', 'theme', 'hist', 'palette'],
};
const CONTEXT = ['cut', 'copy', 'paste', 'dup', 'del', '-', 'group', 'ungroup', 'clip', 'symbol', 'pattern', '-', 'front', 'back', '-', 'flatten', 'simplify', 'raster'];

// ---------- Clavier ----------
const typing = e => (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') || !!e.target.isContentEditable;
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (typing(e) && !(ctrl && ['s', 'k', 'o'].includes(k))) return;
  if (k === 'alt') e.preventDefault();
  if (k === ' ' && !/^(BUTTON|SUMMARY)$/.test(e.target.tagName)) { e.preventDefault(); if (!keys.space) { keys.space = true; if (!D) dessus.style.cursor = 'grab'; } return; }
  if (k === 'escape') { if (closePops()) return; if (D) { cancelDrag(); return; } if (pen) { endPen(); return; } if (S.pts.size) { S.pts.clear(); refresh(); return; } if (S.scope) { const g = S.scope; S.scope = locate(g)?.parent?.id || null; setSel([g]); return; } if (S.tool !== 'select') setTool('select'); else if (!S.sel.size && doc.edit) exitEdit(); else setSel([]); return; }
  if (k === 'enter' && pen) { endPen(); return; }
  if (k === 'enter' && e.target === document.body) { const n = selected()[0]; if (n?.type === 'text') editText(n); return; }
  if (k === 'backspace' && penSub()) { e.preventDefault(); const s = penSub(); s.pts.pop(); if (!s.pts.length) { removeEmpty(); } else autoSmooth(s); S.pts.clear(); commit('Retirer le dernier point'); return; }
  if (/^arrow/.test(k)) { if (e.target.getAttribute?.('role') === 'slider' || e.target.type === 'range') return; e.preventDefault(); const d = e.shiftKey ? 10 : 1; nudge(k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0, k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0); return; }
  if (ctrl && !e.shiftKey && !e.altKey && ['v', 'c', 'x'].includes(k) && !window.getSelection()?.toString()) return; // gérés par les événements « paste », « copy » et « cut » (presse-papiers du système)
  const combo = (ctrl ? 'ctrl+' : '') + (e.altKey ? 'alt+' : '') + (e.shiftKey && !'[]{}+;.'.includes(k) ? 'shift+' : e.shiftKey && '{}[];.'.includes(k) ? 'shift+' : '') + ({ backspace: 'delete', '{': '[', '}': ']', '=': '+', '.': ';' }[k] || k);
  const c = CMD.find(q => q.key === combo) || (combo === 'ctrl+shift++' ? cmd('zoomin') : null);
  if (c) { e.preventDefault(); c.run(); return; }
  if (ctrl || e.altKey) return;
  if ((k === '[' || k === ']') && tools[S.tool].px) { S.brush.size = clamp(Math.round(S.brush.size * (k === '[' ? .85 : 1.18)) + (k === ']' ? 1 : 0), 1, 600); refresh(); return; }
  if (/^[0-9]$/.test(k) && S.sel.size) { const v = k === '0' ? 1 : +k / 10; sels().forEach(n => { n.opacity = v; }); commit('Opacité', 'op'); return; }
  const t = (e.shiftKey && Object.keys(tools).find(q => tools[q].key === 'shift+' + k)) || Object.keys(tools).find(q => tools[q].key === k); if (t) { e.preventDefault(); setTool(t); }
});
const removeEmpty = () => { const q = locate(pen.id); q.list.splice(q.i, 1); S.sel.clear(); pen = null; };
addEventListener('keyup', e => { if (e.key === ' ') { keys.space = false; if (!panning) dessus.style.cursor = tools[S.tool].cursor; } });
addEventListener('blur', () => { keys.space = false; });
// Presse-papiers du système : ce qu'on copie dans Tangente y est mis (avec ses symboles, motifs et images), si bien qu'une
// image copiée avant ne passe plus devant, et qu'on peut coller dans un autre onglet ou après avoir rechargé la page
const CLIP_MIME = 'application/x-tangente';
function clipOut(e, cut) {
  if (typing(e) || document.body.classList.contains('mode-planche') || document.querySelector('dialog[open]') || window.getSelection()?.toString()) return;
  if (!copy()) return; e.preventDefault();
  const bms = {}; for (const id of bitmapIds({ nodes: clip, ...clipDefs })) { const c = bitmaps.get(id)?.canvas; if (c) bms[id] = c.toDataURL('image/png'); }
  try { e.clipboardData.setData(CLIP_MIME, JSON.stringify({ stamp: clipStamp, clip, clipDefs, bms })); } catch {}
  e.clipboardData.setData('text/plain', `Tangente : ${clip.length > 1 ? clip.length + ' objets' : '1 objet'}`);
  if (cut && !pointsClip()) removeSel();
}
addEventListener('copy', e => clipOut(e, false));
addEventListener('cut', e => clipOut(e, true));
addEventListener('paste', async e => {
  if (typing(e)) return;
  const raw = e.clipboardData?.getData(CLIP_MIME);
  if (raw) {
    e.preventDefault(); let j; try { j = JSON.parse(raw); } catch { return; }
    if (j.stamp !== clipStamp) { // copié dans un autre onglet (ou avant de recharger) : on reprend le contenu
      clip = j.clip || []; clipDefs = j.clipDefs || null; clipStamp = j.stamp;
      const miss = Object.entries(j.bms || {}).filter(([id]) => !bitmaps.has(id));
      for (const [id, u] of miss) { const blob = await (await fetch(u)).blob(); bitmaps.set(id, { blob, canvas: null, used: 0 }); }
      if (miss.length) await loadBitmaps({ nodes: clip, ...clipDefs });
    }
    paste(); return;
  }
  const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); f.forEach(f => importFile(f)); return; }
  const t = e.clipboardData?.getData('text/plain')?.trim();
  if (t && /^(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(t)) { e.preventDefault(); try { importSvg(t, 'SVG collé'); } catch { toast('Ce SVG n’a pas pu être lu.'); } return; } // SVG copié depuis un autre logiciel
  paste();
});

// ---------- Alléger le stockage ----------
// Vide l'historique (sauf l'état actuel et les états épinglés), supprime la copie de secours du document précédent
// et retire de la bibliothèque les polices importées que le document n'utilise plus. Ne s'annule pas : on confirme d'abord.
// taille de ce que Tangente garde (document, copie de secours, polices) : images et polices comptées à leur vrai poids
const recSize = v => { let n = 0; const t = JSON.stringify(v ?? null, (k, x) => { if (x instanceof Blob) { n += x.size; return 0; } if (x instanceof ArrayBuffer) { n += x.byteLength; return 0; } return x; }); return n + t.length; };
const storageUsed = async () => { try { return (await Promise.all(['doc', 'prev', 'fonts'].map(kvGet))).reduce((a, v) => a + recSize(v), 0); } catch { return null; } };
const fmtSize = o => o >= 1048576 ? `${String(round(o / 1048576, 1)).replace('.', ',')} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`;
async function compactStorage() {
  const states = Object.values(hist.nodes).filter(n => !n.pin && n.id !== hist.cur).length, prev = !!(await kvGet('prev'))?.hist;
  const unused = () => { const txt = JSON.stringify(histData()); return [...userFonts].filter(([, f]) => !txt.includes('"font":' + JSON.stringify(f.family))); };
  const fams = [...new Set(unused().map(([, f]) => f.family))];
  if (!states && !prev && !fams.length) return toast('Rien à alléger : le stockage est déjà au plus juste');
  const li = t => el('li', {}, t);
  const d = el('dialog', { class: 'alleger', 'aria-labelledby': 'alleger-titre' }, el('form', { method: 'dialog' },
    el('h2', { id: 'alleger-titre' }, 'Alléger le stockage'),
    el('ul', {}, states ? li(`Retirer ${states} état${states > 1 ? 's' : ''} de l’historique (l’état actuel${Object.values(hist.nodes).some(n => n.pin) ? ' et les états épinglés restent' : ' reste'}).`) : null,
      prev ? li('Supprimer la copie de secours du document précédent.') : null,
      fams.length ? li(`Retirer ${fams.length > 1 ? 'les polices importées' : 'la police importée'} que ce document n’utilise pas : ${fams.join(', ')}.`) : null),
    el('p', { class: 'vide' }, 'Tes dessins ne changent pas, mais ce qui est retiré ne pourra pas être retrouvé, même avec Ctrl+Z.'),
    el('div', { class: 'actions' }, el('button', { class: 'btn', value: 'annuler', type: 'submit', formnovalidate: true }, 'Annuler'), el('button', { class: 'btn plein', value: 'ok', type: 'submit' }, 'Alléger'))));
  document.body.append(d); d.addEventListener('close', async () => {
    d.remove(); if (d.returnValue !== 'ok') return;
    const before = await storageUsed();
    Object.values(hist.nodes).filter(n => !n.pin && n.id !== hist.cur).forEach(n => { if (hist.nodes[n.id]) dropState(n.id); });
    lastCommit = { key: null, t: 0 };
    try { await kvSet('prev', null); } catch { /* rien à supprimer */ }
    const gone = unused(); gone.forEach(([k]) => userFonts.delete(k)); if (gone.length) await saveFontLib();
    clearTimeout(saveTimer); await saveNow(); refresh();
    const after = await storageUsed(), won = before !== null && after !== null ? before - after : 0;
    toast(won > 0 ? `Stockage allégé : ${fmtSize(won)} libérés` : 'Stockage allégé');
  }, { once: true });
  d.showModal(); d.querySelector('button.plein').focus();
}
