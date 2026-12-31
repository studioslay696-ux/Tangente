// Effets de tracé empilables. Le tracé d'origine reste intact et modifiable ;
// geom() renvoie la forme après la pile d'effets, du premier au dernier.
//   n.lpe = [{ type, on, ...réglages }]
'use strict';

// Courbes en petits segments, pour les déformations
function flattenSubs(subs, step = 1.5) {
  return subs.map(s => { const pts = []; for (let i = 0; i < segCount(s); i++) { const c = seg(s, i), line = isLine(c), N = clamp(Math.ceil(bezLen(c) / step), line ? 1 : 2, 400); for (let k = 0; k < N; k++) pts.push(line ? { x: lerp(c[0].x, c[3].x, k / N), y: lerp(c[0].y, c[3].y, k / N) } : bezAt(c, k / N)); }
    if (!s.closed && s.pts.length && (!pts.length || dist(pts.at(-1), s.pts.at(-1)) > 1e-6)) pts.push(s.pts.at(-1)); return { closed: s.closed, pts };
  });
}
const polySubs = subs => subs.filter(s => s.pts.length > 1).map(s => ({ closed: s.closed, pts: s.pts.map(p => P(p.x, p.y)) }));
const allClosed = subs => subs.length > 0 && subs.every(s => s.closed);
// Points régulièrement espacés le long d'un sous-tracé, avec la normale
function stations(s, step) { const R = railOf(s); if (R.length < 2) return []; const T = R.at(-1).d, n = Math.max(s.closed ? 4 : 2, Math.round(T / Math.max(.5, step))), m = s.closed ? (n % 2 ? n + 1 : n) : n; return Array.from({ length: m + 1 }, (_, i) => railFind(R, i * T / m)); }
const lpeRnd = (n, e) => mulberry(hashStr(n.id + (e.seed || 0)));

const LPE = {
  round: { name: 'Coins arrondis', d: { r: 12 }, run: (subs, e) => subs.map(s => roundCorners({ ...s, pts: s.pts.map(p => ({ ...p, r: p.k === 'c' ? Math.max(p.r || 0, e.r) : p.r })) })),
    ui: (e, set) => [num('Rayon', e.r, v => set({ r: Math.max(0, v) }), { min: 0, key: 'lr' })] },
  offset: { name: 'Décalage', d: { d: 8, join: 'round' }, run: (subs, e) => { if (!allClosed(subs) || !e.d) return subs; const it = paperjsOffset.PaperOffset.offset(toPaper(subs), e.d, { join: e.join, insert: false }); return fromPaper(it); },
    ui: (e, set) => [num('Distance', e.d, v => set({ d: v }), { min: -2000, max: 2000, key: 'ld' }), pick('Angles', e.join, [['round', 'Arrondis'], ['miter', 'Pointus'], ['bevel', 'Biseautés']], v => set({ join: v }))] },
  // Aléatoire : les pointes restent alternées, mais leur hauteur et leur écart changent à chaque pointe (même tirage tant qu'on ne demande pas un autre)
  zigzag: { name: 'Zigzag', d: { size: 6, step: 12, smooth: false, rand: false, vary: 70, seed: 1 }, run: (subs, e, n) => { const r = e.rand ? lpeRnd(n, e) : null, v = clamp((e.vary ?? 70) / 100, 0, 1); return subs.map(s => {
    let q = stations(s, r ? e.step / 4 : e.step); if (q.length < 2) return s;
    if (r) { const keep = [q[0]]; let i = 0; while (i < q.length - 1) { i = Math.min(q.length - 1, i + Math.max(1, Math.round(4 + (r() * 2 - 1) * 3 * v))); keep.push(q[i]); } q = keep; } // écarts de 1 à 7 quarts de pas
    const o = { closed: s.closed, pts: q.map((p, i) => { const k = (i % 2 ? 1 : -1) * e.size * (!s.closed && (i === 0 || i === q.length - 1) ? 0 : 1) * (r ? 1 - v * r() : 1); return P(p.x + p.ty * k, p.y - p.tx * k); }) }; if (s.closed) o.pts.pop(); if (e.smooth) autoSmooth(o); return o; }); },
    ui: (e, set) => [num('Amplitude', e.size, v => set({ size: v }), { min: -500, max: 500, key: 'lz' }), num('Pas', e.step, v => set({ step: Math.max(.5, v) }), { min: .5, max: 1000, key: 'lp' }), lpeCheck('Ondulé', e.smooth, v => set({ smooth: v })), lpeCheck('Aléatoire', e.rand, v => set({ rand: v })),
      e.rand && [num('Irrégularité', e.vary ?? 70, v => set({ vary: clamp(v, 0, 100) }), { min: 0, max: 100, unit: ' %', key: 'lv' }), el('button', { class: 'btn', type: 'button', onclick: () => set({ seed: (e.seed || 0) + 1 }) }, 'Autre tirage')]] },
  rough: { name: 'Rugosité', d: { size: 4, step: 8, smooth: true, seed: 1 }, run: (subs, e, n) => { const r = lpeRnd(n, e); return subs.map(s => { const q = stations(s, e.step); if (q.length < 2) return s; const o = { closed: s.closed, pts: q.map((p, i) => { const k = !s.closed && (i === 0 || i === q.length - 1) ? 0 : (r() * 2 - 1) * e.size; return P(p.x + p.ty * k + (r() - .5) * e.size * .5, p.y - p.tx * k + (r() - .5) * e.size * .5); }) }; if (s.closed) o.pts.pop(); if (e.smooth) autoSmooth(o); return o; }); },
    ui: (e, set) => [num('Force', e.size, v => set({ size: Math.max(0, v) }), { min: 0, max: 500, key: 'lf' }), num('Détail', e.step, v => set({ step: Math.max(.5, v) }), { min: .5, max: 1000, key: 'lt' }), lpeCheck('Lisse', e.smooth, v => set({ smooth: v })), el('button', { class: 'btn', type: 'button', onclick: () => set({ seed: (e.seed || 0) + 1 }) }, 'Autre tirage')] },
  copies: { name: 'Copies', d: { count: 6, angle: 60, dx: 0, dy: 0, scale: 100, fuse: false }, run: (subs, e) => {
    const b = subsBounds(subs); if (!b) return subs; const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }, step = mul(mTrans(e.dx, e.dy), mul(mRot(e.angle, c), mScale(e.scale / 100, e.scale / 100, c))); let M = ID; const out = [];
    for (let i = 0; i < clamp(Math.round(e.count), 1, 500); i++) { out.push(mapSubs(subs, M)); M = mul(step, M); }
    return e.fuse && allClosed(subs) ? boolSubs(out.map(q => ({ subs: q, rule: 'nonzero' })), 'union') : out.flat(); },
    ui: (e, set) => [num('Nombre', e.count, v => set({ count: clamp(Math.round(v), 1, 500) }), { min: 1, max: 500, key: 'lc' }), num('Rotation', -e.angle, v => set({ angle: -v }), { unit: '°', key: 'la' }), num('Décalage X', e.dx, v => set({ dx: v }), { key: 'lx' }), num('Décalage Y', e.dy, v => set({ dy: v }), { key: 'ly' }), num('Échelle', e.scale, v => set({ scale: Math.max(1, v) }), { min: 1, max: 1000, unit: ' %', key: 'ls' }), lpeCheck('Fusionner', e.fuse, v => set({ fuse: v }))] },
  mirror: { name: 'Symétrie', d: { axis: 'v', at: 'edge', fuse: true, obj: null }, run: (subs, e) => {
    let cur = subs; if (e.axis !== 'h') cur = mirrorOnce(cur, 'x', e); if (e.axis !== 'v') cur = mirrorOnce(cur, 'y', e); return cur; },
    ui: (e, set, n) => [pick('Axe', e.axis, [['v', 'Vertical'], ['h', 'Horizontal'], ['both', 'Les deux']], v => set({ axis: v })), pick('Position', e.at, [['edge', 'Sur le bord'], ['center', 'Au centre'], ['object', 'Autour d’un objet']], v => set({ at: v })), ...(e.at === 'object' ? mirrorObjUi(e, set, n) : []), lpeCheck('Fusionner', e.fuse, v => set({ fuse: v }))] },
  warp: { name: 'Déformation', d: { style: 'arch', bend: 30 }, run: (subs, e) => {
    const b0 = subsBounds(subs); if (!b0 || !b0.w) return subs; const b = { ...b0, h: b0.h || b0.w / 4 }, k = e.bend / 100, cx = b.x + b.w / 2, cy = b0.y + b0.h / 2; // un trait plat ondule quand même
    const f = p => { const u = (p.x - cx) / (b.w / 2), v = (p.y - cy) / (b.h / 2);
      if (e.style === 'arch') return { x: p.x, y: p.y - k * b.h / 2 * (1 - u * u) };
      if (e.style === 'bulge') return { x: p.x, y: p.y + v * k * b.h / 2 * (1 - u * u) };
      if (e.style === 'wave') return { x: p.x, y: p.y + k * b.h / 2 * Math.sin(u * Math.PI) };
      if (e.style === 'twist') { const a = k * Math.PI / 2 * (1 - Math.min(1, Math.hypot(u, v))), dx = p.x - cx, dy = p.y - cy; return { x: cx + dx * Math.cos(a) - dy * Math.sin(a), y: cy + dx * Math.sin(a) + dy * Math.cos(a) }; }
      return { x: cx + (p.x - cx) * (1 + k * v / 2), y: p.y }; }; // perspective
    return polySubs(flattenSubs(subs).map(s => ({ closed: s.closed, pts: s.pts.map(f) }))); },
    ui: (e, set) => [pick('Style', e.style, [['arch', 'Arche'], ['bulge', 'Renflement'], ['wave', 'Vague'], ['twist', 'Torsion'], ['persp', 'Perspective']], v => set({ style: v })), num('Courbure', e.bend, v => set({ bend: clamp(v, -100, 100) }), { min: -100, max: 100, unit: ' %', key: 'lb' })] },
  // Booléen, comme dans Blender : un autre objet sert de coupeur ; on enlève ce qui est dedans, on ne garde que ce qui est dedans,
  // ou on l'ajoute. Le coupeur reste un objet à part, qu'on déplace ou modifie : la coupe suit en direct.
  bool: { name: 'Booléen', d: { op: 'subtract', obj: null }, onAdd: q => { const c = boolGuess(q); if (c) q.lpe.at(-1).obj = c; },
    run: (subs, e, n) => { const t = e.obj && nodeOf(e.obj); if (!t || t.id === n.id || !subs.length) return subs; const ts = geom(t).filter(s => s.pts.length > 1); if (!ts.length) return subs;
      const cut = toPaper(ts.map(s => ({ ...s, closed: true })), t.rule || 'nonzero');
      if (allClosed(subs)) { if (e.op === 'union') return boolSubs([{ subs, rule: n.rule || 'nonzero' }, { subs: ts, rule: t.rule || 'nonzero' }], 'union');
        const r = boolSubs([{ subs, rule: n.rule || 'nonzero' }, { subs: ts, rule: t.rule || 'nonzero' }], e.op === 'intersect' ? 'intersect' : 'subtract'); return r.length ? r : [{ closed: false, pts: [] }]; }
      if (e.op === 'union') return subs; // un trait ouvert : on le coupe au bord du coupeur
      const r = fromPaper(toPaper(subs, n.rule || 'nonzero')[e.op === 'intersect' ? 'intersect' : 'subtract'](cut, { insert: false, trace: false })); return r.length ? r : [{ closed: false, pts: [] }]; },
    ui: (e, set, n) => { const t = e.obj && nodeOf(e.obj);
      return [el('div', { class: 'large' }, pick('Opération', e.op, [['subtract', 'Enlever ce qui est dedans'], ['intersect', 'Garder ce qui est dedans (enlever dehors)'], ['union', 'Ajouter la zone']], v => set({ op: v }))),
        ...objPickUi(e, set, n, 'Coupeur', 'l’objet qui découpe'),
        t && el('button', { type: 'button', class: 'btn large', title: 'Le coupeur reste là, juste caché : on peut le réafficher dans les calques pour le déplacer', onclick: () => { const q = nodeOf(t.id); if (!q) return; q.hidden = !q.hidden; commit(q.hidden ? 'Masquer le coupeur' : 'Afficher le coupeur'); } }, t.hidden ? 'Afficher le coupeur' : 'Masquer le coupeur')]; } },
};
// Coupeur proposé d'office : un autre objet vectoriel sélectionné en même temps, sinon rien
function boolGuess(q) { const o = selected().find(z => z.id !== q.id && VEC(z) && z.type !== 'text'); return o?.id || null; }
const reverseCopy = s => { const q = clone(s); reverseSub(q); return q; };
// Une symétrie sur un axe (x : axe vertical, y : axe horizontal). Un tracé ouvert dont un bout touche l'axe est raccordé
// à son reflet ; une forme fermée posée contre l'axe (deux points dessus, reliés le long de l'axe) devient une seule forme,
// son contour puis celui du reflet. Dans les deux cas, un seul point au raccord. Le reste passe par l'union (Fusionner).
function mirrorOnce(subs, ax, e) {
  const b = subsBounds(subs); if (!b) return subs;
  const t = e.at === 'object' && e.obj && nodeOf(e.obj), tb = t && bounds(t), o = tb ? { x: tb.x, y: tb.y, w: tb.w, h: tb.h } : b; // par rapport à un objet : l'axe passe par son centre
  const c = e.at === 'edge' ? (ax === 'x' ? b.x + b.w : b.y + b.h) : (ax === 'x' ? o.x + o.w / 2 : o.y + o.h / 2), tol = .5;
  const flip = (list, at) => mapSubs(list, ax === 'x' ? mMirror(90, { x: at, y: 0 }) : mMirror(0, { x: 0, y: at })).map(reverseCopy);
  const on = p => Math.abs((ax === 'x' ? p.x : p.y) - c) <= tol, along = (p, q) => on(p) && on(q) && Math.abs(ax === 'x' ? p.ox : p.oy) < tol && Math.abs(ax === 'x' ? q.ix : q.iy) < tol;
  const direct = [], rest = [];
  for (const s of subs) {
    const n = s.pts.length, k = s.closed ? s.pts.map((p, i) => on(p) && along(p, s.pts[(i + 1) % n]) ? i : -1).filter(i => i >= 0) : [];
    if (s.closed && n > 2 && k.length === 1) { // on ouvre la forme sur son bord posé contre l'axe
      const i = k[0], pts = [...s.pts.slice(i + 1), ...s.pts.slice(0, i + 1)].map(p => ({ ...p }));
      pts[0] = { ...pts[0], ix: 0, iy: 0 }; pts[n - 1] = { ...pts[n - 1], ox: 0, oy: 0 }; direct.push({ closed: false, pts });
    } else if (!s.closed && (on(s.pts[0]) || on(s.pts.at(-1)))) direct.push(s);
    else rest.push(s);
  }
  const out = direct.length ? weldSubs([...direct, ...flip(direct, c)], tol) : [];
  if (rest.length) {
    if (e.fuse && allClosed(rest)) { const lap = e.at === 'edge' ? .05 : 0; out.push(...weldSubs(boolSubs([{ subs: rest, rule: 'nonzero' }, { subs: flip(rest, c - lap), rule: 'nonzero' }], 'union'), tol)); } // léger chevauchement pour que l'union soude les deux moitiés
    else out.push(...rest, ...flip(rest, c));
  }
  return out;
}
// Soudure : là où deux points se touchent (bord de la symétrie), on n'en garde qu'un, au milieu.
// Il prend la poignée d'entrée du premier et celle de sortie du second ; si elles sont presque dans le prolongement
// l'une de l'autre, on les aligne (point lisse, sans cassure). Sinon le coin reste un coin (pointe d'un cœur).
function weldPt(p, q) {
  const r = { ...p, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, ox: q.ox, oy: q.oy, k: 'c' };
  const li = Math.hypot(r.ix, r.iy), lo = Math.hypot(r.ox, r.oy);
  if (li > 1e-6 && lo > 1e-6) {
    const ux = r.ox / lo - r.ix / li, uy = r.oy / lo - r.iy / li, lu = Math.hypot(ux, uy), cos = (-r.ix * r.ox - r.iy * r.oy) / (li * lo);
    if (lu > 1e-9 && cos > Math.cos(25 * Math.PI / 180)) { const dx = ux / lu, dy = uy / lu; r.ix = -dx * li; r.iy = -dy * li; r.ox = dx * lo; r.oy = dy * lo; r.k = 'a'; }
  }
  return r;
}
function weldSubs(subs, tol) {
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= tol;
  let list = subs.map(s => ({ closed: s.closed, pts: s.pts.map(p => ({ ...p })) })).filter(s => s.pts.length);
  // tracés ouverts : on raccorde bout à bout ceux qui se touchent
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < list.length && !again; i++) for (let j = 0; j < list.length && !again; j++) {
      const A = list[i], B = list[j]; if (A.closed || B.closed || i === j) continue;
      if (near(A.pts.at(-1), B.pts[0]) || near(A.pts.at(-1), B.pts.at(-1)) || near(A.pts[0], B.pts[0]) || near(A.pts[0], B.pts.at(-1))) {
        if (near(A.pts[0], B.pts[0]) || near(A.pts[0], B.pts.at(-1))) reverseSub(A);
        if (!near(A.pts.at(-1), B.pts[0])) reverseSub(B);
        A.pts = [...A.pts.slice(0, -1), weldPt(A.pts.at(-1), B.pts[0]), ...B.pts.slice(1)]; list.splice(j, 1); again = true;
      }
    }
  }
  return list.map(s => {
    let pts = s.pts, closed = s.closed;
    if (!closed && pts.length > 2 && near(pts[0], pts.at(-1))) { pts = [weldPt(pts.at(-1), pts[0]), ...pts.slice(1, -1)]; closed = true; } // les deux bouts se rejoignent : forme fermée
    const out = [];
    for (const p of pts) { const q = out.at(-1); if (q && near(q, p)) out[out.length - 1] = weldPt(q, p); else out.push(p); }
    if (closed && out.length > 2 && near(out.at(-1), out[0])) out[0] = weldPt(out.pop(), out[0]);
    return { closed, pts: out };
  });
}
// Symétrie par rapport à un objet (comme le « Mirror Object » de Blender) : on le choisit dans la liste ou en cliquant dessus
let lpePick = null;
function mirrorObjUi(e, set, n) { return objPickUi(e, set, n, 'Objet', 'l’objet qui sert de centre'); }
function objPickUi(e, set, n, label, what) {
  const opts = [['', '— choisir un objet —']]; eachNode(q => { if (q.id !== n.id && q.type !== 'adjust') opts.push([q.id, q.name || q.type]); });
  const pipette = ib('picker', `Pipette : clique ensuite sur ${what} dans le dessin (Échap pour annuler)`, () => {
    lpePick = q => { if (!q) { toast('Aucun objet à cet endroit'); return; } if (q.id === n.id) { toast('Choisis un autre objet que celui-ci'); return; } set({ obj: q.id }); toast(`${label} : « ${q.name} »`); };
    dessus.style.cursor = 'crosshair'; toast(`Clique sur ${what}`); });
  return [el('div', { class: 'large', style: 'display:flex;gap:4px;align-items:flex-end' }, el('div', { style: 'flex:1;min-width:0' }, pick(label, e.obj && nodeOf(e.obj) ? e.obj : '', opts, v => set({ obj: v || null }))), pipette)];
}
dessus.addEventListener('pointerdown', ev => {
  if (!lpePick) return; ev.stopImmediatePropagation(); ev.preventDefault();
  const f = lpePick; lpePick = null; dessus.style.cursor = tools[S.tool].cursor; f(hitAt(toDoc(localPt(ev)), { list: doc.nodes }));
}, true);
addEventListener('keydown', ev => { if (lpePick && ev.key === 'Escape') { lpePick = null; dessus.style.cursor = tools[S.tool].cursor; ev.stopImmediatePropagation(); } }, true);
const lpeCheck = (label, v, fn) => el('label', { class: 'case' }, el('input', { type: 'checkbox', checked: !!v, onchange: e => fn(e.target.checked) }), label);

const lpeCache = new Map(), lpeBusy = new Set();
function lpeApply(n, g) {
  if (lpeBusy.has(n.id)) return g; // deux objets en miroir l'un de l'autre : on ne tourne pas en rond
  lpeBusy.add(n.id);
  try {
    const refs = n.lpe.map(e => e.obj && e.on !== false && nodeOf(e.obj) ? (e.type === 'bool' ? geom(nodeOf(e.obj)) : bounds(nodeOf(e.obj))) : 0); // l'objet de référence bouge : on recalcule
    const key = JSON.stringify([g, n.lpe, refs]), hit = lpeCache.get(n.id); if (hit?.key === key) return hit.subs; return lpeRun(n, g, key);
  } finally { lpeBusy.delete(n.id); }
}
function lpeRun(n, g, key) {
  let subs = g;
  for (const e of n.lpe) { if (e.on === false || !LPE[e.type]) continue; try { const r = LPE[e.type].run(subs, e, n); if (r?.length) subs = r; } catch (err) { console.warn('Effet ignoré', e.type, err); } }
  lpeCache.set(n.id, { key, subs }); return subs;
}

// ---------- Panneau ----------
function applyLpe() {
  const ns = need(q => VEC(q) && q.lpe?.length, 'Sélectionne un objet qui a des effets de tracé'); if (!ns.length) return;
  ns.forEach(q => { const g = geom(q); if (q.type === 'path') q.subs = g; else { toPathNode(q); q.subs = g; } delete q.lpe; }); commit('Appliquer les effets');
}
CMD.push(C('lpeapply', 'Appliquer les effets de tracé', applyLpe));
