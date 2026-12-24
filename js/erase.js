// Gomme vectorielle et cutter : le résultat reste fait de tracés.
//   Gomme : la zone balayée (un trait rond, plus fin là où le stylet appuie moins) est retirée des formes.
//           Une forme fermée perd la zone ; un tracé ouvert est coupé en morceaux.
//   Cutter : un trait libre (droit avec Alt) sépare en plusieurs objets les formes qu'il traverse de part en part.
// Les deux agissent sur la sélection, ou sur toute la page quand rien n'est sélectionné.
'use strict';

S.verase = { size: 24 };
const SEAM = .02; // largeur de la fente du cutter, invisible même très agrandie

function vecTargets() {
  const out = [], go = n => { if (n.hidden || n.locked) return; if (n.type === 'group') n.children.forEach(go); else if (VEC(n)) out.push(n); };
  (S.sel.size ? selected() : doc.nodes).forEach(go); return out;
}
function dropNode(id) { const q = locate(id); if (q) q.list.splice(q.i, 1); S.sel.delete(id); }
function pruneGroups(list = doc.nodes) { for (let i = list.length - 1; i >= 0; i--) { const n = list[i]; if (n.type === 'group') { pruneGroups(n.children); if ((!n.children.length && !n.box) || (n.clip && n.children.length < 2)) { list.splice(i, 1); S.sel.delete(n.id); } } } }
const circleSub = (c, r) => { const u = r * KAPPA; return { closed: true, pts: [P(c.x + r, c.y, 's', 0, -u, 0, u), P(c.x, c.y + r, 's', u, 0, -u, 0), P(c.x - r, c.y, 's', 0, u, 0, -u), P(c.x, c.y - r, 's', -u, 0, u, 0)] }; };
// Le trait de la souris devient une courbe lisse
function smoothLine(pts) { const it = new paper.Path({ segments: pts.map(q => [q.x, q.y]), insert: false }); if (pts.length > 2) it.simplify(1.2 / S.view.z); return fromPaper(it)[0] || { closed: false, pts: pts.map(q => P(q.x, q.y)) }; }
// Le tracé touche-t-il la zone ?
function meets(subs, A, closed) {
  const it = toPaper(subs), r = it.getIntersections(A).length > 0 || A.contains(new paper.Point(subs[0].pts[0].x, subs[0].pts[0].y)) || (closed && it.contains(A.interiorPoint)); it.remove(); return r;
}

// ---------- Gomme ----------
function eraseArea(d) {
  if (d.rect) { const b = boxOf([d.pts[0], d.pts.at(-1)]); return b.w < .5 || b.h < .5 ? [] : [{ closed: true, pts: boxCorners(b).map(q => P(q.x, q.y)) }]; }
  const size = S.verase.size; if (d.pts.length < 2 || dist(d.pts[0], d.pts.at(-1)) < .5 && d.pts.every(q => dist(q, d.pts[0]) < .5)) return [circleSub(d.pts[0], size / 2 * (d.pen ? clamp(d.pr[0] * 2, .06, 2) : 1))];
  const s = { width: size, cap: 'round', join: 'round', dash: [] }; if (d.pen) { const w = pressureWp(d.pts, d.pr); if (w) s.wp = w; }
  return bandPath([smoothLine(d.pts)], s);
}
function eraseWith(area) {
  if (!area.length) return 0; const A = toPaper(area), ab = subsBounds(area); let changed = 0;
  for (const n of vecTargets()) {
    const b = bounds(n), m = Math.max(0, ...n.strokes.filter(isOn).map(strokeMax)) / 2; if (!b || !hitsBox({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m }, ab)) continue;
    const subs = geom(n), closed = subs.length && subs.every(s => s.closed); if (!subs.length || !meets(subs, A, closed)) continue;
    let res;
    if (closed) res = fromPaper(toPaper(subs, n.rule || 'nonzero').subtract(A, { insert: false }));
    else res = subs.flatMap(s => fromPaper(toPaperSub(s).subtract(A, { insert: false, trace: !!s.closed }))); // ouvert : seuls les morceaux hors de la zone restent
    changed++; if (!res.length) { dropNode(n.id); continue; }
    if (n.type !== 'path') toPathNode(n); n.subs = res; n.rule = closed ? 'nonzero' : n.rule;
    if (!closed && res.length !== subs.length) n.strokes.forEach(s => { delete s.wp; }); // un profil de largeur n'a plus de sens sur des morceaux
  }
  A.remove(); pruneGroups(); return changed;
}
tools.veraser = {
  name: 'Gomme vectorielle', key: 'shift+e', cursor: 'none', help: 'Efface dans les formes et les tracés : la sélection, ou toute la page si rien n’est sélectionné. Alt : efface un rectangle. [ et ] : taille.',
  hover(p, s) { this.at = p; refresh({ ui: false }); return 'none'; },
  leave() { this.at = null; },
  down(e, p) { D = { pts: [p], pr: [e.pressure || .5], pen: e.pointerType === 'pen' && S.pressure, rect: e.altKey }; this.at = p; refresh({ ui: false }); },
  move(e, p) { this.at = p; if (!D) { refresh({ ui: false }); return; } if (D.rect) D.pts[1] = p; else if (dist(p, D.pts.at(-1)) * S.view.z > 1.5) { D.pts.push(p); D.pr.push(e.pressure || .5); } refresh({ ui: false }); },
  up(e, p) {
    const d = D; D = null; if (!d) return; if (d.rect) d.pts[1] = p; else if (dist(p, d.pts.at(-1)) > 1e-6) { d.pts.push(p); d.pr.push(d.pr.at(-1)); }
    const n = eraseWith(eraseArea(d)); if (n) { S.pts.clear(); commit('Gomme vectorielle'); } else { refresh(); hint('Rien à effacer ici'); }
  },
  overlay(ctx) {
    ctx.save(); const V = [S.view.z, 0, 0, S.view.z, S.view.x, S.view.y];
    if (D?.pts.length > 1 || D?.rect) { const a = eraseArea(D); if (a.length) { ctx.fillStyle = 'rgb(29 107 224 / .22)'; ctx.strokeStyle = BLEU; ctx.lineWidth = 1; const q = toPath2D(mapSubs(a, V)); ctx.fill(q); ctx.stroke(q); } }
    if (this.at && !D?.rect) { const c = toScr(this.at), r = S.verase.size / 2 * S.view.z; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(2, r), 0, 7); ctx.stroke(); ctx.strokeStyle = BLEU; ctx.lineWidth = 1; ctx.stroke(); }
    ctx.restore();
  },
  opts() { return [num('Taille', S.verase.size, v => { S.verase.size = v; refresh(); }, { min: .5, max: 2000, key: 've' }), el('label', { class: 'case' }, el('input', { type: 'checkbox', checked: S.pressure, onchange: e => { S.pressure = e.target.checked; } }), 'Pression du stylet'), el('span', { class: 'vide' }, S.sel.size ? 'Efface dans la sélection' : 'Efface dans toute la page')]; },
};
addEventListener('keydown', e => { if (S.tool !== 'veraser' || typing(e) || e.ctrlKey || e.metaKey || (e.key !== '[' && e.key !== ']')) return; e.preventDefault(); e.stopImmediatePropagation(); S.verase.size = clamp(round(S.verase.size * (e.key === '[' ? .85 : 1.18), 1), .5, 2000); refresh(); }, true);

// ---------- Cutter ----------
// Regroupe des contours en objets : chaque contour extérieur garde ses trous
function piecesOf(subs) {
  const it = subs.map(s => { const p = toPaperSub({ ...s, closed: true }); return { s, p, a: Math.abs(p.area), parent: -1, depth: 0 }; }).sort((a, b) => b.a - a.a);
  it.forEach((o, i) => { const q = o.p.interiorPoint; for (let j = i - 1; j >= 0; j--) if (it[j].p.contains(q)) { o.parent = j; o.depth = it[j].depth + 1; break; } });
  const out = it.map((o, i) => o.depth % 2 ? null : [o.s, ...it.filter(h => h.parent === i && h.depth % 2).map(h => h.s)]).filter(Boolean); it.forEach(o => o.p.remove()); return out;
}
function knifeLine(d) { return d.straight ? { closed: false, pts: [P(d.pts[0].x, d.pts[0].y), P(d.pts.at(-1).x, d.pts.at(-1).y)] } : smoothLine(d.pts); }
function cutWith(line) {
  if (line.pts.length < 2) return []; const band = bandPath([line], { width: SEAM, cap: 'butt', join: 'round', dash: [] }), A = toPaper(band), L = toPaperSub(line), ids = [];
  for (const n of vecTargets()) {
    const subs = geom(n); if (!subs.length || !subs.every(s => s.closed)) continue; const it = toPaper(subs, n.rule || 'nonzero'), hits = it.getIntersections(L).length; it.remove(); if (hits < 2) continue;
    const ps = piecesOf(fromPaper(toPaper(subs, n.rule || 'nonzero').subtract(A, { insert: false }))); if (ps.length < 2) continue; // le trait doit traverser la forme
    const made = ps.map((p, i) => { const o = clone(n); freshIds(o); toPathNode(o); Object.assign(o, { subs: p, rule: 'nonzero', name: `${n.name} ${i + 1}` }); return o; });
    replaceNode(n.id, ...made); S.sel.delete(n.id); made.forEach(o => ids.push(o.id));
  }
  A.remove(); L.remove(); return ids;
}
tools.knife = {
  name: 'Cutter', key: 'shift+c', cursor: 'crosshair', help: 'Trace un trait à travers des formes pour les séparer. Alt : trait droit. Agit sur la sélection, ou sur toute la page.',
  down(e, p) { D = { pts: [p], straight: e.altKey }; },
  move(e, p) { if (!D) return; D.straight = e.altKey || D.straight && D.pts.length === 2; if (D.straight) D.pts = [D.pts[0], p]; else if (dist(p, D.pts.at(-1)) * S.view.z > 1.5) D.pts.push(p); refresh({ ui: false }); },
  up(e, p) {
    const d = D; D = null; if (!d) return; if (d.straight) d.pts = [d.pts[0], p]; else d.pts.push(p);
    const ids = cutWith(knifeLine(d)); if (ids.length) { S.sel = new Set(ids); S.pts.clear(); commit('Cutter'); toast(`${ids.length} morceaux`); } else { refresh(); hint('Traverse une forme fermée de part en part pour la couper'); }
  },
  overlay(ctx) { if (!D || D.pts.length < 2) return; const V = [S.view.z, 0, 0, S.view.z, S.view.x, S.view.y]; ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; const q = toPath2D(mapSubs([knifeLine(D)], V)); ctx.stroke(q); ctx.strokeStyle = BLEU; ctx.lineWidth = 1.5; ctx.setLineDash([5, 3]); ctx.stroke(q); ctx.restore(); },
  opts() { return [el('span', { class: 'vide' }, S.sel.size ? 'Coupe les formes sélectionnées' : 'Coupe toutes les formes traversées')]; },
};
