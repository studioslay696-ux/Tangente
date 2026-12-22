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
  zigzag: { name: 'Zigzag', d: { size: 6, step: 12, smooth: false }, run: (subs, e) => subs.map(s => { const q = stations(s, e.step); if (q.length < 2) return s; const o = { closed: s.closed, pts: q.map((p, i) => { const k = (i % 2 ? 1 : -1) * e.size * (!s.closed && (i === 0 || i === q.length - 1) ? 0 : 1); return P(p.x + p.ty * k, p.y - p.tx * k); }) }; if (s.closed) o.pts.pop(); if (e.smooth) autoSmooth(o); return o; }),
    ui: (e, set) => [num('Amplitude', e.size, v => set({ size: v }), { min: -500, max: 500, key: 'lz' }), num('Pas', e.step, v => set({ step: Math.max(.5, v) }), { min: .5, max: 1000, key: 'lp' }), lpeCheck('Ondulé', e.smooth, v => set({ smooth: v }))] },
  rough: { name: 'Rugosité', d: { size: 4, step: 8, smooth: true, seed: 1 }, run: (subs, e, n) => { const r = lpeRnd(n, e); return subs.map(s => { const q = stations(s, e.step); if (q.length < 2) return s; const o = { closed: s.closed, pts: q.map((p, i) => { const k = !s.closed && (i === 0 || i === q.length - 1) ? 0 : (r() * 2 - 1) * e.size; return P(p.x + p.ty * k + (r() - .5) * e.size * .5, p.y - p.tx * k + (r() - .5) * e.size * .5); }) }; if (s.closed) o.pts.pop(); if (e.smooth) autoSmooth(o); return o; }); },
    ui: (e, set) => [num('Force', e.size, v => set({ size: Math.max(0, v) }), { min: 0, max: 500, key: 'lf' }), num('Détail', e.step, v => set({ step: Math.max(.5, v) }), { min: .5, max: 1000, key: 'lt' }), lpeCheck('Lisse', e.smooth, v => set({ smooth: v })), el('button', { class: 'btn', type: 'button', onclick: () => set({ seed: (e.seed || 0) + 1 }) }, 'Autre tirage')] },
  copies: { name: 'Copies', d: { count: 6, angle: 60, dx: 0, dy: 0, scale: 100, fuse: false }, run: (subs, e) => {
    const b = subsBounds(subs); if (!b) return subs; const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }, step = mul(mTrans(e.dx, e.dy), mul(mRot(e.angle, c), mScale(e.scale / 100, e.scale / 100, c))); let M = ID; const out = [];
    for (let i = 0; i < clamp(Math.round(e.count), 1, 500); i++) { out.push(mapSubs(subs, M)); M = mul(step, M); }
    return e.fuse && allClosed(subs) ? boolSubs(out.map(q => ({ subs: q, rule: 'nonzero' })), 'union') : out.flat(); },
    ui: (e, set) => [num('Nombre', e.count, v => set({ count: clamp(Math.round(v), 1, 500) }), { min: 1, max: 500, key: 'lc' }), num('Rotation', -e.angle, v => set({ angle: -v }), { unit: '°', key: 'la' }), num('Décalage X', e.dx, v => set({ dx: v }), { key: 'lx' }), num('Décalage Y', e.dy, v => set({ dy: v }), { key: 'ly' }), num('Échelle', e.scale, v => set({ scale: Math.max(1, v) }), { min: 1, max: 1000, unit: ' %', key: 'ls' }), lpeCheck('Fusionner', e.fuse, v => set({ fuse: v }))] },
  mirror: { name: 'Symétrie', d: { axis: 'v', at: 'edge', fuse: true }, run: (subs, e) => {
    const b = subsBounds(subs); if (!b) return subs; const out = [subs], flip = (list, deg, c) => mapSubs(list, mMirror(deg, c)).map(reverseCopy);
    const lap = e.fuse ? .05 : 0, cx = e.at === 'edge' ? b.x + b.w - lap : b.x + b.w / 2, cy = e.at === 'edge' ? b.y + b.h - lap : b.y + b.h / 2; // léger chevauchement pour que l'union soude les deux moitiés
    if (e.axis !== 'h') out.push(flip(subs, 90, { x: cx, y: 0 })); if (e.axis !== 'v') out.push(...out.map(q => flip(q, 0, { x: 0, y: cy })));
    return e.fuse && allClosed(subs) ? boolSubs(out.map(q => ({ subs: q, rule: 'nonzero' })), 'union') : out.flat(); },
    ui: (e, set) => [pick('Axe', e.axis, [['v', 'Vertical'], ['h', 'Horizontal'], ['both', 'Les deux']], v => set({ axis: v })), pick('Position', e.at, [['edge', 'Sur le bord'], ['center', 'Au centre']], v => set({ at: v })), lpeCheck('Fusionner', e.fuse, v => set({ fuse: v }))] },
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
};
const reverseCopy = s => { const q = clone(s); reverseSub(q); return q; };
const lpeCheck = (label, v, fn) => el('label', { class: 'case' }, el('input', { type: 'checkbox', checked: !!v, onchange: e => fn(e.target.checked) }), label);

const lpeCache = new Map();
function lpeApply(n, g) {
  const key = JSON.stringify([g, n.lpe]), hit = lpeCache.get(n.id); if (hit?.key === key) return hit.subs; let subs = g;
  for (const e of n.lpe) { if (e.on === false || !LPE[e.type]) continue; try { const r = LPE[e.type].run(subs, e, n); if (r?.length) subs = r; } catch (err) { console.warn('Effet ignoré', e.type, err); } }
  lpeCache.set(n.id, { key, subs }); return subs;
}

// ---------- Panneau ----------
function lpePanel(n) {
  const L = n.lpe || [], ch = (label, fn) => edit(label, q => { q.lpe = clone(q.lpe || []); fn(q.lpe); }, q => q.id === n.id);
  const add = e => { const b = e.currentTarget; closePops(); const box = el('div', { class: 'pop menu-effets', role: 'menu', 'aria-label': 'Ajouter un effet' }, Object.entries(LPE).map(([k, d]) => el('button', { type: 'button', role: 'menuitem', onclick: () => { closePops(); ch('Ajouter un effet', l => l.push({ type: k, on: true, ...clone(d.d) })); } }, d.name))); document.body.append(box); placePop(box, b.getBoundingClientRect()); box.querySelector('button').focus(); };
  return bloc('Effets de tracé', ib('plus', 'Ajouter un effet', add), L.length ? L.map((e, i) => { const d = LPE[e.type]; if (!d) return null; const set = o => ch(d.name, l => Object.assign(l[i], o));
    return el('div', { class: 'effet' + (e.on === false ? ' eteint' : '') }, el('div', { class: 'rangee' }, el('span', { class: 'nom-effet' }, d.name), ib(e.on === false ? 'eyeoff' : 'eye', e.on === false ? 'Activer' : 'Désactiver', () => ch('Afficher un effet', l => { l[i].on = l[i].on === false; })),
      ib('up', 'Monter', () => ch('Ordre des effets', l => l.splice(i - 1, 0, l.splice(i, 1)[0])), { off: i === 0 }), ib('down', 'Descendre', () => ch('Ordre des effets', l => l.splice(i + 1, 0, l.splice(i, 1)[0])), { off: i === L.length - 1 }), ib('minus', `Retirer ${d.name}`, () => ch('Retirer un effet', l => l.splice(i, 1)))),
      el('div', { class: 'grille' }, d.ui(e, set)));
  }) : el('p', { class: 'vide' }, 'Arrondis, zigzag, copies, symétrie, déformation… Le tracé d’origine reste modifiable.'),
  L.length ? el('button', { class: 'btn', type: 'button', style: 'margin-top:8px', onclick: () => cmd('lpeapply').run() }, 'Appliquer les effets') : null);
}
function applyLpe() {
  const ns = need(q => VEC(q) && q.lpe?.length, 'Sélectionne un objet qui a des effets de tracé'); if (!ns.length) return;
  ns.forEach(q => { const g = geom(q); if (q.type === 'path') q.subs = g; else { toPathNode(q); q.subs = g; } delete q.lpe; }); commit('Appliquer les effets');
}
CMD.push(C('lpeapply', 'Appliquer les effets de tracé', applyLpe));
