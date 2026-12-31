// Canevas, vue, magnétisme, poignées et outils de dessin.
'use strict';

const $ = s => document.querySelector(s);
const vue = $('#vue'), dessus = $('#dessus'), scene = $('#scene');
const vctx = vue.getContext('2d'), octx = dessus.getContext('2d');
const RULER = 20;
const BLEU = '#1D6BE0', ROUGE = '#E0392B';

// ---------- Vue ----------
const toDoc = p => ({ x: (p.x - S.view.x) / S.view.z, y: (p.y - S.view.y) / S.view.z });
const toScr = p => ({ x: p.x * S.view.z + S.view.x, y: p.y * S.view.z + S.view.y });
function zoomAt(f, c = { x: vue.clientWidth / 2, y: vue.clientHeight / 2 }) {
  const z = clamp(S.view.z * f, 0.02, 64), k = z / S.view.z;
  S.view = { z, x: c.x - (c.x - S.view.x) * k, y: c.y - (c.y - S.view.y) * k };
  refresh();
}
function fitBox(b, pad = 48) {
  if (!b) return;
  const W = vue.clientWidth - RULER, H = vue.clientHeight - RULER;
  const z = clamp(Math.min((W - 2 * pad) / (b.w || 1), (H - 2 * pad) / (b.h || 1)), 0.02, 64);
  S.view = { z, x: RULER + W / 2 - (b.x + b.w / 2) * z, y: RULER + H / 2 - (b.y + b.h / 2) * z };
  refresh();
}
const fitAll = () => fitBox(unionBox(doc.boards), vue.clientWidth < 700 ? 16 : 48);

let raf = 0, uiDirty = false;
function refresh({ ui = true } = {}) {
  if (doc) globalThis.solveJoints?.();
  uiDirty ||= ui;
  if (!raf) raf = requestAnimationFrame(() => {
    raf = 0; if (!doc) return; if (S.editing) scene.querySelector('.saisie')?.place?.(); paint(); // texte en cours d'écriture : alignement, corps, police… suivent tout de suite
    if (uiDirty) { uiDirty = false; renderUI(); if (!D) hint(); }
  });
}
function paint() {
  const dpr = devicePixelRatio || 1, W = scene.clientWidth, H = scene.clientHeight;
  if (!W || !H) return;
  for (const c of [vue, dessus]) if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  vctx.setTransform(1, 0, 0, 1, 0, 0); vctx.clearRect(0, 0, vue.width, vue.height);
  const { z, x, y } = S.view;
  drawDoc(vctx, [z * dpr, 0, 0, z * dpr, x * dpr, y * dpr], { outline: S.outline });
  if ((S.proof || S.gamut) && !S.outline) proofCanvas(vue, { proof: S.proof, gamut: S.gamut });
  paintOverlay();
}
function paintOverlay() {
  const dpr = devicePixelRatio || 1, W = scene.clientWidth, H = scene.clientHeight;
  octx.setTransform(dpr, 0, 0, dpr, 0, 0); octx.clearRect(0, 0, W, H);
  drawOverlay(octx, W, H);
}

// ---------- Surcouche ----------
const colorOf = n => n.type === 'pixel' ? ROUGE : BLEU;
function traceScr(ctx, subs, M = ID) {
  const { z, x, y } = S.view;
  return toPath2D(mapSubs(subs, mul([z, 0, 0, z, x, y], M)));
}
function dot(ctx, p, r, fill, stroke, square) {
  ctx.beginPath(); square ? ctx.rect(p.x - r, p.y - r, 2 * r, 2 * r) : ctx.arc(p.x, p.y, r, 0, 7);
  ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.stroke();
}
function line(ctx, a, b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
function outlineNode(ctx, n, M = ID) {
  if (n.type === 'group') { for (const R of repMats(n)) n.children.forEach(c => !c.hidden && outlineNode(ctx, c, mul(M, R))); return; }
  if (n.type === 'symbol') { inside(() => expand(n).forEach(c => !c.hidden && c.type !== 'adjust' && outlineNode(ctx, c, mul(M, n.m)))); return; }
  if (n.type === 'text') {
    if (n.onPath) return;
    const b = textBox(n), a = app(n.m, { x: b.x, y: 0 }), c = app(n.m, { x: b.x + b.w, y: 0 });
    line(ctx, toScr(app(M, a)), toScr(app(M, c))); return;
  }
  if (n.type === 'bool') n.children.forEach(c => { ctx.save(); ctx.globalAlpha = 0.45; ctx.stroke(traceScr(ctx, geom(c), M)); ctx.restore(); });
  ctx.stroke(traceScr(ctx, geom(n), M));
}

let snapLines = [];
function drawOverlay(ctx, W, H) {
  ctx.lineWidth = 1; ctx.setLineDash([]);
  // noms des plans de travail
  ctx.font = '500 12px "Plex Cond", sans-serif'; ctx.fillStyle = cssVar('--gris');
  if (S.view.z * Math.max(...doc.boards.map(b => b.w)) > 120) doc.boards.forEach(b => { const p = toScr(b); ctx.fillText(b.name, p.x, p.y - 7); });
  drawGrids(ctx);
  ctx.strokeStyle = '#1AA6B8';
  doc.guides.forEach(g => { const p = toScr({ x: g.v, y: g.v }); g.axis === 'x' ? line(ctx, { x: p.x + .5, y: 0 }, { x: p.x + .5, y: H }) : line(ctx, { x: 0, y: p.y + .5 }, { x: W, y: p.y + .5 }); });

  if (doc.edit?.kind === 'pattern') { const b = doc.boards[0], q = toScr(b); ctx.strokeStyle = BLEU; ctx.setLineDash([5, 4]); ctx.strokeRect(q.x, q.y, b.w * S.view.z, b.h * S.view.z); ctx.setLineDash([]); }
  pixelOverlay(ctx);
  const sel = selected();
  for (const n of sel) { ctx.strokeStyle = colorOf(n); outlineNode(ctx, n); }
  if (S.tool === 'select' && sel.length && !S.editing) drawFrame(ctx);
  drawAxis(ctx, W, H);
  if (['direct', 'pen', 'curve', 'scissors'].includes(S.tool)) sel.forEach(n => drawPoints(ctx, n));
  if (S.tool === 'direct' && !D) drawCornerWidgets(ctx);
  drawJoints(ctx); drawProp(ctx);
  if (S.tool !== 'mesh' && S.tool !== 'distort') sel.forEach(n => { if (meshPending(n)) tools.mesh.draw(ctx, n, false); }); // la grille de déformation cache celle du filet ; une seule grille à la fois // filet pas encore validé : sa grille reste visible tant que l'objet est sélectionné
  if (S.scope) { const b = bounds(nodeOf(S.scope)); if (b) { ctx.strokeStyle = BLEU; ctx.setLineDash([2, 4]); const a = toScr(b); ctx.strokeRect(a.x - 6, a.y - 6, b.w * S.view.z + 12, b.h * S.view.z + 12); ctx.setLineDash([]); } }
  ctx.strokeStyle = '#D6249F'; snapLines.forEach(l => line(ctx, toScr(l[0]), toScr(l[1])));
  tools[S.tool].overlay?.(ctx);
  if (typeof modalOverlay === 'function') modalOverlay(ctx, W, H);
  if (typeof grainOverlay === 'function') grainOverlay(ctx);
  if (S.rulers) drawRulers(ctx, W, H);
  if (S.proof || S.gamut) { const t = [S.proof && 'Épreuve CMJN, papier couché', S.gamut && 'alerte de gamme'].filter(Boolean).join(', '); ctx.font = '500 12px "Plex Cond", sans-serif'; const w = ctx.measureText(t).width + 16; const ty = (S.rulers ? RULER : 0) + 10; ctx.fillStyle = ROUGE; ctx.fillRect(W - w - 12, ty, w, 20); ctx.fillStyle = '#fff'; ctx.fillText(t.charAt(0).toUpperCase() + t.slice(1), W - w - 4, ty + 14); }
}
function drawRulers(ctx, W, H) {
  const { z, x, y } = S.view, step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find(s => s * z >= 56) || 10000;
  ctx.fillStyle = cssVar('--panneau'); ctx.fillRect(0, 0, W, RULER); ctx.fillRect(0, 0, RULER, H);
  const b = unionBox(selected().map(bounds));
  if (b) { ctx.fillStyle = cssVar('--creux'); ctx.fillRect(b.x * z + x, 0, b.w * z, RULER); ctx.fillRect(0, b.y * z + y, RULER, b.h * z); }
  ctx.strokeStyle = cssVar('--trait'); ctx.fillStyle = cssVar('--gris'); ctx.font = '11px "Plex Cond", sans-serif';
  const sub = step / 5;
  for (let v = Math.floor(-x / z / sub) * sub; v * z + x < W; v += sub) {
    const s = Math.round(v * z + x) + .5, major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    line(ctx, { x: s, y: major ? 6 : 15 }, { x: s, y: RULER }); if (major) ctx.fillText(round(v), s + 3, 12);
  }
  for (let v = Math.floor(-y / z / sub) * sub; v * z + y < H; v += sub) {
    const s = Math.round(v * z + y) + .5, major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    line(ctx, { x: major ? 6 : 15, y: s }, { x: RULER, y: s });
    if (major) { ctx.save(); ctx.translate(12, s - 3); ctx.rotate(-Math.PI / 2); ctx.fillText(round(v), 0, 0); ctx.restore(); }
  }
  ctx.fillStyle = cssVar('--panneau'); ctx.fillRect(0, 0, RULER, RULER);
}

// ---------- Cadre de transformation ----------
function frame(sel = selected()) {
  sel = sel.filter(n => n.type !== 'adjust' && !(n.type === 'text' && n.onPath));
  if (!sel.length) return null;
  const n = sel[0];
  if (sel.length === 1 && n.m) return { M: n.m, b: n.type === 'text' ? textBox(n) : n.type === 'symbol' ? symBox(n) : { x: 0, y: 0, w: n.w, h: n.h }, sel };
  const b = unionBox(sel.map(bounds));
  return b && { M: ID, b, sel };
}
const isSimpleLine = n => { if (!VEC(n) || n.children) return false; const g = geom(n); return g.length === 1 && !g[0].closed && g[0].pts.length === 2; };
const HANDLES = [[0, 0], [.5, 0], [1, 0], [1, .5], [1, 1], [.5, 1], [0, 1], [0, .5]];
const hPos = (f, [u, v]) => app(f.M, { x: f.b.x + f.b.w * u, y: f.b.y + f.b.h * v });
function drawFrame(ctx) {
  const f = frame(); if (!f) return;
  const c = f.sel.every(isPixel) ? ROUGE : BLEU, q = HANDLES.map(h => toScr(hPos(f, h)));
  ctx.strokeStyle = c; ctx.beginPath(); [0, 2, 4, 6].forEach((i, k) => k ? ctx.lineTo(q[i].x, q[i].y) : ctx.moveTo(q[i].x, q[i].y)); ctx.closePath(); ctx.stroke();
  visibleHandles(f, q).forEach(i => dot(ctx, q[i], 3.5, '#fff', c, true));
  const rh = rotHandle(f); ctx.strokeStyle = c; line(ctx, rh.a, rh.k); dot(ctx, rh.k, 5, '#fff', c);
  ctx.beginPath(); ctx.arc(rh.k.x, rh.k.y, 2.2, -2.6, 1.6); ctx.stroke();
  const r = radiusHandle(f); if (r) dot(ctx, toScr(r), 4, '#fff', c);
}
// Poignée de rotation : une pastille reliée au milieu du bord haut, à l'extérieur du cadre
function rotHandle(f) {
  const t = toScr(hPos(f, [.5, 0])), c = toScr(hPos(f, [.5, .5])); let dx = t.x - c.x, dy = t.y - c.y, l = Math.hypot(dx, dy);
  if (l < 1) { const r = toScr(hPos(f, [1, .5])); dx = r.y - c.y; dy = c.x - r.x; l = Math.hypot(dx, dy); if (l < 1) { dx = 0; dy = -1; l = 1; } }
  const k = matchMedia('(pointer: coarse)').matches ? 34 : 26; return { a: t, k: { x: t.x + dx / l * k, y: t.y + dy / l * k } };
}
const visibleHandles = (f, q) => HANDLES.map((_, i) => i).filter(i => i % 2 === 0 || (i % 4 === 1 ? dist(q[0], q[2]) > 40 : dist(q[0], q[6]) > 40));
// Poignée d'arrondi des rectangles
function radiusHandle(f) {
  const n = f.sel[0];
  if (f.sel.length !== 1 || n.type !== 'shape' || n.kind !== 'rect') return null;
  if (Math.min(n.w, n.h) * S.view.z < 50) return null;
  const d = clamp(Math.max(n.r, 14 / S.view.z), 0, Math.min(n.w, n.h) / 2);
  return app(n.m, { x: d, y: d });
}
// Point dans le cadre de sélection (cadre tourné compris), avec quelques pixels de marge pour attraper son trait
function inFrame(p) {
  const f = frame(); if (!f) return false; const q = app(inv(f.M), p), k = Math.hypot(f.M[0], f.M[1]) || 1, t = 4 / S.view.z / k;
  return q.x >= f.b.x - t && q.x <= f.b.x + f.b.w + t && q.y >= f.b.y - t && q.y <= f.b.y + f.b.h + t;
}
function hitFrame(s) {
  const f = frame(); if (!f) return null;
  const r = radiusHandle(f); if (r && dist(toScr(r), s) < 7) return { f, kind: 'radius' };
  const q = HANDLES.map(h => toScr(hPos(f, h)));
  const tol = matchMedia('(pointer: coarse)').matches ? 14 : 7;
  if (dist(rotHandle(f).k, s) < tol + 2) return { f, kind: 'rotate', i: -1 };
  for (const i of visibleHandles(f, q)) if (dist(q[i], s) < tol) return { f, kind: 'scale', i };
  const c = toScr(hPos(f, [.5, .5]));
  for (const i of [0, 2, 4, 6]) if (dist(q[i], s) < 24 && dist(s, c) > dist(q[i], c)) return { f, kind: 'rotate', i };
  return null;
}
// ---------- Barre d'axe de la symétrie vivante ----------
// Visible dès qu'une symétrie vivante est sélectionnée (ou qu'on édite dedans). On la glisse n'importe où (X et Y),
// Maj la déplace seulement en travers de l'axe ; la pastille au bout la fait tourner (Maj : par 15°).
const AXE = '#C2185B';
function mirrorGroup() {
  for (const id of [...S.sel, S.scope]) { if (!id) continue; for (let n = nodeOf(id); n; n = locate(n.id)?.parent) if (n.rep?.mode === 'mirror') return n; }
  return null;
}
function axisGeom(g) { const a = g.rep.angle * Math.PI / 180, d = { x: Math.cos(a), y: Math.sin(a) }, c = toScr({ x: g.rep.cx, y: g.rep.cy }); return { c, d, k: { x: c.x + d.x * 64, y: c.y + d.y * 64 } }; }
function axisHit(s) {
  const g = mirrorGroup(); if (!g || S.tool === 'hand') return null; const { c, d, k } = axisGeom(g), tol = matchMedia('(pointer: coarse)').matches ? 14 : 7;
  const mode = dist(s, k) < tol + 2 ? 'rotate' : Math.abs((s.x - c.x) * -d.y + (s.y - c.y) * d.x) < tol - 1 ? 'move' : null;
  if (mode === 'move' && S.tool === 'select' && hitFrame(s)) return null; // les poignées du cadre passent avant la barre
  return mode && { g, mode, rep0: { ...g.rep }, s0: s };
}
function axisMove(a, p, e) {
  const r = a.g.rep, z = S.view.z;
  if (a.mode === 'rotate') {
    const c = { x: r.cx, y: r.cy }; let deg = Math.atan2(p.y - c.y, p.x - c.x) * 180 / Math.PI;
    deg = e.shiftKey ? Math.round(deg / 15) * 15 : Math.abs(deg - Math.round(deg / 45) * 45) < 2.5 ? Math.round(deg / 45) * 45 : deg; // aimanté sur les 45° à 2,5° près
    r.angle = round(((deg % 180) + 180) % 180, 2); hint(`Axe à ${String(r.angle).replace('.', ',')}°`);
  } else {
    const s = toScr(p); let dx = (s.x - a.s0.x) / z, dy = (s.y - a.s0.y) / z;
    if (e.shiftKey) { const n = { x: -Math.sin(r.angle * Math.PI / 180), y: Math.cos(r.angle * Math.PI / 180) }, t = dx * n.x + dy * n.y; dx = n.x * t; dy = n.y * t; } // en travers de l'axe seulement
    let q = { x: a.rep0.cx + dx, y: a.rep0.cy + dy }; if (!e.shiftKey) q = snapPt(q, e);
    r.cx = round(q.x, 2); r.cy = round(q.y, 2); hint(`Axe en ${Math.round(r.cx)}, ${Math.round(r.cy)}`);
  }
  refresh({ ui: false });
}
function drawAxis(ctx, W, H) {
  const g = mirrorGroup(); if (!g) return; const { c, d, k } = axisGeom(g), L = W + H;
  ctx.save(); ctx.strokeStyle = AXE; ctx.lineWidth = 1.5; ctx.setLineDash([10, 4, 2, 4]);
  line(ctx, { x: c.x - d.x * L, y: c.y - d.y * L }, { x: c.x + d.x * L, y: c.y + d.y * L }); ctx.setLineDash([]);
  dot(ctx, c, 5, '#fff', AXE); dot(ctx, k, 6, AXE, '#fff');
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(k.x, k.y, 2.6, -2.6, 1.6); ctx.stroke(); ctx.restore();
}
const ROT_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M18.5 9A7 7 0 1 0 19 14" stroke="#fff" stroke-width="4"/><path d="M19.5 4.5V9.5H14.5" stroke="#fff" stroke-width="4"/><path d="M18.5 9A7 7 0 1 0 19 14" stroke="#17242E" stroke-width="1.8"/><path d="M19.5 4.5V9.5H14.5" stroke="#17242E" stroke-width="1.8"/></g></svg>')}") 12 12, grab`;
const RESIZE = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
function frameCursor(h) {
  if (h.kind === 'rotate') return ROT_CURSOR;
  if (h.kind === 'radius') return 'pointer';
  const c = toScr(hPos(h.f, [.5, .5])), p = toScr(hPos(h.f, HANDLES[h.i]));
  return RESIZE[((Math.round(Math.atan2(p.y - c.y, p.x - c.x) / (Math.PI / 4)) % 4) + 4) % 4];
}

// ---------- Points et poignées ----------
const pid = (n, si, i) => `${n.id}|${si}|${i}`;
const ptOf = id => { const [n, s, i] = id.split('|'), node = nodeOf(n), sub = node?.subs?.[s]; return sub?.pts[i] ? { node, sub, si: +s, i: +i, p: sub.pts[i] } : null; };
const editable = () => { // tracés dont on peut modifier les points
  const o = []; const go = n => n.type === 'path' ? o.push(n) : n.type === 'bool' && n.children.forEach(go);
  selected().forEach(go); return o;
};
function handlesShown(n) {
  const o = [];
  n.subs?.forEach((s, si) => s.pts.forEach((p, i) => {
    const N = s.pts.length, near = [i, i - 1, i + 1].some(k => S.pts.has(pid(n, si, s.closed ? (k + N) % N : k)));
    if (!near && N > 1) return;
    if (p.ix || p.iy) o.push({ n, s, si, i, p, side: 'i', at: { x: p.x + p.ix, y: p.y + p.iy } });
    if (p.ox || p.oy) o.push({ n, s, si, i, p, side: 'o', at: { x: p.x + p.ox, y: p.y + p.oy } });
  }));
  return o;
}
function drawPoints(ctx, n) {
  if (n.type === 'bool') { n.children.forEach(c => drawPoints(ctx, c)); return; }
  if (n.type !== 'path') return;
  ctx.strokeStyle = BLEU;
  handlesShown(n).forEach(h => { const a = toScr(h.p), b = toScr(h.at); line(ctx, a, b); dot(ctx, b, 3, BLEU, BLEU); });
  n.subs.forEach((s, si) => s.pts.forEach((p, i) => {
    const on = S.pts.has(pid(n, si, i));
    dot(ctx, toScr(p), on ? 4 : 3.5, on ? BLEU : '#fff', BLEU, p.k === 'c');
  }));
  drawCons(ctx, n);
}
function setHandle(p, side, v, breakIt) {
  const o = side === 'o' ? 'i' : 'o';
  p[side + 'x'] = v.x; p[side + 'y'] = v.y;
  if (breakIt) { p.k = 'c'; return; }
  if (p.k === 'u') p.k = 'a';
  if (p.k === 's') { p[o + 'x'] = -v.x; p[o + 'y'] = -v.y; }
  if (p.k === 'a') { const l = Math.hypot(p[o + 'x'], p[o + 'y']), d = Math.hypot(v.x, v.y) || 1; p[o + 'x'] = -v.x / d * l; p[o + 'y'] = -v.y / d * l; }
}
function setKind(s, i, k) {
  const p = s.pts[i];
  if (k === 'c') { p.ix = p.iy = p.ox = p.oy = 0; p.k = 'c'; return; }
  p.r = 0;
  const flat = !(p.ix || p.iy || p.ox || p.oy);
  if (flat || k === 'u') { p.k = 'u'; autoSmooth(s); }
  p.k = k;
  if (k === 's' || k === 'a') { // aligne les deux poignées
    let tx = p.ox - p.ix, ty = p.oy - p.iy; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    let li = Math.hypot(p.ix, p.iy), lo = Math.hypot(p.ox, p.oy);
    if (k === 's') li = lo = (li + lo) / 2;
    p.ix = -tx * li; p.iy = -ty * li; p.ox = tx * lo; p.oy = ty * lo;
  }
}

// ---------- Détection sous le curseur ----------
function hitNode(n, p, tol, deep) {
  if (n.hidden || n.locked || n.type === 'adjust') return null;
  if (n.mask && n.mask.on !== false && n.mask.density === 1) { // une zone cachée ne se clique pas
    const c = canvasOf(n.mask), q = c && app(toPx(n.mask, c), p);
    if (q && q.x >= 0 && q.y >= 0 && q.x < c.width && q.y < c.height && c.getContext('2d').getImageData(q.x | 0, q.y | 0, 1, 1).data[3] > 250) return null;
  }
  if (n.type === 'group') {
    for (const M of repMats(n)) {
      const q = app(inv(M), p);
      if (n.clip && n.children.length) { const top = n.children.at(-1); if (!mctxIn(top, q)) continue; }
      for (let i = n.children.length - 1 - (n.clip ? 1 : 0); i >= 0; i--) { const h = hitNode(n.children[i], q, tol, deep); if (h) return deep || n.box ? h : n; } // une boîte laisse cliquer ce qu'elle contient
    }
    return null;
  }
  if (n.type === 'symbol') return hitSymbol(n, p, tol);
  if (n.type === 'text') {
    if (n.onPath) { const b = textBounds(n); return b && inBox(b, p) ? n : null; }
    return inBox(textBox(n), app(inv(n.m), p)) ? n : null;
  }
  if (n.type === 'pixel') {
    const q = app(inv(n.m), p); if (!inBox({ x: 0, y: 0, w: n.w, h: n.h }, q)) return null;
    const c = bitmaps.get(n.bmp)?.canvas; if (!c) return null;
    return c.getContext('2d').getImageData(clamp(q.x / n.w * c.width | 0, 0, c.width - 1), clamp(q.y / n.h * c.height | 0, 0, c.height - 1), 1, 1).data[3] > 8 ? n : null;
  }
  if (n.type === 'bool' && deep) for (let i = n.children.length - 1; i >= 0; i--) { const h = hitNode({ ...n.children[i], fills: [{}] }, p, tol, deep); if (h) return n.children[i]; }
  const path = toPath2D(geom(n));
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  if (n.fills.some(isOn) && mctx.isPointInPath(path, p.x, p.y, n.rule || 'nonzero')) return n;
  mctx.lineWidth = Math.max(2 * tol, ...n.strokes.filter(s => isOn(s) && !banded(s)).map(strokeMax)); mctx.setLineDash([]);
  if (n.strokes.some(s => isOn(s) && banded(s) && mctx.isPointInPath(toPath2D(bandSubs(geom(n), s)), p.x, p.y))) return n;
  return mctx.isPointInStroke(path, p.x, p.y) ? n : null;
}
const mctxIn = (n, p) => mctx.isPointInPath(toPath2D(geom(n)), p.x, p.y, n.rule || 'nonzero');
const ancestorSel = n => { for (let q = locate(n.id)?.parent; q; q = locate(q.id)?.parent) if (S.sel.has(q.id)) return true; return false; };
function hitAt(p, { deep = false, list = scopeList() } = {}) {
  const tol = 5 / S.view.z;
  for (let i = list.length - 1; i >= 0; i--) { const h = hitNode(list[i], p, tol, deep); if (h) return h; }
  return null;
}

// ---------- Magnétisme ----------
let snapT = null;
function snapTargets(exclude = new Set()) {
  const xs = [], ys = [], add = b => { if (b) for (const t of [0, .5, 1]) { xs.push({ v: b.x + b.w * t, b }); ys.push({ v: b.y + b.h * t, b }); } };
  doc.boards.forEach(add);
  doc.nodes.forEach(n => { if (!exclude.has(n.id) && !n.hidden) add(bounds(n)); });
  doc.guides.forEach(g => (g.axis === 'x' ? xs : ys).push({ v: g.v, b: null }));
  return { xs, ys };
}
function best(list, vals) {
  const tol = 6 / S.view.z; let r = null;
  for (const t of list) for (const v of vals) { const d = t.v - v; if (Math.abs(d) < tol && (!r || Math.abs(d) < Math.abs(r.d) - 1e-6)) r = { d, t }; }
  return r;
}
function snapBox(b, e, noGrid = false) { // renvoie le décalage à ajouter
  snapLines = [];
  if (!S.snap || e?.ctrlKey || e?.metaKey || !snapT) return { x: 0, y: 0 };
  const vx = [b.x, b.x + b.w / 2, b.x + b.w], vy = [b.y, b.y + b.h / 2, b.y + b.h], rx = best([...snapT.xs, ...(noGrid ? [] : gridNear('x', vx))], vx), ry = best([...snapT.ys, ...(noGrid ? [] : gridNear('y', vy))], vy);
  const dx = rx?.d || 0, dy = ry?.d || 0, far = 1e5;
  if (rx) { const o = rx.t.b, y0 = o ? Math.min(o.y, b.y + dy) : -far, y1 = o ? Math.max(o.y + o.h, b.y + dy + b.h) : far; snapLines.push([{ x: rx.t.v, y: y0 }, { x: rx.t.v, y: y1 }]); }
  if (ry) { const o = ry.t.b, x0 = o ? Math.min(o.x, b.x + dx) : -far, x1 = o ? Math.max(o.x + o.w, b.x + dx + b.w) : far; snapLines.push([{ x: x0, y: ry.t.v }, { x: x1, y: ry.t.v }]); }
  return { x: dx, y: dy };
}
// Un point : grille affichée et magnétisme actif, il va au croisement le plus proche ; un objet ou un repère
// tout proche (6 px à l'écran) passe avant, axe par axe. Ctrl libère le point.
function snapPt(p, e) {
  const g = S.snap && !(e?.ctrlKey || e?.metaKey) ? gridPoint(p) : null, d = snapBox({ ...p, w: 0, h: 0 }, e, !!g);
  if (!g) return { x: p.x + d.x, y: p.y + d.y };
  const q = { x: d.x ? p.x + d.x : g.x, y: d.y ? p.y + d.y : g.y }, k = 7 / S.view.z;
  snapLines.push([{ x: q.x - k, y: q.y }, { x: q.x + k, y: q.y }], [{ x: q.x, y: q.y - k }, { x: q.x, y: q.y + k }]); // petite croix sur le croisement
  return q;
}
const con45 = (a, p) => { const d = dist(a, p), t = Math.round(Math.atan2(p.y - a.y, p.x - a.x) / (Math.PI / 4)) * Math.PI / 4, l = Math.abs(Math.cos(t)) > .9 || Math.abs(Math.sin(t)) > .9 ? d : d; return { x: a.x + Math.cos(t) * l, y: a.y + Math.sin(t) * l }; };

// ---------- Outils ----------
const setSel = ids => { S.sel = new Set(ids); S.pts.clear(); refresh(); };
const newPaint = p => { const q = clone(p); if (q.type === 'pattern' && !(patDef(q.ref) && usable('pattern', patDef(q.ref)))) { q.type = 'solid'; q.color ||= '#2B5FB3'; } return q; };
const newFill = () => newPaint(S.fill);
const newStroke = () => newPaint(S.stroke);
const revert = () => { doc = clone(hist.nodes[hist.cur].doc); };
const hint = p => { const t = tools[S.tool]; $('#aide').textContent = p ?? (t.px && S.quick ? 'Le pinceau sélectionne, la gomme retire. Échap termine.' : t.px && maskNode() ? 'Le rouge montre ce qui est caché. X alterne entre cacher et révéler. Échap termine.' : t.help ?? ''); };

const tools = {};
let D = null; // glisser en cours

function addNode(n) { scopeList().push(n); return n; }

// Sélection : déplacer, redimensionner, pivoter
tools.select = {
  name: 'Sélection', key: 'v', cursor: 'default', help: 'Double-clic ou Tab : modifier les points. Double-clic sur un groupe pour y entrer. Alt + glisser duplique. Ctrl ou Maj sur une poignée : proportions gardées.',
  hover(p, s) { const h = hitFrame(s); return h?.kind === 'scale' && h.i % 2 === 1 && h.f.sel.length === 1 && isSimpleLine(h.f.sel[0]) ? 'move' : h ? frameCursor(h) : guideAt(s) && !hitAt(p) ? (guideAt(s).axis === 'x' ? 'col-resize' : 'row-resize') : 'default'; },
  down(e, p, s) {
    if (e.dbl) {
      const h = hitAt(p);
      if (h?.type === 'text') { editText(h); return; }
      if (h?.type === 'symbol') { enterEdit('symbol', h.ref, h.var); return; }
      if (h?.type === 'group') { S.scope = h.id; const c = hitAt(p, { list: h.children }); setSel(c ? [c.id] : []); return; }
      if (h && (h.type === 'path' || h.type === 'bool' || h.type === 'shape')) { setSel([h.id]); setTool('direct'); return; } // double-clic : on passe à ses points
      if (!h && S.scope) { S.scope = locate(S.scope)?.parent?.id || null; setSel([]); return; }
    }
    const fh = hitFrame(s);
    // ligne simple (deux points) : les carrés du milieu des bords la déplacent entière au lieu de l'étirer sur un axe
    if (fh?.kind === 'scale' && fh.i % 2 === 1 && fh.f.sel.length === 1 && isSimpleLine(fh.f.sel[0])) { D = { mode: 'move', p0: p, orig: null, moved: false, handle: true }; return; }
    if (fh) { D = { mode: fh.kind, ...fh, orig: fh.f.sel.map(clone), p0: p }; snapT = snapTargets(S.sel); return; }
    const h = hitAt(p);
    if (!h) {
      const g = guideAt(s);
      if (g) { D = { mode: 'guide', g }; return; }
      // un glisser n'importe où dans le cadre de sélection (vide ou trait du cadre) déplace la sélection, quelle qu'elle soit
      if (!e.shiftKey && inFrame(p)) { D = { mode: 'move', p0: p, orig: null, moved: false, inside: true }; return; }
      if (S.scope && !e.shiftKey) { const b = bounds(nodeOf(S.scope)); if (b && !inBox(b, p)) S.scope = null; }
      D = { mode: 'marquee', p0: p, p, keep: e.shiftKey ? new Set(S.sel) : new Set() }; if (!e.shiftKey) setSel([]); return;
    }
    if (e.shiftKey) { S.sel.has(h.id) ? S.sel.delete(h.id) : S.sel.add(h.id); refresh(); if (!S.sel.has(h.id)) return; }
    else if (!S.sel.has(h.id) && !ancestorSel(h)) setSel([h.id]); // dans une boîte ou un groupe sélectionné : on déplace le tout
    D = { mode: 'move', p0: p, orig: null, moved: false };
  },
  move(e, p) {
    if (!D) return;
    if (D.mode === 'marquee') {
      D.p = p; const b = boxOf([D.p0, p]);
      S.sel = new Set(D.keep); unbox(scopeList()).forEach(n => { if (n.hidden || n.locked) return; const q = bounds(n); if (q && hitsBox(q, b)) S.sel.add(n.id); });
    } else if (D.mode === 'guide') D.g.v = round(D.g.axis === 'x' ? p.x : p.y);
    else if (D.mode === 'move') {
      if (!D.moved) {
        if (dist(p, D.p0) * S.view.z < 3) return;
        D.moved = true;
        if (e.altKey) { D.dup = true; duplicateSel(0, 0, false); }
        D.orig = selected().map(clone); D.box = unionBox(D.orig.map(bounds)); snapT = snapTargets(S.sel);
      }
      let q = e.shiftKey ? con45(D.p0, p) : p, dx = q.x - D.p0.x, dy = q.y - D.p0.y;
      if (D.box) { const k = snapBox({ ...D.box, x: D.box.x + dx, y: D.box.y + dy }, e); if (!e.shiftKey || Math.abs(dx) > 1e-6) dx += k.x; if (!e.shiftKey || Math.abs(dy) > 1e-6) dy += k.y; }
      applyT(D.orig, mTrans(dx, dy)); hint(`${round(dx, 1)} × ${round(dy, 1)}`);
    } else if (D.mode === 'scale') scaleDrag(e, p);
    else if (D.mode === 'rotate') {
      const c = hPos(D.f, [.5, .5]); let a = (Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(D.p0.y - c.y, D.p0.x - c.x)) * 180 / Math.PI;
      if (e.shiftKey) { const a0 = D.orig.length === 1 ? angleOf(D.orig[0]) : 0; a = Math.round((a0 + a) / 15) * 15 - a0; }
      D.a = a; applyT(D.orig, mRot(a, c)); hint(`${round(((a % 360) + 540) % 360 - 180, 1)}°`);
    } else if (D.mode === 'radius') {
      const n = selected()[0], q = app(inv(n.m), p); n.r = round(clamp(Math.min(q.x, q.y), 0, Math.min(n.w, n.h) / 2), 1); hint(`Rayon ${n.r}`);
    }
    D.did = true; refresh({ ui: D.mode === 'marquee' });
  },
  up() {
    const d = D; D = null; snapLines = []; hint();
    if (!d) return;
    // simple clic sur un objet dont le filet n'est pas validé : retour à l'outil Filet (même s'il était déjà sélectionné)
    if (d.mode === 'move' && !d.moved && !d.inside && !d.handle) { const ns = selected(); if (ns.length === 1 && meshPending(ns[0])) { setTool('mesh'); S.meshObj = ns[0].id; renderUI(); refresh(); return; } }
    if (d.mode === 'move' && d.moved) commit(d.dup ? 'Dupliquer' : 'Déplacer');
    else if (d.mode === 'move' && d.inside) setSel([]); // simple clic dans le vide du cadre : on désélectionne, comme avant
    else if (d.mode === 'guide') { const s = toScr({ x: d.g.v, y: d.g.v }); if ((d.g.axis === 'x' ? s.x : s.y) < RULER) doc.guides = doc.guides.filter(g => g !== d.g); commit('Repère'); }
    else if (d.did && d.mode !== 'marquee' && d.mode !== 'move') commit({ scale: 'Redimensionner', rotate: 'Pivoter', radius: 'Arrondir' }[d.mode]);
    else refresh();
  },
  overlay(ctx) {
    if (D?.mode !== 'marquee') return;
    const b = boxOf([toScr(D.p0), toScr(D.p)]); ctx.strokeStyle = BLEU; ctx.fillStyle = 'rgba(29,107,224,.1)'; ctx.fillRect(b.x, b.y, b.w, b.h); ctx.strokeRect(b.x + .5, b.y + .5, b.w, b.h);
  },
};
function applyT(orig, T) { orig.forEach(o => { const n = nodeOf(o.id); if (!n) return; const c = clone(o); transform(c, T); Object.assign(n, c); }); }
function scaleDrag(e, p) {
  const { M, b } = D.f, [u, v] = HANDLES[D.i], o = D.orig[0], txt = D.orig.length === 1 && o.type === 'text', keep = e.shiftKey || e.ctrlKey || e.metaKey; // Maj ou Ctrl : proportions gardées
  // Ctrl sert aux proportions : le magnétisme reste actif
  if (D.f.M === ID || Math.abs(M[1]) < 1e-9) { p = snapPt(p, e.ctrlKey || e.metaKey ? { altKey: e.altKey } : e); if (u === .5) snapLines = snapLines.filter(l => l[0].y === l[1].y); if (v === .5) snapLines = snapLines.filter(l => l[0].x === l[1].x); }
  const q = app(inv(M), p), h = { x: b.x + b.w * u, y: b.y + b.h * v };
  const a = e.altKey ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : { x: b.x + b.w * (1 - u), y: b.y + b.h * (1 - v) };
  let sx = u === .5 || !b.w ? 1 : (q.x - a.x) / (h.x - a.x), sy = v === .5 || !b.h ? 1 : (q.y - a.y) / (h.y - a.y);
  if (txt && v === .5) { // côtés d'un texte : largeur du cadre, pas la taille des lettres
    const n = nodeOf(o.id), w = Math.max(o.size, b.w * Math.abs(sx)), c = clone(o); c.bw = w;
    const left = app(M, { x: u === 0 ? b.x + b.w - w : b.x, y: 0 }); c.m = [...M.slice(0, 4), left.x, left.y]; Object.assign(n, c); return;
  }
  if (keep || (txt && v !== .5)) { const k = u === .5 ? sy : v === .5 ? sx : Math.max(Math.abs(sx), Math.abs(sy)); sx = (u === .5 ? 1 : Math.sign(sx) || 1) * Math.abs(k); sy = (v === .5 ? 1 : Math.sign(sy) || 1) * Math.abs(k); }
  const lim = s => Math.abs(s) < 0.001 ? 0.001 : s;
  if (txt) { sx = Math.abs(sx); sy = Math.abs(sy); }
  applyT(D.orig, mul(M, mul(mScale(lim(sx), lim(sy), a), inv(M))));
  hint(`${round(b.w * Math.hypot(M[0], M[1]) * Math.abs(sx), 1)} × ${round(b.h * Math.hypot(M[2], M[3]) * Math.abs(sy), 1)}`);
}
const guideAt = s => doc.guides.find(g => Math.abs((g.axis === 'x' ? s.x - toScr({ x: g.v, y: 0 }).x : s.y - toScr({ x: 0, y: g.v }).y)) < 4);

// Sélection directe : points, poignées, segments
tools.direct = {
  name: 'Sélection directe', key: 'a', cursor: 'default', help: 'Glisser un segment le courbe. Double-clic sur un point change son type.',
  pick(s) {
    const tol = matchMedia('(pointer: coarse)').matches ? 14 : 7;
    for (const n of editable()) {
      for (const h of handlesShown(n)) if (dist(toScr(h.at), s) < tol) return { t: 'handle', h };
      for (let si = 0; si < n.subs.length; si++) for (let i = 0; i < n.subs[si].pts.length; i++) if (dist(toScr(n.subs[si].pts[i]), s) < tol) return { t: 'pt', n, si, i };
    }
    return null;
  },
  hover(p, s) { return cornerHit(s) ? 'pointer' : this.pick(s) ? 'move' : 'default'; },
  down(e, p, s) {
    const cw = cornerHit(s); if (cw) { D = { mode: 'corner', w: cw }; return; }
    const k = this.pick(s);
    if (k?.t === 'handle') { D = { mode: 'handle', h: k.h }; return; }
    if (k?.t === 'pt') {
      const id = pid(k.n, k.si, k.i), sub = k.n.subs[k.si];
      if (e.shiftKey) S.pts.has(id) ? S.pts.delete(id) : S.pts.add(id); else if (!S.pts.has(id)) S.pts = new Set([id]);
      // un double-clic ne convertit le point qu'au relâchement sans bouger : cliquer puis glisser vite déplace tous les points choisis
      D = { mode: 'pts', dbl: e.dbl && !e.shiftKey ? id : null, p0: p, orig: [...S.pts].map(q => { const o = ptOf(q); return { id: q, x: o.p.x, y: o.p.y }; }), ref: { x: sub.pts[k.i].x, y: sub.pts[k.i].y } }; propStart(D);
      snapT = snapTargets(S.sel); editable().forEach(n => n.subs.forEach((q, a) => q.pts.forEach((r, b) => { if (!S.pts.has(pid(n, a, b))) { const z = { x: r.x, y: r.y, w: 0, h: 0 }; snapT.xs.push({ v: r.x, b: z }); snapT.ys.push({ v: r.y, b: z }); } })));
      refresh(); return;
    }
    const near = editable().map(n => ({ n, h: nearestOn(n.subs, p) })).filter(o => o.h && o.h.d * S.view.z < 6)[0];
    if (near) {
      const { n, h } = near, sub = n.subs[h.sub];
      S.pts = new Set([pid(n, h.sub, h.seg), pid(n, h.sub, (h.seg + 1) % sub.pts.length)]);
      D = { mode: 'bend', sub, i: h.seg, t: clamp(h.t, .15, .85), p0: p, c: seg(sub, h.seg) }; refresh(); return;
    }
    const h = hitAt(p, { deep: true, list: doc.nodes });
    if (h?.type === 'shape' && !h.locked) { if (e.shiftKey) S.sel.add(h.id); else setSel([h.id]); shapesToPoints([nodeOf(h.id)]); renderUI(); refresh(); return; } // une forme cliquée en Sélection directe : ses points deviennent modifiables
    if (h) { if (e.shiftKey) { S.sel.add(h.id); refresh(); } else if (!S.sel.has(h.id) || h.type !== 'path') setSel([h.id]); else { S.pts.clear(); refresh(); } if (h.type === 'path') return; }
    if (h) return;
    D = { mode: 'marquee', p0: p, p, keep: e.shiftKey ? new Set(S.pts) : new Set() };
  },
  move(e, p) {
    if (!D) return; D.did = true; D.last = [e, p];
    if (D.mode === 'corner') { cornerDrag(D.w, p); refresh({ ui: false }); return; }
    if (D.mode === 'handle') { const { h } = D; let q = e.shiftKey ? con45(h.p, p) : p; setHandle(h.p, h.side, { x: q.x - h.p.x, y: q.y - h.p.y }, e.altKey); solveAll(new Set(), h); hint(`${round(dist(h.p, q), 1)} à ${round(-Math.atan2(q.y - h.p.y, q.x - h.p.x) * 180 / Math.PI, 1)}°`); }
    else if (D.mode === 'pts') {
      let q = e.shiftKey ? con45(D.p0, p) : p; const t = snapPt({ x: D.ref.x + q.x - D.p0.x, y: D.ref.y + q.y - D.p0.y }, e), dx = t.x - D.ref.x, dy = t.y - D.ref.y;
      D.snap ||= editable().filter(n => n.cons?.length).map(n => [n.id, n.subs.map(s => s.pts.map(q => [q.x, q.y]))]);
      D.snap.forEach(([id, z]) => nodeOf(id)?.subs.forEach((s, a) => s.pts.forEach((q, b) => { if (z[a]?.[b]) [q.x, q.y] = z[a][b]; })));
      D.orig.forEach(o => { const r = ptOf(o.id); if (r) { r.p.x = o.x + dx; r.p.y = o.y + dy; } }); propMove(D, dx, dy);
      solveAll(new Set([...S.pts].map(k => ptOf(k)?.p.cid).filter(Boolean)));
      editable().forEach(n => n.subs.forEach(autoSmooth)); hint(`${round(dx, 1)} × ${round(dy, 1)}`);
    } else if (D.mode === 'bend') { // la courbe suit le curseur
      const { sub, i, t, c } = D, a = sub.pts[i], b = sub.pts[(i + 1) % sub.pts.length], u = 1 - t, dx = p.x - D.p0.x, dy = p.y - D.p0.y;
      if (dist(p, D.p0) * S.view.z < 3) { D.did = false; return; }
      const line3 = isLine(c), c1 = line3 ? mid(c[0], c[3], 1 / 3) : c[1], c2 = line3 ? mid(c[0], c[3], 2 / 3) : c[2];
      const f = 1 / (3 * u * u * t + 3 * u * t * t) , w1 = u, w2 = t, k = f / (u * w1 + t * w2) * (u + t);
      const q1 = { x: c1.x + dx * k * w1, y: c1.y + dy * k * w1 }, q2 = { x: c2.x + dx * k * w2, y: c2.y + dy * k * w2 };
      setHandle(a, 'o', { x: q1.x - a.x, y: q1.y - a.y }); setHandle(b, 'i', { x: q2.x - b.x, y: q2.y - b.y }); solveAll();
    } else if (D.mode === 'marquee') {
      D.p = p; const b = boxOf([D.p0, p]); S.pts = new Set(D.keep);
      editable().forEach(n => n.subs.forEach((s, si) => s.pts.forEach((q, i) => { if (inBox(b, q)) S.pts.add(pid(n, si, i)); })));
    }
    refresh({ ui: D.mode === 'marquee' });
  },
  up() {
    const d = D; D = null; snapLines = []; hint(); if (!d) return;
    if (d.mode === 'marquee') { if (!d.did) setSel([]); refresh(); return; }
    if (d.mode === 'pts' && d.dbl && (!d.did || dist(d.last[1], d.p0) * S.view.z < 3)) { d.orig.forEach(q => { const r = ptOf(q.id); if (r) { r.p.x = q.x; r.p.y = q.y; } }); const o = ptOf(d.dbl); if (o) { setKind(o.sub, o.i, o.p.k === 'c' ? 's' : 'c'); S.pts = new Set([d.dbl]); commit('Convertir le point'); } return; }
    if (d.did) commit({ handle: 'Régler une poignée', pts: 'Déplacer des points', bend: 'Courber un segment', corner: 'Arrondir un coin' }[d.mode]);
  },
  overlay: ctx => tools.select.overlay(ctx),
};

// Plume et Courbure
let pen = null; // { id, si } tracé en cours
const penSub = () => { const n = pen && nodeOf(pen.id), s = n?.subs?.[pen.si]; if (!s || s.closed || !s.pts.length) { pen = null; return null; } return s; };
function endPen() {
  const s = penSub(); pen = null;
  if (s && s.pts.length < 2) { const l = [...S.sel][0], q = locate(l); if (q) { q.list.splice(q.i, 1); S.sel.clear(); commit('Terminer le tracé'); } }
  refresh();
}
function penTool(curve) {
  return {
    name: curve ? 'Courbure' : 'Plume', key: curve ? 'k' : 'p', cursor: 'crosshair',
    help: curve ? 'La courbe passe par chaque clic. Double-clic pose un angle. Entrée termine.' : 'Clic : angle. Glisser : courbe. Alt casse la poignée. Entrée termine.',
    mode(p, s) { // ce que ferait un clic ici
      const cur = penSub();
      if (cur) { if (cur.pts.length > 1 && dist(toScr(cur.pts[0]), s) < 9) return { t: 'close' }; if (dist(toScr(cur.pts.at(-1)), s) < 7) return { t: 'last' }; return { t: 'add' }; }
      for (const n of editable()) for (let si = 0; si < n.subs.length; si++) {
        const q = n.subs[si];
        for (let i = 0; i < q.pts.length; i++) if (dist(toScr(q.pts[i]), s) < 8) return !q.closed && (i === 0 || i === q.pts.length - 1) ? { t: 'continue', n, si, i } : { t: 'del', n, si, i };
        const h = nearestOn([q], p); if (h && h.d * S.view.z < 5) return { t: 'insert', n, si, h };
      }
      return { t: 'start' };
    },
    hover(p, s, e) {
      const m = this.mode(p, s); this.ghost = penSub() ? (e.shiftKey ? con45(penSub().pts.at(-1), p) : p) : null; this.m = m;
      hint({ close: 'Fermer le tracé', continue: 'Continuer ce tracé', del: 'Supprimer ce point', insert: 'Ajouter un point', last: 'Retirer la poignée sortante' }[m.t]);
      refresh({ ui: false }); return m.t === 'close' || m.t === 'del' ? 'pointer' : 'crosshair';
    },
    down(e, p, s) {
      const m = this.mode(p, s), cur = penSub(); snapT = snapTargets();
      if (curve && e.dbl && cur) { cur.pts.at(-1).k = 'c'; autoSmooth(cur); const l = cur.pts.at(-1); l.ix = l.iy = l.ox = l.oy = 0; commit('Point d’angle'); return; }
      if (m.t === 'del') { removePoint(m.n.subs[m.si], m.i); if (!m.n.subs[m.si].pts.length) m.n.subs.splice(m.si, 1); S.pts.clear(); commit('Supprimer un point'); return; }
      if (m.t === 'insert') { const i = insertPoint(m.n.subs[m.si], m.h.seg, m.h.t); S.pts = new Set([pid(m.n, m.si, i)]); commit('Ajouter un point'); return; }
      if (m.t === 'continue') { if (m.i === 0) { reverseSub(m.n.subs[m.si]); if (m.n.subs.length === 1) flipStrokes(m.n); } pen = { id: m.n.id, si: m.si }; S.pts = new Set([pid(m.n, m.si, m.n.subs[m.si].pts.length - 1)]); refresh(); return; }
      if (m.t === 'last') { const l = cur.pts.at(-1); l.ox = l.oy = 0; l.k = 'c'; D = { pt: l, sub: cur, out: true, label: 'Régler le point' }; refresh({ ui: false }); return; }
      if (m.t === 'close') { cur.closed = true; const f = cur.pts[0]; if (curve) autoSmooth(cur); D = { pt: f, sub: cur, close: true, label: 'Fermer le tracé' }; refresh({ ui: false }); return; }
      let q = cur && e.shiftKey ? con45(cur.pts.at(-1), p) : snapPt(p, e); snapLines = [];
      const pt = P(q.x, q.y, curve ? 'u' : 'c');
      let sub = cur;
      if (!cur) { const n = addNode(mkPath([{ closed: false, pts: [pt] }], [], [newStroke()])); pen = { id: n.id, si: 0 }; S.sel = new Set([n.id]); sub = n.subs[0]; } else cur.pts.push(pt);
      S.pts = new Set([`${pen.id}|${pen.si}|${sub.pts.length - 1}`]);
      if (curve) autoSmooth(sub);
      D = { pt, sub, label: cur ? 'Poser un point' : 'Commencer un tracé', p0: p }; refresh({ ui: false });
    },
    move(e, p) {
      if (!D || curve) return;
      const { pt } = D;
      if (keys.space) { pt.x += p.x - (D.last?.x ?? p.x); pt.y += p.y - (D.last?.y ?? p.y); D.last = p; refresh({ ui: false }); return; }
      D.last = p;
      const q = e.shiftKey ? con45(pt, p) : p, v = { x: q.x - pt.x, y: q.y - pt.y };
      if (Math.hypot(v.x, v.y) * S.view.z < 3) return;
      pt.ox = v.x; pt.oy = v.y;
      if (D.out || e.altKey) pt.k = 'c'; else { pt.k = 's'; pt.ix = -v.x; pt.iy = -v.y; }
      hint(`Poignée ${round(Math.hypot(v.x, v.y), 1)} à ${round(-Math.atan2(v.y, v.x) * 180 / Math.PI, 1)}°`); refresh({ ui: false });
    },
    up() { if (!D) return; const d = D; D = null; if (d.close) pen = null; hint(); commit(d.label); },
    overlay(ctx) {
      const s = penSub(); if (!s || !this.ghost || D) return;
      const l = s.pts.at(-1), g = this.m?.t === 'close' ? s.pts[0] : { ...P(this.ghost.x, this.ghost.y) };
      let tmp = { closed: false, pts: [{ ...l }, { ...g, ox: 0, oy: 0 }] };
      if (curve) { const c = clone(s); if (this.m?.t === 'close') c.closed = true; else c.pts.push(P(this.ghost.x, this.ghost.y, 'u')); autoSmooth(c); tmp = c; }
      ctx.strokeStyle = BLEU; ctx.globalAlpha = .6; ctx.stroke(traceScr(ctx, [tmp])); ctx.globalAlpha = 1;
    },
    leave: endPen,
  };
}
tools.pen = penTool(false); tools.curve = penTool(true);
const reverseSub = s => { s.pts.reverse(); s.pts.forEach(p => { [p.ix, p.iy, p.ox, p.oy] = [p.ox, p.oy, p.ix, p.iy]; }); };

// Crayon : main levée convertie en Bézier
tools.pencil = {
  name: 'Crayon', key: 'n', cursor: 'crosshair', help: 'Dessine à main levée. Reviens au départ pour fermer la forme.',
  down(e, p) { D = { pts: [p], q: p, pr: [e.pressure], pen: e.pointerType === 'pen' && S.pressure }; },
  move(e, p) { if (!D) return; const k = 1 - S.brush.smooth * .8; D.q = mid(D.q, p, k); if (dist(D.q, D.pts.at(-1)) * S.view.z > 1.5) { D.pts.push(D.q); D.pr.push(e.pressure); } refresh({ ui: false }); },
  up(e, p) {
    const d = D; D = null; if (!d || d.pts.length < 3) return;
    d.pts.push(p); d.pr.push(d.pr.at(-1)); const near = dist(d.pts[0], p) * S.view.z < 12 && d.pts.length > 12;
    const it = new paper.Path({ segments: d.pts.map(q => [q.x, q.y]), insert: false });
    if (near) { it.removeSegment(it.segments.length - 1); it.closePath(); }
    it.simplify((2.5 / S.view.z) ** 2);
    const n = addNode(mkPath(fromPaper(it), [], [this.brush ? { ...newStroke(), brush: S.vbrush, width: S.vbWidth } : newStroke()], this.brush ? 'Trait de pinceau' : 'Trait au crayon')); if (d.pen) { const w = pressureWp(d.pts, d.pr); if (w) n.strokes[0].wp = w; } S.sel = new Set([n.id]); S.pts.clear(); commit(this.name);
  },
  overlay(ctx) { if (!D) return; ctx.strokeStyle = BLEU; ctx.lineWidth = 1.5; ctx.beginPath(); D.pts.map(toScr).forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.stroke(); ctx.lineWidth = 1; },
};

// Formes dynamiques
function shapeTool(kind, key) {
  return {
    name: SHAPE_NAMES[kind], key, cursor: 'crosshair', help: 'Maj : proportions. Alt : depuis le centre. Un clic pose une forme de 100.',
    hover(p, s, e) { snapT ||= snapTargets(); return 'crosshair'; },
    down(e, p) {
      snapT = snapTargets(); p = snapPt(p, e);
      const n = addNode(mkShape(kind, p.x, p.y, .01, .01, { fills: [newFill()], r: kind === 'ellipse' ? 0 : S.shape.radius, sides: kind === 'star' ? S.shape.points : S.shape.sides, inner: S.shape.inner }));
      S.sel = new Set([n.id]); S.pts.clear(); D = { n, p0: p };
    },
    move(e, p) {
      if (!D) return; p = snapPt(p, e);
      let w = p.x - D.p0.x, h = p.y - D.p0.y;
      if (e.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(h)); w = m * (Math.sign(w) || 1); h = m * (Math.sign(h) || 1); }
      const b = e.altKey ? { x: D.p0.x - Math.abs(w), y: D.p0.y - Math.abs(h), w: 2 * Math.abs(w), h: 2 * Math.abs(h) } : boxOf([D.p0, { x: D.p0.x + w, y: D.p0.y + h }]);
      D.n.w = Math.max(.01, b.w); D.n.h = Math.max(.01, b.h); D.n.m = mTrans(b.x, b.y); D.did = true;
      hint(`${round(b.w, 1)} × ${round(b.h, 1)}`); refresh({ ui: false });
    },
    up() { if (!D) return; const { n } = D; D = null; snapLines = []; if (n.w < 1 && n.h < 1) { n.w = n.h = 100; } hint(); commit(n.name); },
  };
}
tools.rect = shapeTool('rect', 'r'); tools.ellipse = shapeTool('ellipse', 'o'); tools.polygon = shapeTool('polygon', 'y'); tools.star = shapeTool('star', 'j');
// Bouts libres des tracés ouverts, pour enchaîner et relier les lignes
function lineEnds(skip) {
  const o = [], go = n => { if (n.hidden || n.locked) return; if (n.children) n.children.forEach(go); if (n.type !== 'path') return;
    n.subs.forEach((s, si) => { if (s.closed || s.pts.length < 2 || (skip && skip.n === n)) return; o.push({ n, si, first: true, p: s.pts[0] }, { n, si, first: false, p: s.pts.at(-1) }); }); };
  scopeList().forEach(go); return o;
}
function lineEndAt(s, skip) { let best = null, bd = matchMedia('(pointer: coarse)').matches ? 14 : 8; for (const e of lineEnds(skip)) { const d = dist(toScr(e.p), s); if (d < bd) { bd = d; best = e; } } return best; }
tools.line = {
  name: 'Ligne', key: 'l', cursor: 'crosshair', help: 'Glisser, ou clic puis clic. Maj : angles de 45°. Pars du bout d’une ligne ou finis dessus : les lignes restent séparées mais reliées. Échap annule.',
  hover(p, s) { this.hov = lineEndAt(s); refresh({ ui: false }); return 'crosshair'; },
  down(e, p, s) {
    if (D?.click) { this.move(e, p, s); D.click = 2; return; } // second clic : la ligne se termine au relâché
    snapT = snapTargets(); const end = lineEndAt(s);
    p = end ? { x: end.p.x, y: end.p.y } : snapPt(p, e); // depuis un bout existant : nouvelle ligne, reliée à ce bout
    const n = addNode(mkPath([{ closed: false, pts: [P(p.x, p.y), P(p.x, p.y)] }], [], [newStroke()], 'Ligne')); S.sel = new Set([n.id]); S.pts.clear(); D = { n, sub: n.subs[0], si: 0, p0: p, from: end };
  },
  move(e, p, s) {
    if (!D) return; let q = e.shiftKey ? con45(D.p0, p) : snapPt(p, e); const t = D.sub.pts.at(-1);
    const to = lineEndAt(s || toScr(p), { n: D.n, si: D.si }); D.to = to; if (D.to && !e.shiftKey) q = { x: D.to.p.x, y: D.to.p.y }; t.x = q.x; t.y = q.y; hint(`${round(dist(D.p0, q), 1)} à ${round(-Math.atan2(q.y - D.p0.y, q.x - D.p0.x) * 180 / Math.PI, 1)}°`); refresh({ ui: false }); },
  up() {
    if (!D) return; const { sub, to, from } = D;
    // simple clic sans glisser : la ligne suit la souris jusqu'au clic suivant
    if (D.click !== 2 && dist(toScr(sub.pts.at(-1)), toScr(sub.pts[0])) < 4) { D.click = 1; hint('Clique pour finir la ligne, Échap pour annuler'); return; }
    D = null; snapLines = []; hint();
    if (dist(sub.pts.at(-1), sub.pts[0]) < .5) { revert(); refresh(); return; }
    if (from) linkPoints(from.p, sub.pts[0]); if (to) linkPoints(to.p, sub.pts.at(-1));
    commit(from || to ? 'Ligne reliée' : 'Ligne'); refresh();
  },
  overlay(ctx) {
    const e = D ? D.to : this.hov; if (!e) return; const s = toScr(e.p);
    ctx.save(); ctx.strokeStyle = BLEU; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s.x, s.y, 7, 0, 7); ctx.stroke(); ctx.restore();
  },
};

// Texte
tools.text = {
  name: 'Texte', key: 't', cursor: 'text', help: 'Clic : ligne libre. Glisser : cadre avec retour à la ligne.',
  down(e, p) { const h = hitAt(p, { deep: true, list: doc.nodes }); if (h?.type === 'text') { D = { edit: h }; return; } D = { p0: p, p }; },
  move(e, p) { if (D?.p0) { D.p = p; refresh({ ui: false }); } },
  up() {
    const d = D; D = null; if (!d) return;
    if (d.edit) { setSel([d.edit.id]); editText(d.edit); return; }
    const b = boxOf([d.p0, d.p]), box = b.w * S.view.z > 12, n = mkText(box ? b.x : d.p0.x, box ? b.y + 44 : d.p0.y, '', { bw: box ? b.w : null, fills: [newFill()], ...(S.font ? { font: S.font } : {}) });
    if (S.fill.type !== 'solid') n.fills = [{ type: 'solid', color: '#17242E', opacity: 1, on: true }];
    addNode(n); setSel([n.id]); editText(n, true);
  },
  overlay(ctx) { if (!D?.p0) return; const b = boxOf([toScr(D.p0), toScr(D.p)]); ctx.strokeStyle = BLEU; ctx.strokeRect(b.x, b.y, b.w, b.h); },
};
let endEdit = null;
// Écriture d'un texte : une zone de texte riche posée sur le dessin. On peut y choisir des lettres et changer
// leur police, taille, graisse, italique ou couleur depuis le panneau (le texte reste ouvert pendant ce temps).
const spanCss = (n, st) => { const q = styleOf(n, st); return `font:${fontOf(q)};letter-spacing:${q.track / 1000 * q.size}px;${st?.color ? `color:${st.color};` : ''}${st?.caps !== undefined ? `text-transform:${st.caps ? 'uppercase' : 'none'};` : ''}`; };
function richOffset(root, node, off) { // position dans le texte d'un point de la zone (nœud DOM + décalage)
  let n = 0; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  if (node === root) { for (let i = 0; i < off && i < root.childNodes.length; i++) n += richText(root.childNodes[i]).length; return n; }
  for (let q = w.nextNode(); q; q = w.nextNode()) {
    if (q === node) return n + (q.nodeType === 3 ? off : [...q.childNodes].slice(0, off).reduce((a, c) => a + richText(c).length, 0));
    if (q.nodeType === 3) n += q.data.length; else if (q.tagName === 'BR' && !q.dataset.fin) n += 1;
  }
  return n;
}
const richText = el => el.nodeType === 3 ? el.data : el.tagName === 'BR' ? (el.dataset.fin ? '' : '\n') : [...el.childNodes].map(richText).join('');
function richPoint(root, k) { // l'inverse : le nœud texte et le décalage pour une position
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let last = null;
  for (let q = w.nextNode(); q; q = w.nextNode()) { if (k <= q.data.length) return [q, k]; k -= q.data.length; last = q; }
  return last ? [last, last.data.length] : [root, 0];
}
function editText(n, fresh = false) {
  endEdit?.();
  const ta = document.createElement('div'), id = n.id;
  ta.className = 'saisie'; ta.spellcheck = false; ta.setAttribute('role', 'textbox'); ta.setAttribute('aria-multiline', 'true'); ta.setAttribute('aria-label', 'Contenu du texte');
  try { ta.contentEditable = 'plaintext-only'; } catch { ta.contentEditable = 'true'; }
  S.editing = id; ta.selA = 0; ta.selB = n.text.length;
  // le contenu de la zone : le texte, découpé en morceaux de style
  ta.render = () => {
    const t = nodeOf(id); if (!t) return;
    ta.replaceChildren(...textRuns(t).filter(r => r.b > r.a).map(r => { const txt = t.text.slice(r.a, r.b); if (!r.st) return document.createTextNode(txt); const sp = el('span', { style: spanCss(t, r.st) }, txt); sp.dataset.st = JSON.stringify(r.st); return sp; }));
    if (!t.text || t.text.endsWith('\n')) { const br = document.createElement('br'); br.dataset.fin = '1'; ta.append(br); } // une dernière ligne vide reste visible
  };
  // relire la zone : texte et morceaux de style, sans valider dans l'historique
  ta.read = () => {
    let text = ''; const spans = [];
    const go = (e, st) => { for (const c of e.childNodes) { if (c.nodeType === 3) { if (st && c.data) spans.push({ a: text.length, b: text.length + c.data.length, ...st }); text += c.data; } else if (c.tagName === 'BR') { if (!c.dataset.fin) text += '\n'; } else { const s2 = c.dataset?.st ? { ...st, ...JSON.parse(c.dataset.st) } : st; if (c.tagName === 'DIV' && text && !text.endsWith('\n')) text += '\n'; go(c, s2); } } };
    go(ta, null); return { text, spans };
  };
  ta.sync = () => { const t = nodeOf(id); if (!t) return; const r = ta.read(); t.text = r.text; t.spans = r.spans; cleanSpans(t); };
  ta.select = (a, b) => { const [n1, o1] = richPoint(ta, a), [n2, o2] = richPoint(ta, b), r = document.createRange(); r.setStart(n1, o1); r.setEnd(n2, o2); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); };
  const place = () => {
    const t = nodeOf(id); if (!t) return;
    const r = ta.read(), c = { ...t, text: r.text || ' ', spans: r.spans, onPath: null, noFx: true, block: false }, // en écriture : les lettres à plat
      lines = textLines(c), b = textBox(c, lines);
    // effets de lettres : on les voit en direct sur la toile, le texte en écriture passe en transparence par-dessus
    const live = { ...t, text: r.text || ' ', spans: r.spans }; S.editPreview = letterFx(live) || ((live.block || live.align === 'justify') && !live.onPath) ? live : null; ta.classList.toggle('lettres-vives', !!S.editPreview);
    const first = styleOf(t, textRuns(c).find(q => q.b > q.a)?.st); setFont(mctx, { ...t, size: lines[0]?.top || t.size, font: first.font, weight: first.weight, italic: first.italic }); const m = mctx.measureText('x'), S0 = lines[0]?.top || t.size;
    const asc = m.fontBoundingBoxAscent, top = -((t.lh * S0 - asc - m.fontBoundingBoxDescent) / 2 + asc);
    let M = t.m; if (t.onPath) { const q = textBounds(t); M = q ? mTrans(q.x + q.w / 2 - b.x - b.w / 2, q.y + q.h / 2) : M; }
    const f = t.fills.find(isOn);
    Object.assign(ta.style, {
      font: fontOf(t), textTransform: t.caps ? 'uppercase' : 'none', lineHeight: t.lh, letterSpacing: t.track / 1000 * t.size + 'px', textAlign: t.align, whiteSpace: t.bw ? 'pre-wrap' : 'pre',
      width: b.w + (t.bw ? 0 : S0) + 'px', minHeight: b.h + 'px', height: 'auto', color: paintHex(f),
      transform: `matrix(${mul([S.view.z, 0, 0, S.view.z, S.view.x, S.view.y], mul(M, mTrans(b.x - (t.bw ? 0 : t.align === 'center' ? S0 / 2 : t.align === 'right' ? S0 : 0), top))).join()})`,
    });
    // les morceaux suivent les réglages de base (police, corps…) changés pendant l'écriture
    ta.querySelectorAll('span[data-st]').forEach(sp => { sp.style.cssText = spanCss(t, JSON.parse(sp.dataset.st)); });
  };
  let cleanup = () => {};
  const done = () => {
    if (endEdit !== done) return;
    cleanup(); endEdit = null; S.editing = null; S.editPreview = null; const r = ta.read(); ta.remove();
    const q = locate(id); if (!q) { refresh(); return; }
    if (!r.text.trim()) { q.list.splice(q.i, 1); S.sel.delete(id); fresh ? refresh() : commit('Supprimer'); return; }
    const was = { text: q.node.text, spans: JSON.stringify(q.node.spans || null) }; // les réglages de lettres sont déjà dans l'historique
    q.node.text = r.text; q.node.spans = r.spans; cleanSpans(q.node);
    if (r.text !== was.text || JSON.stringify(q.node.spans || null) !== was.spans || fresh) { q.node.name = r.text.split('\n')[0].slice(0, 28); commit(fresh ? 'Texte' : 'Modifier le texte'); } else { refresh(); renderUI(); }
  };
  endEdit = done; ta.place = place;
  // le panneau (et les fenêtres de couleur ou de police) servent à styler la sélection : y cliquer ne ferme pas le texte
  let inPanel = false;
  const downAt = e => { inPanel = !!e.target.closest?.('#cote, .pop, dialog'); };
  addEventListener('pointerdown', downAt, true);
  const selWatch = () => { const s = getSelection(); if (document.activeElement !== ta || ta.quiet || !s.rangeCount || !ta.contains(s.anchorNode)) return; /* réglage depuis le panneau : la sélection mémorisée ne bouge pas */ const r = s.getRangeAt(0); const a0 = ta.selA, b0 = ta.selB; ta.selA = richOffset(ta, r.startContainer, r.startOffset); ta.selB = richOffset(ta, r.endContainer, r.endOffset);  if (ta.selA !== a0 || ta.selB !== b0) refresh(); /* le panneau montre les réglages des lettres choisies */ };
  document.addEventListener('selectionchange', selWatch);
  cleanup = () => { removeEventListener('pointerdown', downAt, true); document.removeEventListener('selectionchange', selWatch); };
  ta.addEventListener('input', () => { place(); refresh({ ui: false }); });
  ta.addEventListener('blur', () => setTimeout(() => { if (endEdit !== done) return; const a = document.activeElement; if (a === ta || inPanel || a?.closest?.('#cote, .pop, dialog')) return; done(); }, 0));
  ta.addEventListener('paste', e => { e.preventDefault(); e.stopPropagation(); const t = e.clipboardData?.getData('text/plain') || ''; document.execCommand('insertText', false, t); });
  ta.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); done(); return; }
    if (e.key === 'Enter') { e.preventDefault(); document.execCommand('insertText', false, '\n'); }
  });
  ta.render(); scene.append(ta); place(); refresh(); renderUI();
  setTimeout(() => { ta.focus(); ta.select(0, nodeOf(id)?.text.length || 0); });
}
// Régler une partie du texte en cours d'écriture (lettres choisies). Renvoie faux s'il n'y a pas de lettres choisies.
function spanEdit(props, label, key) {
  const ta = scene.querySelector('.saisie'); if (!S.editing || !ta) return false;
  const a = Math.min(ta.selA, ta.selB), b = Math.max(ta.selA, ta.selB); if (!(b > a)) return false;
  const t = nodeOf(S.editing); ta.sync(); t.spans = [...(t.spans || []), { a, b, ...props }]; cleanSpans(t);
  commit(label, key); ta.quiet = true; ta.render(); ta.place(); ta.selA = a; ta.selB = b;
  if (document.activeElement === ta) ta.select(a, b); // jamais depuis le panneau : poser une sélection rendrait la main à la zone (et la touche en cours y écrirait)
  setTimeout(() => { ta.quiet = false; }, 60);
  return true;
}
// Le style d'une lettre choisie (pour afficher les réglages de la sélection dans le panneau)
function spanStyleAt() {
  const ta = scene.querySelector('.saisie'); if (!S.editing || !ta) return null;
  const a = Math.min(ta.selA, ta.selB), b = Math.max(ta.selA, ta.selB); if (!(b > a)) return null;
  const t = nodeOf(S.editing); return styleOf(t, textRuns({ ...t, ...ta.read() }).find(r => r.b > a && r.a <= a)?.st);
}

// Ciseaux
tools.scissors = {
  name: 'Ciseaux', key: 'c', cursor: 'crosshair', help: 'Clique sur un tracé sélectionné pour le couper.',
  near(p) { return editable().map(n => ({ n, h: nearestOn(n.subs, p) })).filter(o => o.h && o.h.d * S.view.z < 10)[0]; },
  hover(p) { this.at = this.near(p); refresh({ ui: false }); return this.at ? 'crosshair' : 'default'; },
  down(e, p) {
    const o = this.near(p);
    if (!o) { const h = hitAt(p, { deep: true, list: doc.nodes }); if (h) { if (h.type === 'shape') toPathNode(h); setSel([h.id]); } return; }
    const { n, h } = o, s = n.subs[h.sub], end = h.t < .02 ? h.seg : h.t > .98 ? (h.seg + 1) % s.pts.length : insertPoint(s, h.seg, h.t);
    const after = beforeCut(n, h.sub, end), a = clone(s.pts[end]), b = clone(a); a.ox = a.oy = 0; b.ix = b.iy = 0; a.k = b.k = 'c';
    if (s.closed) { s.closed = false; s.pts = [b, ...s.pts.slice(end + 1), ...s.pts.slice(0, end), a]; }
    else if (end > 0 && end < s.pts.length - 1) n.subs.splice(h.sub, 1, { closed: false, pts: [...s.pts.slice(0, end), a] }, { closed: false, pts: [b, ...s.pts.slice(end + 1)] });
    else return;
    after?.(); S.pts.clear(); commit('Couper');
  },
  overlay(ctx) { if (this.at) dot(ctx, toScr(this.at.h.p), 4, ROUGE, '#fff'); },
};

// Constructeur de formes : fusionner ou retirer des régions
tools.builder = {
  name: 'Constructeur de formes', key: 'm', cursor: 'crosshair', help: 'Sélectionne des formes qui se croisent. Glisser fusionne, Alt + clic retire.',
  regions() {
    const ns = selected().filter(n => ['path', 'shape', 'bool'].includes(n.type)), key = JSON.stringify(ns.map(geom));
    if (key === this.key) return this.r;
    this.key = key; this.r = [];
    if (ns.length < 1 || ns.length > 10) return this.r;
    let R = [];
    ns.forEach((n, i) => {
      const it = toPaper(geom(n).map(s => ({ ...s, closed: true })), n.rule); let rest = it; const next = [], o = { insert: false };
      for (const r of R) {
        const a = r.it.intersect(it, o);
        if (Math.abs(a.area) > .5) { next.push({ it: a, own: [...r.own, n.id] }); const b = r.it.subtract(it, o); if (Math.abs(b.area) > .5) next.push({ it: b, own: r.own }); } else next.push(r);
        rest = rest.subtract(r.it, o);
      }
      if (Math.abs(rest.area) > .5) next.push({ it: rest, own: [n.id] });
      R = next;
    });
    this.r = R.flatMap(r => { // les morceaux séparés deviennent des régions distinctes
      const subs = fromPaper(r.it), k = r.it.children;
      if (!k || k.length < 2 || k.some(c => c.clockwise !== k[0].clockwise)) return [{ ...r, subs }];
      return k.map(c => ({ it: c.clone({ insert: false }), own: r.own, subs: fromPaper(c) }));
    });
    return this.r;
  },
  at(p) { return this.regions().findIndex(r => r.it.contains([p.x, p.y])); },
  hover(p, s, e) { this.h = this.at(p); this.alt = e.altKey; refresh({ ui: false }); return this.h >= 0 ? 'copy' : 'default'; },
  down(e, p) {
    const i = this.at(p);
    if (i < 0) { const h = hitAt(p); if (h) { S.sel.has(h.id) ? 0 : S.sel.add(h.id); refresh(); } else setSel([]); return; }
    D = { set: new Set([i]), cut: e.altKey }; refresh({ ui: false });
  },
  move(e, p) { if (!D) return; const i = this.at(p); if (i >= 0) D.set.add(i); refresh({ ui: false }); },
  up() {
    const d = D; D = null; if (!d) return;
    const R = this.regions(), pick = [...d.set].map(i => R[i]); let U = null;
    pick.forEach(r => { U = U ? U.unite(r.it, { insert: false }) : r.it; });
    const top = nodeOf(pick[0].own.at(-1)), ids = new Set([...S.sel]);
    const lead = clone(top);
    for (const n of selected()) {
      if (!pick.some(r => r.own.includes(n.id))) continue;
      const rest = toPaper(geom(n).map(s => ({ ...s, closed: true })), n.rule).subtract(U, { insert: false }), q = locate(n.id);
      if (Math.abs(rest.area) < .5) { q.list.splice(q.i, 1); ids.delete(n.id); } else { toPathNode(n); n.subs = fromPaper(rest); }
    }
    if (!d.cut) { const n = mkPath(fromPaper(U), clone(lead.fills), clone(lead.strokes), 'Forme construite'); addNode(n); ids.add(n.id); }
    S.sel = ids; this.h = -1; commit(d.cut ? 'Retirer une région' : 'Fusionner des régions');
  },
  overlay(ctx) {
    const R = this.regions(), cut = D ? D.cut : this.alt, on = D ? [...D.set] : this.h >= 0 ? [this.h] : [];
    on.forEach(i => { if (!R[i]) return; const p = traceScr(ctx, R[i].subs); ctx.fillStyle = cut ? 'rgba(224,57,43,.4)' : 'rgba(29,107,224,.35)'; ctx.fill(p, 'evenodd'); ctx.strokeStyle = cut ? ROUGE : BLEU; ctx.lineWidth = 2; ctx.stroke(p); ctx.lineWidth = 1; });
  },
};

// Dégradé sur le canevas
tools.gradient = {
  name: 'Dégradé', key: 'g', cursor: 'crosshair', help: 'Trace la direction du dégradé sur l’objet sélectionné.',
  target() { return selected().find(n => n.fills?.length); },
  ends(n) { const f = n?.fills.find(q => isGrad(q) && isOn(q)); return f ? { f, ...gradPts(f, n) } : null; },
  down(e, p, s) {
    let n = this.target(); const g = this.ends(n);
    if (g) for (const k of ['a', 'b']) if (dist(toScr(g[k]), s) < 10) { D = { n, f: g.f, k }; return; }
    const h = hitAt(p, { deep: true, list: doc.nodes }); if (h && h !== n && !(n && hitNode(n, p, 5 / S.view.z))) { setSel([h.id]); n = h; }
    if (!n?.fills) return;
    let f = n.fills.find(isGrad);
    if (!f) { f = n.fills.at(-1); if (!f) { f = newFill(); n.fills.push(f); } toGradient(f, 'linear'); }
    D = { n, f, k: 'new', p0: p };
  },
  move(e, p) {
    if (!D) return; const { box, M } = gradPts(D.f, D.n), r = q => { const l = app(inv(M), q); return { x: (l.x - box.x) / box.w, y: (l.y - box.y) / box.h }; };
    const q = r(e.shiftKey && D.p0 ? con45(D.p0, p) : p), g = D.f.g = { ...(D.f.g || { x0: 0, y0: .5, x1: 1, y1: .5 }) };
    if (D.k === 'new') { const o = r(D.p0); g.x0 = o.x; g.y0 = o.y; } if (D.k === 'a') { g.x0 = q.x; g.y0 = q.y; } else { g.x1 = q.x; g.y1 = q.y; }
    D.did = true; refresh({ ui: false });
  },
  up() { const d = D; D = null; if (d?.did || d?.k === 'new') commit('Dégradé'); },
  overlay(ctx) {
    const g = this.ends(this.target()); if (!g) return; const a = toScr(g.a), b = toScr(g.b);
    ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; line(ctx, a, b); ctx.lineWidth = 1; ctx.strokeStyle = BLEU; line(ctx, a, b);
    g.f.stops.forEach(s => { const q = mid(a, b, s.o); dot(ctx, q, 6, '#fff', BLEU); dot(ctx, q, 4, col(s.c), 'rgba(0,0,0,.2)'); });
  },
};
function toGradient(f, type) {
  if (!isGrad(f)) { const c = f.color || '#2B5FB3', [L, a, b] = toOk(col(c)); f.stops = [{ o: 0, c, a: 1 }, { o: 1, c: fromOk([L > .6 ? L - .35 : L + .35, a * .8, b * .8]), a: 1 }]; }
  f.type = type; f.g ||= type === 'linear' ? { x0: 0, y0: .5, x1: 1, y1: .5 } : { x0: .5, y0: .5, x1: 1, y1: .5 };
}

// Pipette de style
tools.picker = {
  name: 'Pipette de style', key: 'i', cursor: 'crosshair', help: 'Clique sur un objet pour copier son aspect vers la sélection.',
  down(e, p) {
    const h = hitAt(p, { deep: true, list: doc.nodes }); if (!h?.fills) return;
    const f = h.fills.find(isOn), s = h.strokes.find(isOn); if (f) S.fill = clone(f); if (s) S.stroke = clone(s);
    const t = leaves(selected()).filter(n => n.fills && n !== h);
    if (!t.length) { setSel([h.id]); toast('Aspect copié : il servira aux prochains objets'); return; }
    t.forEach(n => { n.fills = clone(h.fills); n.strokes = clone(h.strokes); n.fx = clone(h.fx); n.opacity = h.opacity; n.blend = h.blend; }); commit('Copier l’aspect');
  },
};

// ---------- Outils pixel ----------
function brushTool(kind, name, key, help) {
  return {
    name, key, help, cursor: 'none', px: true,
    hover(p, s) { this.s = s; refresh({ ui: false }); return 'none'; },
    down(e, p, s) {
      if ((kind === 'clone' || kind === 'heal') && e.altKey) { this.src = p; this.off = null; toast('Source définie'); refresh(); return; }
      if (kind === 'clone' && !this.src) { toast('Alt + clic sur l’image pour choisir la source'); return; }
      const tg = paintTarget(kind, p); if (!tg) return; const n = tg.T;
      const old = bitmaps.get(n.bmp).canvas, mk = () => { const c = document.createElement('canvas'); c.width = old.width; c.height = old.height; return c; };
      const out = mk(), buf = mk(); out.getContext('2d').drawImage(old, 0, 0); n.bmp = addBitmap(out);
      const M = mul(mScale(old.width / n.w, old.height / n.h), inv(n.m)), k = Math.hypot(M[0], M[1]);
      if (this.src) this.off ||= { x: this.src.x - p.x, y: this.src.y - p.y };
      // modes du pinceau qui retouchent les pixels déjà là : mélanger (étaler), éclaircir, assombrir
      const fx = kind === 'brush' && !tg.black && S.brush.mode && S.brush.mode !== 'paint' ? S.brush.mode : null;
      D = { fx, carry: null, erase: tg.erase, clip: doc.sel && !S.quick ? zoneClip(n, old) : null, tmp: doc.sel && !S.quick ? mk() : null, old, out, buf, M, k, q: p, left: 0, tip: tipFor(S.brush.size * k, S.brush.hard, kind === 'brush' && !tg.black ? col(S.brush.color) : '#000000') };
      this.dab(app(M, p), this.press(e)); this.flush();
    },
    press: e => e.pointerType === 'pen' ? Math.max(.05, e.pressure) : 1,
    dab(p, pr) {
      if (D.fx) return fxDab(p, pr);
      const { buf, tip, k } = D, c = buf.getContext('2d'), d = tip.width * pr; c.globalAlpha = S.brush.flow;
      if (kind === 'clone') {
        const t = document.createElement('canvas'); t.width = t.height = Math.max(1, Math.ceil(d)); const x = t.getContext('2d');
        x.drawImage(D.old, -(p.x + this.off.x * k - d / 2), -(p.y + this.off.y * k - d / 2)); x.globalCompositeOperation = 'destination-in'; x.drawImage(tip, 0, 0, d, d); c.drawImage(t, p.x - d / 2, p.y - d / 2);
      } else c.drawImage(tip, p.x - d / 2, p.y - d / 2, d, d);
    },
    flush() {
      if (D.fx) { refresh({ ui: false }); return; } // les modes retouche écrivent directement dans le calque
      let src = D.buf;
      if (D.clip) { const t = D.tmp.getContext('2d'); t.globalCompositeOperation = 'copy'; t.drawImage(D.buf, 0, 0); t.globalCompositeOperation = 'destination-in'; t.drawImage(D.clip, 0, 0); src = D.tmp; }
      const c = D.out.getContext('2d'); c.globalCompositeOperation = 'copy'; c.globalAlpha = 1; c.drawImage(D.old, 0, 0);
      c.globalCompositeOperation = D.erase ? 'destination-out' : 'source-over'; c.globalAlpha = kind === 'heal' ? .35 : S.brush.opacity; c.drawImage(src, 0, 0); refresh({ ui: false });
    },
    stroke(e, p) {
      const a = D.q, b = mid(a, p, 1 - S.brush.smooth * .85), A = app(D.M, a), B = app(D.M, b), L = dist(A, B), pr = this.press(e), step = Math.max(.5, S.brush.size * D.k * pr * .12);
      let t = step - D.left; for (; t <= L; t += step) this.dab(mid(A, B, t / L), pr);
      D.left = L - (t - step); D.q = b;
    },
    move(e, p, s) { this.s = s; if (!D) return; for (const q of e.getCoalescedEvents?.() || [e]) this.stroke(q, toDoc(localPt(q))); this.flush(); },
    up(e, p) { if (!D) return; for (let i = 0; i < 6; i++) this.stroke(e, p); this.flush(); if (kind === 'heal') healStroke(D, this.src ? { x: D.M[0] * this.off.x + D.M[2] * this.off.y, y: D.M[1] * this.off.x + D.M[3] * this.off.y } : null, S.brush.size * D.k); D = null; commit(name); },
    overlay(ctx) {
      if (this.s) { const r = S.brush.size / 2 * S.view.z; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(this.s.x, this.s.y, r, 0, 7); ctx.stroke(); ctx.strokeStyle = ROUGE; ctx.lineWidth = 1; ctx.stroke(); }
      if (this.src) { const q = D && this.off ? { x: D.q.x + this.off.x, y: D.q.y + this.off.y } : this.src, c = toScr(q); ctx.strokeStyle = ROUGE; line(ctx, { x: c.x - 7, y: c.y }, { x: c.x + 7, y: c.y }); line(ctx, { x: c.x, y: c.y - 7 }, { x: c.x, y: c.y + 7 }); }
    },
    leave() { this.s = null; },
  };
}
// Un coup de pinceau en mode retouche, en coordonnées du calque. Force : S.brush.force (0..1).
//  mix : le pinceau garde la peinture prise sous lui et l'étale en avançant, puis se recharge de ce qu'il traverse
//  light / dark : la peinture sous le pinceau est éclaircie (écran) ou assombrie (produit) ; le transparent reste transparent
function fxDab(p, pr) {
  const d = Math.max(1, Math.ceil(D.tip.width * pr)), x0 = Math.round(p.x - d / 2), y0 = Math.round(p.y - d / 2), f = clamp(S.brush.force ?? .5, 0, 1);
  const can = () => { const c = document.createElement('canvas'); c.width = c.height = d; return c; };
  const under = can(); under.getContext('2d').drawImage(D.out, -x0, -y0);
  const t = can(), x = t.getContext('2d'), o = D.out.getContext('2d');
  const mask = () => { x.globalCompositeOperation = 'destination-in'; x.globalAlpha = 1; x.drawImage(D.tip, 0, 0, d, d); if (D.clip) x.drawImage(D.clip, -x0, -y0); };
  o.save(); o.globalAlpha = 1;
  if (D.fx === 'mix') {
    if (!D.carry || D.carry.width !== d) { const c = can(); c.getContext('2d').drawImage(D.carry || under, 0, 0, d, d); D.carry = c; }
    x.drawImage(D.carry, 0, 0); mask();
    o.globalAlpha = .25 + .7 * f; o.drawImage(t, x0, y0);
    const cx = D.carry.getContext('2d'); cx.globalAlpha = .06 + .5 * (1 - f); cx.drawImage(under, 0, 0); // le pinceau se recharge un peu de ce qu'il traverse
  } else {
    x.drawImage(under, 0, 0); x.globalCompositeOperation = D.fx === 'light' ? 'screen' : 'multiply'; x.drawImage(under, 0, 0); mask();
    o.globalCompositeOperation = 'source-atop'; o.globalAlpha = .03 + .3 * f * S.brush.flow; o.drawImage(t, x0, y0);
  }
  o.restore();
}
// Où les outils qui peignent ont le droit d'agir : dans la zone sélectionnée, ou hors d'elle (S.brush.zone = 'out')
function zoneClip(n, c) {
  const t = selFor(n, c); if (S.brush.zone !== 'out') return t;
  const x = t.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-out'; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); return t;
}
function tipFor(d, hard, color) {
  d = Math.max(1, Math.ceil(d)); const c = document.createElement('canvas'); c.width = c.height = d;
  const x = c.getContext('2d'), g = x.createRadialGradient(d / 2, d / 2, 0, d / 2, d / 2, d / 2), h = Math.min(hard, 1 - 1 / Math.max(d, 2));
  for (let i = 0; i <= 8; i++) { const t = i / 8; g.addColorStop(h + (1 - h) * t, rgba(color, (1 - t * t * (3 - 2 * t)))); } // bord adouci
  if (h > 0) g.addColorStop(0, rgba(color, 1));
  x.fillStyle = g; x.fillRect(0, 0, d, d); return c;
}
function newPixelLayer(b = doc.boards[0]) {
  const c = document.createElement('canvas'); c.width = Math.round(b.w); c.height = Math.round(b.h);
  return addNode(mkPixel(addBitmap(c), b.w, b.h, mTrans(b.x, b.y)));
}
tools.brush = brushTool('brush', 'Pinceau', 'b', 'Peint sur le calque pixel sélectionné, ou en crée un. [ et ] changent la taille.');
tools.eraser = brushTool('eraser', 'Gomme', 'e', 'Efface le calque pixel sélectionné, ou celui sous la zone. [ et ] changent la taille.');
tools.clone = brushTool('clone', 'Tampon', 's', 'Alt + clic choisit la source, puis peins pour dupliquer.');

// Plan de travail et navigation
tools.board = {
  name: 'Plan de travail', key: 'w', cursor: 'crosshair', help: 'Trace un nouveau plan de travail.',
  down(e, p) { D = { p0: p, p }; }, move(e, p) { if (D) { D.p = p; const b = boxOf([D.p0, p]); hint(`${Math.round(b.w)} × ${Math.round(b.h)}`); refresh({ ui: false }); } },
  up() { const d = D; D = null; hint(); if (!d) return; const b = boxOf([d.p0, d.p]); if (b.w < 10 || b.h < 10) return; doc.boards.push({ id: uid(), name: `Plan ${doc.boards.length + 1}`, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h), bg: '#FFFFFF' }); S.sel.clear(); commit('Nouveau plan de travail'); },
  overlay(ctx) { if (!D) return; const b = boxOf([toScr(D.p0), toScr(D.p)]); ctx.strokeStyle = BLEU; ctx.strokeRect(b.x, b.y, b.w, b.h); },
};
tools.hand = {
  name: 'Main', key: 'h', cursor: 'grab', help: 'Glisse pour te déplacer. Molette : zoom.',
  down(e, p, s) { D = { s, v: { ...S.view } }; }, move(e, p, s) { if (!D?.v) return; S.view.x = D.v.x + s.x - D.s.x; S.view.y = D.v.y + s.y - D.s.y; refresh({ ui: false }); }, up() { D = null; },
};

function setTool(t) {
  if (doc?.edit && (t === 'board' || t === 'crop')) { toast('Termine d’abord le symbole ou le motif ouvert'); return; }
  if (t === S.tool) return;
  endEdit?.(); if (D) cancelDrag();
  tools[S.tool].leave?.(); S.tool = t; tools[t].enter?.(); snapLines = []; snapT = null;
  if (t !== 'direct') S.pts.clear();
  else { const sh = selected().filter(n => n.type === 'shape' && !n.locked); if (sh.length) { shapesToPoints(sh); renderUI(); } } // passer en Sélection directe : les formes choisies montrent leurs points
  dessus.style.cursor = tools[t].cursor; hint(); refresh();
}
function cancelDrag() { D = null; snapLines = []; revert(); if (S.sel.size) S.sel = new Set([...S.sel].filter(nodeOf)); hint(); refresh(); }

// ---------- Événements du canevas ----------
const keys = { space: false };
const localPt = e => { const r = dessus.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
const touches = new Map(); let pinch = null, panning = null, lastDown = { t: 0, x: 0, y: 0 }, rulerDrag = null, axisDrag = null;
dessus.addEventListener('pointerdown', e => {
  endEdit?.(); closePops(); document.activeElement?.blur?.();
  dessus.setPointerCapture(e.pointerId);
  const s = localPt(e), p = toDoc(s);
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, s);
    if (touches.size === 2) { if (D) cancelDrag(); const [a, b] = [...touches.values()]; pinch = { d: dist(a, b), c: mid(a, b, .5), v: { ...S.view } }; return; }
  }
  if (e.button === 1 || (keys.space && !D)) { panning = { s, v: { ...S.view } }; dessus.style.cursor = 'grabbing'; return; }
  if (e.button !== 0) return;
  if (S.rulers && (s.x < RULER || s.y < RULER)) { if (s.x < RULER && s.y < RULER) return; rulerDrag = { axis: s.x < RULER ? 'x' : 'y', v: 0 }; doc.guides.push(rulerDrag); return; }
  if (!e.altKey) { const ah = axisHit(s); if (ah) { axisDrag = ah; return; } }
  const now = performance.now(); const dbl = now - lastDown.t < 350 && Math.hypot(s.x - lastDown.x, s.y - lastDown.y) < 6; lastDown = { t: dbl ? 0 : now, ...s };
  e.dbl = dbl; tools[S.tool].down(e, p, s);
});
dessus.addEventListener('pointermove', e => {
  const s = localPt(e), p = toDoc(s);
  if (touches.has(e.pointerId)) touches.set(e.pointerId, s);
  if (pinch && touches.size >= 2) { const [a, b] = [...touches.values()], z = clamp(pinch.v.z * dist(a, b) / pinch.d, .02, 64), k = z / pinch.v.z, c = mid(a, b, .5); S.view = { z, x: c.x - (pinch.c.x - pinch.v.x) * k, y: c.y - (pinch.c.y - pinch.v.y) * k }; refresh({ ui: false }); return; }
  if (panning) { S.view.x = panning.v.x + s.x - panning.s.x; S.view.y = panning.v.y + s.y - panning.s.y; refresh({ ui: false }); return; }
  if (rulerDrag) { rulerDrag.v = Math.round(rulerDrag.axis === 'x' ? p.x : p.y); hint(`Repère à ${rulerDrag.v}`); refresh({ ui: false }); return; }
  $('#pos').textContent = `${Math.round(p.x)}, ${Math.round(p.y)}`;
  if (axisDrag) { axisMove(axisDrag, p, e); return; }
  if (!e.buttons && !D && !keys.space) { const ah = axisHit(s); if (ah) { dessus.style.cursor = ah.mode === 'rotate' ? ROT_CURSOR : 'move'; return; } }
  if (e.buttons || D) tools[S.tool].move?.(e, p, s);
  else dessus.style.cursor = keys.space ? 'grab' : tools[S.tool].hover?.(p, s, e) ?? tools[S.tool].cursor;
});
function release(e) {
  touches.delete(e.pointerId);
  if (pinch) { if (!touches.size) { pinch = null; refresh(); } return; }
  if (panning) { panning = null; dessus.style.cursor = tools[S.tool].cursor; return; }
  const s = localPt(e), p = toDoc(s);
  if (axisDrag) { const a = axisDrag; axisDrag = null; hint(); if (a.g.rep.cx !== a.rep0.cx || a.g.rep.cy !== a.rep0.cy || a.g.rep.angle !== a.rep0.angle) commit(a.mode === 'rotate' ? 'Tourner l’axe de symétrie' : 'Déplacer l’axe de symétrie'); return; }
  if (rulerDrag) { if ((rulerDrag.axis === 'x' ? s.x : s.y) < RULER) { doc.guides.pop(); refresh(); } else commit('Repère'); rulerDrag = null; hint(); return; }
  tools[S.tool].up?.(e, p, s);
}
dessus.addEventListener('pointerup', release);
dessus.addEventListener('pointercancel', e => { touches.delete(e.pointerId); pinch = null; panning = null; if (axisDrag) { Object.assign(axisDrag.g.rep, axisDrag.rep0); axisDrag = null; refresh(); } if (D) cancelDrag(); });
dessus.addEventListener('pointerleave', () => { if (!D) { tools[S.tool].s = null; refresh({ ui: false }); } });
dessus.addEventListener('contextmenu', e => { e.preventDefault(); if (!S.sel.size) { const h = hitAt(toDoc(localPt(e))); if (h) setSel([h.id]); } openMenu(CONTEXT, e.clientX, e.clientY); });
// Ctrl + molette sur un outil qui a une taille (pinceaux pixel, gomme vectorielle, pinceau vectoriel, crayon) : la taille
// change d'environ 10 % par cran. Les autres outils gardent Ctrl + molette pour zoomer.
function sizeWheel(e) {
  const t = S.tool, T = tools[t], f = Math.exp(-clamp(e.deltaY, -120, 120) * .001);
  const slot = T?.px ? [S.brush, 'size', 1, 600, 'Taille'] : t === 'veraser' ? [S.verase, 'size', .5, 2000, 'Taille'] : t === 'vbrush' ? [S, 'vbWidth', .5, 500, 'Épaisseur'] : t === 'pencil' ? [S.stroke, 'width', .1, 500, 'Épaisseur'] : null;
  if (!slot) return false;
  const [o, k, lo, hi, label] = slot, v0 = o[k], v = clamp(f > 1 ? Math.max(v0 * f, v0 + (v0 < 10 ? .5 : 1)) : Math.min(v0 * f, v0 - (v0 < 10 ? .5 : 1)), lo, hi);
  o[k] = v < 10 ? Math.round(v * 2) / 2 : Math.round(v);
  hint(`${label} ${o[k]} px`); clearTimeout(sizeWheel.t); sizeWheel.t = setTimeout(() => hint(), 900);
  refresh(); return true;
}
scene.addEventListener('wheel', e => {
  e.preventDefault();
  if (propWheel(e)) return; // pendant un glisser proportionnel : la molette règle le rayon
  if (e.ctrlKey && sizeWheel(e)) return;
  if (e.shiftKey) { S.view.x -= e.deltaY || e.deltaX; } else if (Math.abs(e.deltaX) > 0 && !e.ctrlKey) { S.view.x -= e.deltaX; S.view.y -= e.deltaY; }
  else { zoomAt(Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? .008 : .0022)), localPt(e)); }
  scene.querySelector('.saisie')?.place(); refresh();
}, { passive: false });
new ResizeObserver(() => { refresh({ ui: false }); }).observe(scene);
