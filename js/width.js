// Contours d'épaisseur variable.
//   contour.wp = [{ t, l, r }] : t = position le long du tracé (0 à 1), l et r = largeur à gauche et à droite,
//   en proportion de la demi-épaisseur (1 = épaisseur normale). Le tracé lui-même n'est jamais modifié.
'use strict';

const hasWp = s => s.wp?.length > 0;
const strokeMax = s => (s.width || 0) * Math.max(1, ...(s.wp || []).flatMap(p => [p.l, p.r])) * brushReach(s);

// ---------- Profil ----------
function widthFns(wp, closed) {
  const q = [...wp].sort((a, b) => a.t - b.t).map(p => ({ ...p })); q.forEach((p, i) => { if (i) p.t = Math.max(p.t, q[i - 1].t + 5e-4); });
  const wrap = closed && !(q[0].t < .01 && q.at(-1).t > .99), at = d => q.map(p => ({ ...p, t: p.t + d })), full = wrap ? [...at(-1), ...q, ...at(1)] : q, M = Math.max(1e-6, ...q.flatMap(p => [p.l, p.r]));
  const mk = k => { const f = curveFn(full.map(p => [p.t, p[k] / M])); return t => f(t) * M; }; return { l: mk('l'), r: mk('r') };
}
// Même aspect quand le tracé change de sens
const flipWp = wp => wp.map(p => ({ t: 1 - p.t, l: p.r, r: p.l })).reverse();
const flipStrokes = n => n.strokes?.forEach(s => { if (hasWp(s)) s.wp = flipWp(s.wp); });
const swapSides = n => n.strokes?.forEach(s => { if (hasWp(s)) s.wp = s.wp.map(p => ({ t: p.t, l: p.r, r: p.l })); });
// Des repères de part et d'autre de la coupe conservent la pente du profil
const guards = (q, a, b, f) => { const near = [q.find(p => p.t > a + 1e-3)?.t ?? b, q.findLast(p => p.t < b - 1e-3)?.t ?? a], add = [lerp(a, near[0], .15), lerp(a, near[0], .5), lerp(near[1], b, .5), lerp(near[1], b, .85)]; return add.filter((t, i) => t > a + 2e-3 && t < b - 2e-3 && add.indexOf(t) === i).map(t => ({ t, l: f.l(t), r: f.r(t) })); };
const sameLine = q => q.every(p => Math.abs(p.l - q[0].l) < 1e-3 && Math.abs(p.r - q[0].r) < 1e-3);
function sliceWp(wp, a, b, closed = false) { // portion a..b du profil, ramenée à 0..1
  const f = widthFns(wp, closed), at = t => { const u = closed ? t % 1 : t; return { t, l: f.l(u), r: f.r(u) }; }, q = [...wp].sort((x, y) => x.t - y.t), seam = closed && q[0].t < .01 && q.at(-1).t > .99;
  // Profil fermé dont les deux bouts se touchent : la rupture au point de départ est gardée
  const joint = !seam ? [] : [.96, .985, 1 - 2e-3].map(t => at(t)).concat([.015, .04].map(t => at(1 + t))), next = q.map((p, i) => ({ ...p, t: p.t + 1 + (seam && !i ? 1.5e-3 : 0) }));
  const pool = (closed ? [...q, ...next, ...joint] : q).sort((x, y) => x.t - y.t).filter(p => p.t > a + 1e-3 && p.t < b - 1e-3);
  const g = guards(pool, a, b, { l: t => at(t).l, r: t => at(t).r }), out = [at(a), ...pool, ...g, at(b)].sort((p, q) => p.t - q.t).filter((p, i, z) => !i || p.t - z[i - 1].t > 9e-4).map(p => ({ t: (p.t - a) / (b - a), l: p.l, r: p.r })); return sameLine(out) ? [out[0], out.at(-1)] : out;
}
const turnWp = (wp, a) => sliceWp(wp, a, a + 1, true);
const subLen = s => { let L = 0; for (let i = 0; i < segCount(s); i++) L += bezLen(seg(s, i)); return L; };
// Ciseaux : chaque morceau garde sa partie du profil. À appeler juste avant la coupe.
function beforeCut(n, si, pi) {
  if (!n.strokes.some(hasWp) || n.subs.length > 1) return null; const s = n.subs[si], L = subLen(s) || 1; let d = 0; for (let i = 0; i < pi; i++) d += bezLen(seg(s, i)); const T = d / L, closed = s.closed;
  return () => {
    if (closed) { n.strokes.forEach(q => { if (hasWp(q)) q.wp = turnWp(q.wp, T); }); return; } if (n.subs.length !== 2) return;
    const b = clone(n); b.id = uid(); b.subs = [b.subs[1]]; n.subs = [n.subs[0]]; [[n, 0, T], [b, T, 1]].forEach(([m, u, v]) => m.strokes.forEach(q => { if (hasWp(q)) q.wp = sliceWp(q.wp, u, v); })); const at = locate(n.id); at.list.splice(at.i + 1, 0, b); S.sel.add(b.id);
  };
}
// Joindre : les deux profils se suivent
function beforeJoin(A, B, a, b, revA, revB) {
  if (A === B || ![...A.strokes, ...B.strokes].some(hasWp)) return null; const La = subLen(a), Lb = subLen(b), g = dist(a.pts.at(-1), b.pts[0]), T = La + g + Lb || 1, flat = [{ t: 0, l: 1, r: 1 }, { t: 1, l: 1, r: 1 }], of = (s, rev) => { const w = s && hasWp(s) ? s.wp : flat; return rev ? flipWp(w) : w; };
  return () => A.strokes.forEach((s, i) => {
    const q = of(s, revA).map(p => ({ ...p, t: p.t * La / T })), z = of(B.strokes[i], revB).map(p => ({ ...p, t: (La + g + p.t * Lb) / T })), e = q.at(-1); if (Math.abs(z[0].t - e.t) < 2e-3 && Math.abs(z[0].l - e.l) + Math.abs(z[0].r - e.r) < .02) z.shift(); s.wp = [...q, ...z];
  });
}

// ---------- Du tracé au ruban ----------
function railOf(sub) { // suite de points avec tangente et distance parcourue ; un angle donne deux points superposés
  const o = [], L = subLen(sub) || 1; let d = 0;
  for (let i = 0; i < segCount(sub); i++) {
    const c = seg(sub, i), len = bezLen(c); if (len < 1e-6) continue; const line = isLine(c), a = (p, q) => Math.atan2(q.y - p.y, q.x - p.x);
    let turn = 0; if (!line) { const e = [c[0], c[1], c[2], c[3]].filter((p, j, z) => !j || dist(p, z[j - 1]) > 1e-6); for (let j = 2; j < e.length; j++) { const v = Math.abs(a(e[j - 1], e[j]) - a(e[j - 2], e[j - 1])); turn += Math.min(v, 2 * Math.PI - v); } }
    const N = clamp(Math.ceil(turn / .07 + len / L * 48), 2, 200);
    for (let k = 0; k <= N; k++) {
      const t = k / N, p = line ? mid(c[0], c[3], t) : bezAt(c, t); let tx, ty; if (line) { tx = c[3].x - c[0].x; ty = c[3].y - c[0].y; } else { const h = 1e-3, u = bezAt(c, Math.max(0, t - h)), v = bezAt(c, Math.min(1, t + h)); tx = v.x - u.x; ty = v.y - u.y; }
      const l = Math.hypot(tx, ty) || 1; if (k) d += dist(p, o.at(-1)); o.push({ x: p.x, y: p.y, tx: tx / l, ty: ty / l, d });
    }
  }
  return o;
}
function railAt(R, d) {
  let i = R.findIndex(p => p.d >= d); if (i <= 0) return { ...(i < 0 ? R.at(-1) : R[0]), d }; const a = R[i - 1], b = R[i], t = (d - a.d) / (b.d - a.d || 1), tx = lerp(a.tx, b.tx, t), ty = lerp(a.ty, b.ty, t), l = Math.hypot(tx, ty) || 1; return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), tx: tx / l, ty: ty / l, d };
}
const railSlice = (R, a, b) => [railAt(R, a), ...R.filter(p => p.d > a + 1e-6 && p.d < b - 1e-6), railAt(R, b)];
const arcPts = (c, r, a0, da) => { const n = Math.max(2, Math.ceil(Math.abs(da) / .12)); return Array.from({ length: n + 1 }, (_, i) => ({ x: c.x + r * Math.cos(a0 + da * i / n), y: c.y + r * Math.sin(a0 + da * i / n) })); };
// Le contour est la somme de petits quadrilatères de même sens : il reste plein même dans les virages serrés
function ribbon(R, T, f, half, closed, join, cap) {
  const L = [[]], Q = [[]], extra = [], off = (p, k) => { const w = half * Math.max(0, f[k](p.d / T, p)), s = k === 'l' ? 1 : -1; return { x: p.x + s * p.ty * w, y: p.y - s * p.tx * w, w }; };
  const step = (runs, k, a, b) => {
    const A = off(a, k), B = off(b, k), run = () => runs.at(-1); const same = dist(a, b) < 1e-7, cross = a.tx * b.ty - a.ty * b.tx, dot = a.tx * b.tx + a.ty * b.ty;
    if (same && (Math.abs(cross) > .02 || dot < 0)) {
      const outer = k === 'l' ? cross > 0 : cross <= 0; if (!outer) { runs.push([A, { x: a.x, y: a.y }], [{ x: a.x, y: a.y }, B], [B]); return; }
      if (join === 'round') { const a0 = Math.atan2(A.y - a.y, A.x - a.x), da = Math.atan2(cross, dot); if (A.w > 1e-6) runs.push(arcPts(a, A.w, a0, da)); runs.push([B]); return; }
      const c2 = Math.sqrt(Math.max(0, (1 + dot) / 2)); if (join === 'miter' && c2 > .1 && A.w > 1e-6) { const mx = (A.x + B.x) / 2 - a.x, my = (A.y + B.y) / 2 - a.y, ml = Math.hypot(mx, my) || 1, M = { x: a.x + mx / ml * A.w / c2, y: a.y + my / ml * A.w / c2 }; runs.push([A, M], [M, B], [B]); } else runs.push([A, B], [B]); return;
    }
    if (!same && (B.x - A.x) * (b.x - a.x) + (B.y - A.y) * (b.y - a.y) < 0) { // l'intérieur du virage se retourne
      const c0 = { x: a.x, y: a.y }, c1 = { x: b.x, y: b.y }; runs.push([A, c0], [c0, c1], [c1, B], [B]);
      for (const t of [[c0, c1, B], [c0, B, A]]) { const s = (t[1].x - t[0].x) * (t[2].y - t[0].y) - (t[1].y - t[0].y) * (t[2].x - t[0].x); if (Math.abs(s) > 1e-9) extra.push(s > 0 ? t : [t[0], t[2], t[1]]); } return;
    }
    run().push(B);
  };
  L[0].push(off(R[0], 'l')); Q[0].push(off(R[0], 'r')); for (let i = 1; i < R.length; i++) { step(L, 'l', R[i - 1], R[i]); step(Q, 'r', R[i - 1], R[i]); }
  const back = Q.map(r => [...r].reverse()).reverse(), tri = extra.map(t => [t]);
  if (closed) { const z = { ...R.at(-1), x: R[0].x, y: R[0].y }; step(L, 'l', z, R[0]); step(Q, 'r', z, R[0]); return [L, Q.map(r => [...r].reverse()).reverse(), ...tri]; }
  const end = (p, a, b, s) => { const c = mid(a, b, .5), r = dist(a, b) / 2; if (r < 1e-3 || cap === 'butt') return [[a, b]]; if (cap === 'square') { const e = q => ({ x: q.x + s * p.tx * r, y: q.y + s * p.ty * r }); return [[a, e(a)], [e(a), e(b)], [e(b), b]]; } return [arcPts(c, r, Math.atan2(a.y - c.y, a.x - c.x), Math.PI)]; };
  return [[...L, ...end(R.at(-1), L.at(-1).at(-1), back[0][0], 1), ...back, ...end(R[0], back.at(-1).at(-1), L[0][0], -1)], ...tri];
}
function runsToSub(runs, fit) {
  const out = [], add = pts => pts.forEach((p, i) => { const l = out.at(-1); if (l && !i && dist(l, p) < 1e-4) { if (p.ox || p.oy) { l.ox = p.ox; l.oy = p.oy; } return; } out.push(p); }), flat = r => { const a = r[0], b = r.at(-1), l = dist(a, b); return l > 1e-6 && r.every(p => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / l < .02); };
  for (const r of runs) {
    if (!fit || r.length < 3) { add(r.map(p => P(p.x, p.y))); continue; } if (flat(r)) { add([P(r[0].x, r[0].y), P(r.at(-1).x, r.at(-1).y)]); continue; }
    const it = new paper.Path({ segments: r.map(p => [p.x, p.y]), insert: false }); it.simplify(.004); const q = fromPaper(it)[0]; add(q ? q.pts : r.map(p => P(p.x, p.y)));
  }
  const a = out[0], z = out.at(-1); if (out.length > 2 && dist(a, z) < 1e-4) { a.ix = z.ix; a.iy = z.iy; out.pop(); } return { closed: true, pts: out };
}
// Surface couverte par un contour variable ; fit = courbes de Bézier au lieu de petits segments
function bandSubs(subs, s, k = 1, fit = false) {
  const out = [], half = s.width * k / 2, dash = s.dash?.some(v => v > 0) ? (s.dash.length % 2 ? [...s.dash, ...s.dash] : s.dash) : null;
  for (const sub of subs) {
    const R = railOf(sub); if (R.length < 2) continue; const T = R.at(-1).d, f0 = hasWp(s) ? widthFns(s.wp, sub.closed) : { l: () => 1, r: () => 1 }, nb = nibFn(s), f = nb ? { l: (t, p) => f0.l(t) * nb(p), r: (t, p) => f0.r(t) * nb(p) } : f0, put = (r, c) => ribbon(r, T, f, half, c, s.join || 'miter', s.cap || 'butt').forEach(c2 => { const q = runsToSub(c2, fit); if (q.pts.length > 2) out.push(q); });
    if (!dash) { put(R, sub.closed); continue; } let d = 0, i = 0, n = 0; while (d < T && n++ < 4000) { const w = Math.max(0, dash[i % dash.length]); if (i % 2 === 0 && w > 0) put(railSlice(R, d, Math.min(T, d + w)), false); d += w; i++; }
  }
  return out;
}
const bandPath = (subs, s) => { const it = toPaper(bandSubs(subs, s, 1, true)), u = it.unite(null, { insert: false }); const r = fromPaper(u); return r.length ? r : bandSubs(subs, s, 1, true); };

// ---------- Profils ----------
const W1 = (...a) => a.map(([t, l, r = l]) => ({ t, l, r }));
const PROFILES = [['Uniforme', null], ['Fuselé', W1([0, 0], [.5, 1], [1, 0])], ['Pointe', W1([0, 1], [1, 0])], ['Goutte', W1([0, 0], [.8, 1], [.9, .87], [.96, .6], [.99, .31], [1, 0])], ['Sablier', W1([0, 1], [.5, .2], [1, 1])], ['Vague', W1([0, .3], [.25, 1], [.5, .3], [.75, 1], [1, .3])], ['Plume', W1([0, 0], [.3, 1, .3], [.7, .3, 1], [1, 0])]];
const allProfiles = () => [...PROFILES, ...(doc.profiles || []).map(p => [p.name, p.wp, p.id])];
const sameWp = (a, b) => JSON.stringify((a || []).map(p => [p.t, p.l, p.r].map(v => round(v, 3)))) === JSON.stringify((b || []).map(p => [p.t, p.l, p.r].map(v => round(v, 3))));
const profileName = s => !hasWp(s) ? 'Uniforme' : allProfiles().find(p => sameWp(p[1], s.wp))?.[0] || 'Personnalisé';
function profileSvg(wp) {
  const M = Math.max(1, ...(wp || []).flatMap(p => [p.l, p.r])), d = toSvgD(bandSubs([{ closed: false, pts: [P(8, 8), P(88, 8)] }], { width: 12 / M, wp: wp?.length ? wp : W1([0, 1], [1, 1]), cap: 'butt' })), t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 96 16" aria-hidden="true"><path d="${d}"/></svg>`; return t.content.firstChild;
}
// apply(fn, libellé) modifie les contours concernés ; get() renvoie le contour de référence
function openProfiles(anchor, get, apply) {
  closePops(); const box = el('div', { class: 'pop profils', role: 'dialog', 'aria-label': 'Profil de largeur' }), set = (wp, l) => apply(s => { S.wpt = null; if (wp?.length) s.wp = clone(wp); else delete s.wp; }, l);
  const draw = () => {
    const s = get(); if (!s) { closePops(); return; } const has = hasWp(s), known = allProfiles().some(p => sameWp(p[1], s.wp));
    box.replaceChildren(...allProfiles().map(([name, wp, id]) => el('div', { class: 'profil' }, el('button', { type: 'button', 'aria-pressed': String(sameWp(wp, s.wp)), onclick: () => { set(wp, 'Profil de largeur'); draw(); } }, profileSvg(wp), el('span', {}, name)), id && ib('minus', `Supprimer ${name}`, () => { doc.profiles = doc.profiles.filter(p => p.id !== id); commit('Supprimer un profil'); draw(); }))),
      el('div', { class: 'grille' }, el('button', { class: 'btn', type: 'button', disabled: !has, onclick: () => { set(get().wp.map(p => ({ ...p, t: 1 - p.t })).reverse(), 'Inverser le profil'); draw(); } }, 'Inverser le sens'), el('button', { class: 'btn', type: 'button', disabled: !has, onclick: () => { set(get().wp.map(p => ({ t: p.t, l: p.r, r: p.l })), 'Échanger les côtés'); draw(); } }, 'Échanger les côtés'),
        el('button', { class: 'btn large', type: 'button', disabled: !has || known, onclick: () => { const list = doc.profiles ||= []; list.push({ id: uid(), name: nextName(list, 'Profil'), wp: clone(get().wp) }); commit('Enregistrer un profil'); draw(); } }, 'Enregistrer ce profil')));
  };
  draw(); document.body.append(box); placePop(box, anchor.getBoundingClientRect());
}
const profileButton = (s, get, apply) => el('button', { class: 'btn choix-profil', type: 'button', title: 'Profil de largeur', 'aria-haspopup': 'dialog', 'aria-label': `Profil de largeur : ${profileName(s)}`, onclick: e => openProfiles(e.currentTarget, get, apply) }, profileSvg(s.wp), el('span', {}, profileName(s)));

// ---------- Outil ----------
S.wpt = null; S.pressure = true;
const topStroke = n => n?.strokes ? n.strokes.findLastIndex(s => isOn(s) && s.width > 0) : -1;
const wpActive = () => { const w = S.wpt, n = w && S.sel.has(w.id) && nodeOf(w.id), s = n?.strokes?.[w.si]; return s?.wp?.[w.i] ? { n, s, p: s.wp[w.i] } : null; };
tools.width = {
  name: 'Largeur', key: 'x', cursor: 'default', help: 'Glisse depuis un contour pour l’élargir ou l’affiner. Alt : un seul côté.',
  targets() { return selected().filter(n => VEC(n) && !n.locked && topStroke(n) >= 0).map(n => { const si = topStroke(n), s = n.strokes[si], subs = geom(n), closed = subs.every(q => q.closed), half = s.width / 2 * (closed && s.align !== 'center' ? 2 : 1); return { n, si, s, half, rails: subs.map(q => ({ R: railOf(q), closed: q.closed })).filter(q => q.R.length > 1) }; }); },
  spot(g, q, p) { const c = railAt(q.R, p.t * q.R.at(-1).d); return { c, l: { x: c.x + c.ty * g.half * p.l, y: c.y - c.tx * g.half * p.l }, r: { x: c.x - c.ty * g.half * p.r, y: c.y + c.tx * g.half * p.r } }; },
  pick(s, p) {
    const tol = matchMedia('(pointer: coarse)').matches ? 16 : 8, T = this.targets(); let b = null;
    for (const g of T) for (const q of g.rails) (g.s.wp || []).forEach((w, i) => { const h = this.spot(g, q, w); for (const k of ['l', 'r', 'c']) { const d = dist(toScr(h[k]), s) + (k === 'c' ? .5 : 0); if (d < tol && (!b || d < b.d)) b = { d, g, q, i, k, w }; } });
    if (b) return b;
    for (const g of T) for (const q of g.rails) { const e = this.nearT(q.R, p), f = hasWp(g.s) ? widthFns(g.s.wp, q.closed) : null, w = f ? Math.max(f.l(e.t), f.r(e.t)) : 1; if (e.d <= w * g.half + tol / S.view.z && (!b || e.d < b.d)) b = { d: e.d, g, q, t: e.t }; } return b;
  },
  nearT(R, p) { let b = { d: Infinity }; for (let i = 1; i < R.length; i++) { const a = R[i - 1], c = R[i], l2 = (c.x - a.x) ** 2 + (c.y - a.y) ** 2; if (l2 < 1e-12) continue; const t = clamp(((p.x - a.x) * (c.x - a.x) + (p.y - a.y) * (c.y - a.y)) / l2, 0, 1), d = dist(mid(a, c, t), p); if (d < b.d) b = { d, t: lerp(a.d, c.d, t) / R.at(-1).d }; } return b; },
  hover(p, s) { const h = this.pick(s, p); this.ghost = h && h.i === undefined ? h : null; refresh({ ui: false }); return h ? (h.k === 'c' ? 'grab' : 'crosshair') : 'default'; },
  leave() { this.ghost = null; S.wpt = null; },
  down(e, p, s) {
    let h = this.pick(s, p); if (!h) {
      const n = hitAt(p, { deep: true, list: doc.nodes }); S.wpt = null; if (!n) { setSel([]); return; } setSel([n.id]); if (n.type === 'text') { toast('Convertis d’abord le texte en tracés (Ctrl+Maj+O)'); return; } if (n.type === 'symbol') { toast('Double-clique le symbole avec la sélection pour le modifier'); return; }
      if (VEC(n) && topStroke(n) < 0) { toast('Cet objet n’a pas de contour. Ajoute-en un dans le panneau.'); return; } h = this.pick(s, p); if (!h || h.i !== undefined) return;
    }
    this.ghost = null; const { g, q } = h; let i = h.i, k = h.k;
    if (i === undefined) { // nouveau point, à la largeur actuelle
      const st = g.s, f = hasWp(st) ? widthFns(st.wp, q.closed) : { l: () => 1, r: () => 1 }, w = { t: h.t, l: f.l(h.t), r: f.r(h.t) }; if (!hasWp(st)) st.wp = q.closed ? [{ t: (h.t + .5) % 1, l: 1, r: 1 }] : W1([0, 1], [1, 1]);
      const old = st.wp.findIndex(z => Math.abs(z.t - h.t) < .004); if (old >= 0) i = old; else { st.wp.push(w); st.wp.sort((a, b) => a.t - b.t); i = st.wp.indexOf(w); }
      const c = this.spot(g, q, st.wp[i]).c, side = (p.x - c.x) * c.ty - (p.y - c.y) * c.tx; k = side >= 0 ? 'l' : 'r'; D = { fresh: true };
    }
    S.wpt = { id: g.n.id, si: g.si, i }; const w = g.s.wp[i]; D = { ...D, n: g.n, g, q, w, i, k, p0: p, l: w.l, r: w.r, c: this.spot(g, q, w).c }; refresh();
  },
  move(e, p) {
    if (!D?.w) return; const { w, k, c, g } = D;
    if (!D.did && dist(p, D.p0) * S.view.z < 2) return; D.did = true;
    if (k === 'c') { const a = g.s.wp[D.i - 1], b = g.s.wp[D.i + 1]; w.t = clamp(this.nearT(D.q.R, p).t, a ? a.t + .004 : 0, b ? b.t - .004 : 1); hint(`Position ${round(w.t * 100, 1)} %`); }
    else { // on suit la distance au tracé, sans saut au départ
      const v = q => ((q.x - c.x) * c.ty - (q.y - c.y) * c.tx) * (k === 'l' ? 1 : -1), dv = (v(p) - v(D.p0)) / g.half; if (e.altKey) { w[k] = Math.max(0, D[k] + dv); w[k === 'l' ? 'r' : 'l'] = D[k === 'l' ? 'r' : 'l']; } else { w.l = Math.max(0, D.l + dv); w.r = Math.max(0, D.r + dv); }
      if (e.shiftKey && !e.altKey) w.l = w.r = Math.max(w.l, w.r); hint(`Largeur ${round((w.l + w.r) * g.half, 1)}`);
    }
    refresh({ ui: false });
  },
  up() { const d = D; D = null; hint(); if (!d) return; if (d.did || d.fresh) commit(d.fresh ? 'Point de largeur' : d.k === 'c' ? 'Déplacer un point de largeur' : 'Changer la largeur'); else refresh(); },
  remove() { const a = wpActive(); if (!a) return false; a.s.wp.splice(S.wpt.i, 1); if (!a.s.wp.length || a.s.wp.every(p => Math.abs(p.l - 1) < 1e-3 && Math.abs(p.r - 1) < 1e-3)) delete a.s.wp; S.wpt = null; commit('Retirer un point de largeur'); return true; },
  overlay(ctx) {
    for (const g of this.targets()) for (const q of g.rails) (g.s.wp || []).forEach((w, i) => { const h = this.spot(g, q, w), on = S.wpt?.id === g.n.id && S.wpt.si === g.si && S.wpt.i === i, a = toScr(h.l), b = toScr(h.r); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; line(ctx, a, b); ctx.strokeStyle = BLEU; ctx.lineWidth = 1; line(ctx, a, b); dot(ctx, a, 3.5, on ? BLEU : '#fff', BLEU); dot(ctx, b, 3.5, on ? BLEU : '#fff', BLEU); dot(ctx, toScr(h.c), on ? 4.5 : 3.5, on ? BLEU : '#fff', BLEU, true); });
    const h = this.ghost; if (h) dot(ctx, toScr(railAt(h.q.R, h.t * h.q.R.at(-1).d)), 4, '#fff', BLEU);
  },
  opts() {
    const a = wpActive(), T = this.targets(), g = T[0]; if (!g) return [el('span', { class: 'vide' }, selected().length ? 'Choisis un objet avec un contour' : 'Clique un objet avec un contour')];
    const st = (n, fn, l) => { const s = nodeOf(n)?.strokes; if (s) fn(s); commit(l, l); }, half = g.half, set = (k, v) => st(a.n.id, s => { const w = s[S.wpt.si]?.wp?.[S.wpt.i]; if (w) w[k] = v; }, 'Changer la largeur'), W = a && a.s.wp, i = S.wpt?.i;
    return [profileButton(g.s, () => nodeOf(g.n.id)?.strokes[g.si], (fn, l) => { T.forEach(q => { const s = nodeOf(q.n.id)?.strokes[q.si]; if (s) fn(s); }); commit(l); }),
      ...(a ? [num('Gauche', a.p.l * half, v => set('l', v / half), { min: 0, max: 5000, key: 'wl' }), num('Droite', a.p.r * half, v => set('r', v / half), { min: 0, max: 5000, key: 'wr' }), num('Position', a.p.t * 100, v => set('t', clamp(v / 100, i ? W[i - 1].t + .004 : 0, W[i + 1] ? W[i + 1].t - .004 : 1)), { min: 0, max: 100, unit: ' %', key: 'wt' }), el('button', { class: 'btn', onclick: () => tools.width.remove() }, 'Retirer le point')] : [])];
  },
};
addEventListener('keydown', e => { if (S.tool !== 'width' || typing(e) || document.querySelector('dialog[open], .pop')) return; if ((e.key === 'Delete' || e.key === 'Backspace') && wpActive()) { e.preventDefault(); e.stopImmediatePropagation(); tools.width.remove(); } else if (e.key === 'Escape' && !D && S.wpt) { e.stopImmediatePropagation(); S.wpt = null; refresh(); } }, true);

// ---------- Pression du stylet au crayon ----------
function pressureWp(pts, pr) { // pression moyenne = épaisseur normale ; quelques points suffisent
  const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + dist(pts[i], pts[i - 1])); const L = d.at(-1); if (!(L > 0)) return null; const K = 14, raw = Array.from({ length: K + 1 }, (_, k) => { let s = 0, n = 0; d.forEach((v, i) => { const w = Math.max(0, 1 - Math.abs(v / L - k / K) * K); s += pr[i] * w; n += w; }); return n ? s / n : null; });
  const v = raw.map((q, k) => q ?? raw.slice(0, k).findLast(z => z !== null) ?? raw.find(z => z !== null)), w = v.map((q, k) => { const l = round(clamp(q * 2, .06, 2), 3); return { t: k / K, l, r: l }; }), out = [w[0]];
  for (let i = 1; i < K; i++) { const a = out.at(-1), b = w[i + 1], m = lerp(a.l, b.l, (w[i].t - a.t) / (b.t - a.t)); if (Math.abs(m - w[i].l) > .05) out.push(w[i]); } return [...out, w[K]];
}
