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
  for (let i = 0, guard = 0; i < segCount(sub) && guard < 400; guard++) { if (bezLen(seg(sub, i)) > maxLen) insertPoint(sub, i, .5); else i++; }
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
S.distort = 'free';
tools.distort = {
  name: 'Déformation libre', key: 'shift+d', cursor: 'default',
  help: 'Glisse un coin du cadre. Mode Perspective (ou Maj) : le coin voisin bouge en miroir. Entrée valide.',
  stamp: () => [...S.sel].sort().join() + '@' + hist.cur,
  quad() {
    if (this.k !== this.stamp()) { const b = unionBox(selected().map(bounds)); this.q = b && b.w > 0 && b.h > 0 ? [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }] : null; this.k = this.stamp(); }
    return this.q;
  },
  corner(s) { const q = this.quad(), tol = matchMedia('(pointer: coarse)').matches ? 16 : 9; return q ? q.findIndex(c => dist(toScr(c), s) < tol) : -1; },
  hover(p, s) { return this.corner(s) >= 0 ? 'move' : 'default'; },
  down(e, p, s) {
    const i = this.corner(s);
    if (i >= 0) { D = { mode: 'corner', i, q0: this.q.map(c => ({ ...c })), p0: p }; return; }
    const h = hitAt(p); if (h) setSel([h.id]); else setSel([]); this.k = null; refresh();
  },
  move(e, p) {
    if (!D) return;
    if (!D.orig) { // premier mouvement : les formes deviennent des tracés, découpés assez finement
      if (dist(p, D.p0) * S.view.z < 2) return;
      const b = unionBox(selected().map(bounds)), skipped = new Set(); D.max = Math.max(4, Math.hypot(b.w, b.h) / 10);
      selected().forEach(n => distortLeaf(n, [1, 0, 0, 0, 1, 0, 0, 0, 1], D.max, skipped));
      if (skipped.size) toast('Le texte, les images et les symboles ne se déforment pas : convertis-les d’abord en tracés');
      D.orig = selected().map(clone);
    }
    const q = D.q0.map(c => ({ ...c })), t = snapPt(p, e), dx = t.x - D.q0[D.i].x, dy = t.y - D.q0[D.i].y;
    q[D.i] = { x: t.x, y: t.y };
    if (S.distort === 'persp' || e.shiftKey) { // perspective : le voisin sur le même bord bouge en miroir
      const horiz = Math.abs(dx) >= Math.abs(dy), j = horiz ? [1, 0, 3, 2][D.i] : [3, 2, 1, 0][D.i];
      q[D.i] = horiz ? { x: D.q0[D.i].x + dx, y: D.q0[D.i].y } : { x: D.q0[D.i].x, y: D.q0[D.i].y + dy };
      q[j] = horiz ? { x: D.q0[j].x - dx, y: D.q0[j].y } : { x: D.q0[j].x, y: D.q0[j].y - dy };
    }
    const H = homog(D.q0, q); if (!H) return; D.q = q; D.did = true;
    D.orig.forEach(o => { const n = nodeOf(o.id); if (!n) return; const c = clone(o); distortLeaf(c, H, Infinity, new Set()); Object.assign(n, c); });
    refresh({ ui: false });
  },
  up() {
    const d = D; D = null; snapLines = []; if (!d?.did) return;
    commit(S.distort === 'persp' ? 'Perspective' : 'Déformation libre'); this.q = d.q; this.k = this.stamp();
  },
  overlay(ctx) {
    const q = this.quad(); if (!q) return; const s = q.map(toScr), H = homog([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], q);
    ctx.save(); ctx.strokeStyle = BLEU; ctx.lineWidth = 1;
    if (H) { ctx.globalAlpha = .45; for (const t of [1 / 3, 2 / 3]) { line(ctx, toScr(hApp(H, { x: t, y: 0 })), toScr(hApp(H, { x: t, y: 1 }))); line(ctx, toScr(hApp(H, { x: 0, y: t })), toScr(hApp(H, { x: 1, y: t }))); } ctx.globalAlpha = 1; }
    ctx.lineWidth = 1.5; ctx.beginPath(); s.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.stroke();
    s.forEach(p => { ctx.fillStyle = '#fff'; ctx.fillRect(p.x - 5, p.y - 5, 10, 10); ctx.strokeRect(p.x - 5, p.y - 5, 10, 10); });
    ctx.restore();
  },
  opts() {
    const re = () => renderUI();
    return [el('div', { class: 'seg' }, [['free', 'Libre'], ['persp', 'Perspective']].map(([v, l]) => el('button', { type: 'button', 'aria-pressed': String(S.distort === v), onclick: () => { S.distort = v; re(); } }, l))),
      S.sel.size ? el('button', { class: 'btn', type: 'button', title: 'Repartir d’un cadre droit autour de la sélection', onclick: () => { this.k = null; refresh(); } }, 'Recadrer') : null,
      S.sel.size ? el('button', { class: 'btn plein', type: 'button', onclick: () => setTool('select') }, 'Valider') : el('span', { class: 'vide' }, 'Clique l’objet à déformer')].filter(Boolean);
  },
};
addEventListener('keydown', e => {
  if (S.tool !== 'distort' || e.key !== 'Enter' || typing(e) || document.querySelector('dialog[open], .pop')) return;
  e.preventDefault(); setTool('select');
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
