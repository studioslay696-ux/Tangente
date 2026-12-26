// Contraintes géométriques façon CAO, à l'intérieur d'un tracé.
//   n.cons = [{ type, p: [cid…], v?, axis?, c? }] ; chaque point visé porte un identifiant stable p.cid,
//   qui survit aux insertions, suppressions et inversions de points.
// Résolution par projections successives (comme une simulation de positions) :
// les points saisis à la souris et les points bloqués ne bougent pas, les autres s'ajustent.
'use strict';

const CONS = {
  fix: { name: 'Point bloqué', n: 1, mark: '■' },
  tan: { name: 'Tangence', n: 1, mark: '⌒' },
  coinc: { name: 'Coïncidence', n: 2, mark: '●' },
  hor: { name: 'Horizontale', n: 2, mark: 'H' },
  ver: { name: 'Verticale', n: 2, mark: 'V' },
  dist: { name: 'Cote', n: 2 },
  sym: { name: 'Symétrie', n: 2, mark: '⇆' },
  par: { name: 'Parallèles', n: 4, mark: '∥' },
  perp: { name: 'Perpendiculaires', n: 4, mark: '⊥' },
  eq: { name: 'Même longueur', n: 4, mark: '=' },
};
// Indices des contraintes non tenues, recalculés à chaque affichage (l'annulation peut tout changer)
const consBad = n => { const m = consPts(n), o = new Set(); (n.cons || []).forEach((c, i) => { if (consAlive(c, m) && (c.off || residual(c, m) > .05)) o.add(i); }); return o; };
const cidOf = p => p.cid ||= 'k' + uid();
function consPts(n) { const m = new Map(); n.subs.forEach((s, si) => s.pts.forEach((p, i) => { if (p.cid) m.set(p.cid, { p, s, si, i }); })); return m; }
const consAlive = (c, m) => c.p.every(k => m.has(k));
const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const wrapPi = a => { while (a > Math.PI / 2) a -= Math.PI; while (a <= -Math.PI / 2) a += Math.PI; return a; };
function turnSeg(a, b, wa, wb, th) { if (!th || !(wa || wb)) return; const c = !wa ? a : !wb ? b : mid(a, b, .5), cs = Math.cos(th), sn = Math.sin(th);
  for (const [q, w] of [[a, wa], [b, wb]]) if (w) { const x = q.x - c.x, y = q.y - c.y; q.x = c.x + x * cs - y * sn; q.y = c.y + x * sn + y * cs; } }
function toLen(a, b, wa, wb, L) { const W = wa + wb; if (!W) return; const d = dist(a, b); if (d < 1e-9) { b.x += wb ? L : 0; return; } const k = (d - L) / d / W, dx = (b.x - a.x) * k, dy = (b.y - a.y) * k; a.x += dx * wa; a.y += dy * wa; b.x -= dx * wb; b.y -= dy * wb; }
// Directions de part et d'autre d'un point : poignée si elle existe, sinon le voisin
function sides(s, i) { const p = s.pts[i], N = s.pts.length, pv = s.closed || i > 0 ? s.pts[(i - 1 + N) % N] : null, nx = s.closed || i < N - 1 ? s.pts[(i + 1) % N] : null;
  return { p, inH: !!(p.ix || p.iy), outH: !!(p.ox || p.oy), inD: p.ix || p.iy ? { x: -p.ix, y: -p.iy } : pv && { x: p.x - pv.x, y: p.y - pv.y }, outD: p.ox || p.oy ? { x: p.ox, y: p.oy } : nx && { x: nx.x - p.x, y: nx.y - p.y } }; }
function residual(c, m) {
  const P = c.p.map(k => m.get(k).p), [a, b, e, f] = P;
  switch (c.type) {
    case 'coinc': return dist(a, b);
    case 'hor': return Math.abs(a.y - b.y);
    case 'ver': return Math.abs(a.x - b.x);
    case 'dist': return Math.abs(dist(a, b) - c.v);
    case 'sym': return c.axis === 'v' ? Math.abs(a.y - b.y) + Math.abs(a.x + b.x - 2 * c.c) : Math.abs(a.x - b.x) + Math.abs(a.y + b.y - 2 * c.c);
    case 'eq': return Math.abs(dist(a, b) - dist(e, f));
    case 'par': case 'perp': return Math.abs(wrapPi(ang(e, f) - ang(a, b) - (c.type === 'perp' ? Math.PI / 2 : 0))) * 180 / Math.PI * 10; // 0,1° compte comme 1
    case 'tan': { const q = m.get(c.p[0]), t = sides(q.s, q.i); if (!t.inD || !t.outD) return 0; return Math.abs(Math.atan2(t.inD.x * t.outD.y - t.inD.y * t.outD.x, t.inD.x * t.outD.x + t.inD.y * t.outD.y)) * 180 / Math.PI * 10; }
  } return 0;
}
// held : cid des points tenus (saisis) ; hand : poignée tenue { p, side }
function solveCons(n, held = new Set(), hand = null) {
  if (!n.cons?.length || n.type !== 'path') return true; const m = consPts(n); n.cons = n.cons.filter(c => consAlive(c, m)); if (!n.cons.length) return true;
  const fixed = new Set([...held, ...n.cons.filter(c => c.type === 'fix').map(c => c.p[0])]), w = k => fixed.has(k) ? 0 : 1;
  for (let it = 0; it < 80; it++) {
    for (const c of n.cons) { if (c.off) continue;
      const P = c.p.map(k => m.get(k).p), W = c.p.map(w), [a, b, e, f] = P, [wa, wb, we, wf] = W, S2 = wa + wb;
      switch (c.type) {
        case 'coinc': if (S2) { const dx = b.x - a.x, dy = b.y - a.y; a.x += dx * wa / S2; a.y += dy * wa / S2; b.x -= dx * wb / S2; b.y -= dy * wb / S2; } break;
        case 'hor': if (S2) { const d = b.y - a.y; a.y += d * wa / S2; b.y -= d * wb / S2; } break;
        case 'ver': if (S2) { const d = b.x - a.x; a.x += d * wa / S2; b.x -= d * wb / S2; } break;
        case 'dist': toLen(a, b, wa, wb, c.v); break;
        case 'sym': if (S2) { const [u, v] = c.axis === 'v' ? ['x', 'y'] : ['y', 'x'], d = b[v] - a[v], s = a[u] + b[u] - 2 * c.c; a[v] += d * wa / S2; b[v] -= d * wb / S2; a[u] -= s * wa / S2; b[u] -= s * wb / S2; } break;
        case 'eq': { const L1 = dist(a, b), L2 = dist(e, f), W1 = wa + wb, W2 = we + wf; if (!(W1 + W2)) break; const L = (L1 * W2 + L2 * W1) / (W1 + W2); toLen(a, b, wa, wb, L); toLen(e, f, we, wf, L); break; }
        case 'par': case 'perp': { const W1 = wa + wb, W2 = we + wf; if (!(W1 + W2)) break; const d = wrapPi(ang(e, f) - ang(a, b) - (c.type === 'perp' ? Math.PI / 2 : 0)); turnSeg(a, b, wa, wb, d * W1 / (W1 + W2)); turnSeg(e, f, we, wf, -d * W2 / (W1 + W2)); break; }
      }
    }
  }
  for (const c of n.cons) if (c.type === 'tan' && !c.off) { // la poignée s'aligne sur le côté qui ne peut pas tourner
    const q = m.get(c.p[0]), t = sides(q.s, q.i), p = t.p; if (!t.inD || !t.outD) continue;
    const L = v => Math.hypot(v.x, v.y) || 1, li = Math.hypot(p.ix, p.iy), lo = Math.hypot(p.ox, p.oy);
    let dir; if (t.inH && t.outH) dir = hand?.p === p ? (hand.side === 'o' ? t.outD : t.inD) : { x: t.inD.x / L(t.inD) + t.outD.x / L(t.outD), y: t.inD.y / L(t.inD) + t.outD.y / L(t.outD) };
    else dir = t.inH ? t.outD : t.inD; const l = L(dir), u = { x: dir.x / l, y: dir.y / l };
    if (t.inH) { p.ix = -u.x * li; p.iy = -u.y * li; } if (t.outH) { p.ox = u.x * lo; p.oy = u.y * lo; } if (t.inH && t.outH && p.k === 'c') p.k = 'a';
  }
  const ok = n.cons.every(c => c.off || residual(c, m) <= .05);
  return ok || !held.size ? ok : solveCons(n, new Set(), hand); // position impossible : le point saisi glisse vers la plus proche qui convient
}
const solveAll = (held, hand) => editable().forEach(n => solveCons(n, held, hand));

// ---------- Créer une contrainte depuis les points sélectionnés ----------
// Les points d'un même tracé, dans l'ordre de la sélection ; les segments = paires de points voisins
function pickedPts() {
  const ps = [...S.pts].map(ptOf).filter(Boolean); if (!ps.length) return null; const n = ps[0].node; if (ps.some(q => q.node !== n)) return null;
  const segs = []; ps.forEach(a => ps.forEach(b => { const N = a.sub.pts.length; if (a.si === b.si && (b.i === a.i + 1 || (a.sub.closed && a.i === N - 1 && b.i === 0 && N > 2))) segs.push([a, b]); }));
  return { n, ps, segs };
}
function consFor(type) { const k = pickedPts(); if (!k) return null; const d = CONS[type];
  if (d.n === 1) return k.ps.length === 1 && (type !== 'tan' || (() => { const t = sides(k.ps[0].sub, k.ps[0].i); return t.inD && t.outD && (t.inH || t.outH); })()) ? [k.ps] : null;
  if (d.n === 2) return k.ps.length === 2 ? [k.ps] : null;
  return k.segs.length === 2 ? [k.segs.flat()] : null;
}
function addCons(type) {
  const k = pickedPts(), f = consFor(type); if (!f) return toast(CONS_HELP[type]); const n = nodeOf(k.n.id), q = f[0].map(o => n.subs[o.si].pts[o.i]), c = { type, p: q.map(cidOf) };
  if (type === 'dist') c.v = round(dist(q[0], q[1]), 2);
  if (type === 'sym') { const dx = Math.abs(q[0].x - q[1].x), dy = Math.abs(q[0].y - q[1].y); c.axis = dx >= dy ? 'v' : 'h'; c.c = c.axis === 'v' ? (q[0].x + q[1].x) / 2 : (q[0].y + q[1].y) / 2; }
  const before = clone(n.subs); n.cons = [...(n.cons || []), c]; const ok = solveCons(n, new Set(type === 'fix' ? [] : c.p.slice(0, c.p.length / 2 || 1)));
  if (!ok) { n.subs = before; c.off = true; solveCons(n); toast('Cette contrainte contredit les autres : elle reste en rouge, sans effet, jusqu’à ce que tu en retires une.'); }
  n.subs.forEach(autoSmooth); commit(`Contrainte : ${CONS[type].name.toLowerCase()}`);
}
const CONS_HELP = { fix: 'Sélectionne un point', tan: 'Sélectionne un point entre une courbe et un autre segment', coinc: 'Sélectionne deux points', hor: 'Sélectionne deux points', ver: 'Sélectionne deux points', dist: 'Sélectionne deux points', sym: 'Sélectionne deux points', par: 'Sélectionne deux segments (leurs quatre points, ou trois s’ils se touchent)', perp: 'Sélectionne deux segments', eq: 'Sélectionne deux segments' };

// ---------- Badges sur le dessin ----------
function drawCons(ctx, n) {
  if (!n.cons?.length) return; const m = consPts(n), bad = consBad(n), seen = new Map();
  ctx.save(); ctx.font = '600 11px "Plex Cond", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const badge = (at, txt, red) => { const key = Math.round(at.x / 8) + ',' + Math.round(at.y / 8), k = seen.get(key) || 0; seen.set(key, k + 1); const x = at.x + k * 18, y = at.y, w = Math.max(16, ctx.measureText(txt).width + 8);
    ctx.fillStyle = red ? ROUGE : '#fff'; ctx.strokeStyle = red ? ROUGE : BLEU; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 8, w, 16, 3); ctx.fill(); ctx.stroke(); ctx.fillStyle = red ? '#fff' : BLEU; ctx.fillText(txt, x, y + .5); };
  const off = (a, b, d = 13) => { const A = toScr(a), B = toScr(b), l = dist(A, B) || 1; return { x: (A.x + B.x) / 2 + (B.y - A.y) / l * d, y: (A.y + B.y) / 2 - (B.x - A.x) / l * d }; };
  n.cons.forEach((c, i) => { if (!consAlive(c, m)) return; const P = c.p.map(k => m.get(k).p), red = bad.has(i), t = c.type === 'dist' ? fmt(c.v) : CONS[c.type].mark;
    if (P.length === 1) { const s = toScr(P[0]); badge({ x: s.x + 14, y: s.y - 14 }, t, red); }
    else if (P.length === 2) { if (c.type === 'dist' || c.type === 'sym') { ctx.strokeStyle = red ? ROUGE : BLEU; ctx.setLineDash([3, 3]); line(ctx, toScr(P[0]), toScr(P[1])); ctx.setLineDash([]); } badge(c.type === 'coinc' ? { x: toScr(P[0]).x + 14, y: toScr(P[0]).y + 14 } : off(P[0], P[1]), t, red); }
    else { badge(off(P[0], P[1]), t, red); badge(off(P[2], P[3]), t, red); }
  });
  ctx.restore();
}
const fmt = v => String(round(v, 1)).replace('.', ',');

// ---------- Panneau ----------
function consBody(n) { // contenu de la carte « Contraintes » des modificateurs
  const L = n.cons || [], m = consPts(n), bad = consBad(n), mine = [...S.pts].some(k => k.startsWith(n.id + '|'));
  const btn = t => el('button', { class: 'btn contrainte', type: 'button', disabled: !mine || !consFor(t), title: CONS_HELP[t], onclick: () => addCons(t) }, el('b', {}, CONS[t].mark || '↔'), CONS[t].name);
  return [
    el('div', { class: 'grille-cons' }, Object.keys(CONS).map(btn)),
    !mine && el('p', { class: 'vide' }, 'Choisis des points avec la sélection directe (A), puis une contrainte. Maj + clic pour en prendre plusieurs.'),
    L.map((c, i) => consAlive(c, m) && el('div', { class: 'rangee cons-ligne' + (bad.has(i) ? ' conflit' : '') }, el('span', { class: 'nom-effet' }, CONS[c.type].name, c.off ? ' (en conflit, ignorée)' : bad.has(i) ? ' (non tenue)' : ''),
      c.type === 'dist' && num('Valeur', c.v, v => { if (!(v > 0)) return; const q = nodeOf(n.id); q.cons[i].v = v; solveCons(q, new Set(c.p.slice(0, 1))); q.subs.forEach(autoSmooth); commit('Cote'); }, { min: .01, key: 'cv' + i }),
      ib('minus', `Retirer : ${CONS[c.type].name}`, () => edit('Retirer une contrainte', q => { q.cons.splice(i, 1); q.cons.forEach(z => { if (z.off) { const keep = clone(q.subs); delete z.off; if (!solveCons(q)) { q.subs = keep; z.off = true; } } }); solveCons(q); }, q => q.id === n.id))))];
}
