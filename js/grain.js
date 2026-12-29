// Effet Fumée / sable : les pixels de l'objet s'éparpillent en grains, comme de la poussière d'encre ou de la fumée.
// La force vient d'un réglage de base, plus ce qu'on peint au pinceau sur l'objet (Alt : retirer).
// f = { type: 'grain', force (px), grain (%), size (px), base (%), seed, map: surface d'intensité { bmp, w, h, m } }
'use strict';

MOD_FX.grain = 'Fumée / sable';
ICO.m_grain = '<circle cx="5" cy="13" r="1"/><circle cx="8" cy="9" r="1"/><circle cx="11" cy="12" r="1"/><circle cx="13" cy="6" r="1"/><circle cx="15" cy="10" r="1"/><circle cx="9" cy="15" r=".8"/><circle cx="16" cy="14" r=".8"/><circle cx="6" cy="6" r=".8"/>';
const GRAIN0 = { type: 'grain', on: true, force: 24, grain: 80, size: 1, base: 0, seed: 1, map: null };
const grainOn = n => n.fx?.find(f => f.type === 'grain' && f.on !== false && (f.base > 0 || f.map)); // sans peinture ni effet partout : l'objet reste tel quel
const grainCache = new Map(); let grainLive = { id: null, t: 0 };

// petit hasard répétable : même case, même tirage
const gHash = (x, y, s) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

// bruit doux (valeurs au hasard aux coins de chaque case, lissées entre elles)
function vNoise(x, y, s) {
  const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const n = (i, j) => gHash(X + i, Y + j, s);
  return (n(0, 0) * (1 - a) + n(1, 0) * a) * (1 - b) + (n(0, 1) * (1 - a) + n(1, 1) * a) * b;
}
// L'image de l'objet avec l'effet, en coordonnées du document : { c, b } (mise en cache)
function grainImage(n, f, k) {
  const pad = Math.ceil(f.force * 1.6 + 4 + Math.max(0, ...leaves([n]).flatMap(q => (q.strokes || []).map(s => strokeMax(s) * 2)))), b0 = bounds(n); if (!b0) return null;
  const b = { x: Math.floor(b0.x - pad), y: Math.floor(b0.y - pad), w: Math.ceil(b0.w + 2 * pad), h: Math.ceil(b0.h + 2 * pad) };
  let r = 2 ** Math.ceil(Math.log2(Math.max(k, .05))); r = Math.min(r, 3200 / Math.max(b.w, b.h), 8); // au moins la finesse de l'écran
  // la clé ne dépend pas de la position : un objet qu'on fait glisser réutilise son image, simplement décalée (pas de recalcul à chaque image)
  const at0 = clone(n); transform(at0, mTrans(-b0.x, -b0.y));
  const key = JSON.stringify([at0, r, grainLive.id === n.id ? grainLive.t : 0], keyNum), hit = grainCache.get(n.id + '|' + r); // une image par finesse : les miniatures n'effacent pas celle de l'écran
  if (hit?.key === key) return { ...hit, b: { x: b0.x + hit.rel.x, y: b0.y + hit.rel.y, w: hit.b.w, h: hit.b.h } };
  const W = Math.max(1, Math.round(b.w * r)), H = Math.max(1, Math.round(b.h * r)), src = document.createElement('canvas'); src.width = W; src.height = H;
  const keep = { fx: n.fx, opacity: n.opacity, blend: n.blend, mask: n.mask };
  try { n.fx = []; n.opacity = 1; n.blend = 'normal'; n.mask = null; drawDoc(src.getContext('2d'), [r, 0, 0, r, -b.x * r, -b.y * r], { bg: false, nodes: [n] }); } finally { Object.assign(n, keep); if (!keep.mask) delete n.mask; }
  // intensité : la base partout, plus la peinture
  const ic = document.createElement('canvas'); ic.width = W; ic.height = H; const ix = ic.getContext('2d');
  ix.fillStyle = `rgba(255,255,255,${clamp(f.base / 100, 0, 1)})`; ix.fillRect(0, 0, W, H);
  const mc = f.map && bitmaps.get(f.map.bmp)?.canvas;
  if (mc) { ix.globalCompositeOperation = 'lighter'; ix.setTransform(r, 0, 0, r, -b.x * r, -b.y * r); ix.transform(...f.map.m); ix.drawImage(mc, 0, 0, f.map.w, f.map.h); }
  const S0 = src.getContext('2d').getImageData(0, 0, W, H).data, I = ix.getImageData(0, 0, W, H).data, out = new ImageData(W, H), O = out.data, zone = new ImageData(W, H), Z = zone.data;
  const fc = Math.max(1, Math.round(r)), cell = Math.max(fc, Math.round(f.size * r)), big = cell > fc, R = f.force * r, g0 = clamp(f.grain / 100, 0, 1), seed = (f.seed || 1) * 7919;
  const dens = Math.min(1, (1 / Math.max(f.size, 1)) ** .2), rd = cell * .5, jit = cell * .5; // gros points : plus rares, ronds, un peu décalés
  const disp = (cx, cy, it) => { const u1 = gHash(cx, cy, seed + 1), u2 = gHash(cx, cy, seed + 2); return [Math.sqrt(-2 * Math.log(Math.max(u1, 1e-7))) * .5 * R * it, u2 * 6.2831853]; };
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? -1 : (y * W + x) * 4;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, it = I[o + 3] / 255;
    if (it < .004) continue; // hors de l'effet : l'objet reste vectoriel (dessiné à part)
    Z[o + 3] = 255;
    const g = g0 * Math.sqrt(it);
    // la part douce : chaque petit grain déplacé à part
    const fx = (x / fc) | 0, fy = (y / fc) | 0, [ra, an] = disp(fx, fy, it), q = at(Math.round(x + Math.cos(an) * ra), Math.round(y + Math.sin(an) * ra)), a = q < 0 ? 0 : S0[q + 3] / 255;
    // la part en points : un point par case (sa taille), présent ou non
    let dq = -1, dot = false;
    if (!big) { dq = q; dot = gHash(fx, fy, seed + 3) < a; }
    else { const X = (x / cell) | 0, Y = (y / cell) | 0; // chaque case a un point posé au hasard : il peut déborder sur les voisines
      for (let j = -1; j <= 1 && !dot; j++) for (let i = -1; i <= 1 && !dot; i++) {
        const cx = X + i, cy = Y + j, ox = (cx + .5) * cell + (gHash(cx, cy, seed + 4) - .5) * 2 * jit, oy = (cy + .5) * cell + (gHash(cx, cy, seed + 5) - .5) * 2 * jit, rr = rd * (.75 + .5 * gHash(cx, cy, seed + 8));
        if ((x + .5 - ox) ** 2 + (y + .5 - oy) ** 2 > rr * rr) continue;
        const [rb, bn] = disp(cx + 7777, cy, it), p = at(Math.round(ox + Math.cos(bn) * rb), Math.round(oy + Math.sin(bn) * rb));
        if (p >= 0 && gHash(cx, cy, seed + 3) < S0[p + 3] / 255 * dens) { dot = true; dq = p; } } }
    // avec de gros points : pas de sable fin ; l'objet reste en place et se ronge par plaques de la taille des points
    const own = S0[o + 3] / 255, soft = big ? (vNoise(x / cell, y / cell, seed + 6) > g * it ? own : 0) : a * (1 - g);
    const A = dot && big ? 1 : Math.min(1, soft + (dot ? g : 0)), cq = dot ? dq : big ? o : q; if (A <= 0 || cq < 0) continue;
    O[o] = S0[cq]; O[o + 1] = S0[cq + 1]; O[o + 2] = S0[cq + 2]; O[o + 3] = A * 255;
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(out, 0, 0);
  const z = document.createElement('canvas'); z.width = W; z.height = H; z.getContext('2d').putImageData(zone, 0, 0); // là où l'effet agit
  const res = { key, c, z, b, rel: { x: b.x - b0.x, y: b.y - b0.y } }; grainCache.set(n.id + '|' + r, res); if (grainCache.size > 30) grainCache.delete(grainCache.keys().next().value); return res;
}
// Dessin d'un objet qui a l'effet (appelé par drawNode)
function drawGrain(ctx, n, k, f) {
  const g = grainImage(n, f, k); if (!g) return;
  // l'objet en vectoriel, sauf là où l'effet agit, où viennent les grains
  const x = tempLayer(ctx); drawBody(x, n, k);
  // sans lissage : la zone effacée et les grains tombent sur exactement les mêmes pixels (lissés, leurs bords
  // à moitié transparents laissaient passer le fond : un fin trait clair en escalier à la limite de la peinture)
  x.save(); x.imageSmoothingEnabled = false; x.globalCompositeOperation = 'destination-out'; x.drawImage(g.z, g.b.x, g.b.y, g.b.w, g.b.h);
  x.globalCompositeOperation = 'source-over'; x.drawImage(g.c, g.b.x, g.b.y, g.b.w, g.b.h); x.restore();
  if (n.mask && n.mask.on !== false) maskOut(x, n.mask, k);
  if (edgeOn(n)) drawEdgeAspect(ctx, n, k, x); else dropLayer(ctx, x, n.opacity, n.blend, fxCss(n.fx, k)); // « Bord seulement » marche aussi avec le sable
}

// ---------- Pinceau d'effet ----------
let grainPaint = null; // { id, i } : on peint l'effet de cet objet
let grainMouse = null;
S.grainBrush = { size: 80, force: 35 };
function grainPaintToggle(n, i) {
  if (grainPaint?.id === n.id && grainPaint.i === i) { grainPaint = null; dessus.style.cursor = tools[S.tool].cursor; hint(); }
  else { grainPaint = { id: n.id, i }; dessus.style.cursor = 'crosshair'; hint('Peins l’effet sur l’objet. Alt : en retirer. Alt + molette : force, Ctrl + molette : taille. Échap : terminer.'); }
  renderUI(); refresh();
}
function grainSurface(n, f) { // la surface de peinture couvre l'objet et ses alentours
  if (f.map && bitmaps.get(f.map.bmp)?.canvas) return f.map;
  const b0 = bounds(n), pad = Math.max(f.force * 2, S.grainBrush.size) + 40, b = { x: b0.x - pad, y: b0.y - pad, w: b0.w + 2 * pad, h: b0.h + 2 * pad };
  const k = Math.min(1, 2048 / Math.max(b.w, b.h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.w * k)); c.height = Math.max(1, Math.round(b.h * k));
  f.map = { bmp: addBitmap(c), w: b.w, h: b.h, m: mTrans(b.x, b.y) }; return f.map;
}
let grainStroke = null;
function grainDab(p) {
  const s = grainStroke; if (!s) return; const q = app(s.T, p), rad = S.grainBrush.size / 2 * s.k, x = s.x;
  // la force est le niveau visé : chaque passage s'en rapproche un peu (0 % enlève l'effet peu à peu, Alt aussi)
  const T = s.erase ? 0 : S.grainBrush.force / 100, a = .12;
  const dab = (op, al) => { const gr = x.createRadialGradient(q.x, q.y, 0, q.x, q.y, rad); gr.addColorStop(0, `rgba(255,255,255,${al})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.globalCompositeOperation = op; x.fillStyle = gr; x.beginPath(); x.arc(q.x, q.y, rad, 0, 7); x.fill(); };
  dab('destination-out', a); if (T > 0) dab('lighter', a * T);
}
dessus.addEventListener('pointerdown', e => {
  if (!grainPaint || e.button !== 0) return;
  const n = nodeOf(grainPaint.id), f = n?.fx?.[grainPaint.i]; if (!f || f.type !== 'grain') { grainPaint = null; return; }
  e.stopImmediatePropagation(); e.preventDefault(); dessus.setPointerCapture(e.pointerId);
  const m = grainSurface(n, f), old = bitmaps.get(m.bmp).canvas, c = document.createElement('canvas'); c.width = old.width; c.height = old.height;
  const x = c.getContext('2d'); x.drawImage(old, 0, 0);
  m.bmp = addBitmap(c); grainStroke = { x, erase: e.altKey || S.grainBrush.force <= 0, T: toPx(m, c), k: c.width / m.w, last: toDoc(localPt(e)) };
  grainDab(grainStroke.last); grainLive = { id: n.id, t: Date.now() }; refresh();
}, true);
dessus.addEventListener('pointermove', e => {
  if (!grainPaint) return; grainMouse = toDoc(localPt(e));
  if (grainStroke) {
    e.stopImmediatePropagation(); const p = grainMouse, a = grainStroke.last, d = dist(a, p), step = Math.max(1, S.grainBrush.size / 6);
    for (let t = step; t <= d; t += step) grainDab({ x: a.x + (p.x - a.x) * t / d, y: a.y + (p.y - a.y) * t / d });
    if (d >= step) grainStroke.last = p;
    grainLive = { id: grainPaint.id, t: Date.now() };
  }
  refresh({ ui: false });
}, true);
const grainUp = e => { if (!grainStroke) return; e.stopImmediatePropagation(); grainStroke = null; grainLive = { id: null, t: 0 }; commit(e.altKey || S.grainBrush.force <= 0 ? 'Retirer de l’effet' : 'Peindre l’effet'); };
dessus.addEventListener('pointerup', grainUp, true);
dessus.addEventListener('pointercancel', grainUp, true);
addEventListener('keydown', e => { if (grainPaint && e.key === 'Escape') { e.stopImmediatePropagation(); grainPaintToggle(nodeOf(grainPaint.id) || { id: null }, grainPaint.i); } }, true);
function grainOverlay(ctx) { // le cercle du pinceau
  if (!grainPaint || !grainMouse) return; const c = toScr(grainMouse), r = S.grainBrush.size / 2 * S.view.z;
  ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 7); ctx.stroke(); ctx.strokeStyle = BLEU; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore();
}

// Réglages de la carte
function grainBody(n, f, i) {
  const e = (k, l = 'Fumée / sable') => v => edit(l, q => { if (q.fx[i]) q.fx[i][k] = v; });
  const on = grainPaint?.id === n.id && grainPaint.i === i;
  return el('div', { class: 'grille' },
    num('Dispersion', f.force, e('force'), { min: 0, max: 400, unit: ' px', key: 'gf' + i, title: 'Jusqu’où les grains s’éparpillent' }),
    num('Grain', f.grain, e('grain'), { min: 0, max: 100, unit: ' %', key: 'gg' + i, title: '0 : fumée douce ; 100 : sable en points' }),
    num('Taille des points', f.size, e('size'), { min: .5, max: 40, step: .5, unit: ' px', key: 'gs' + i, title: 'Plus les points sont gros, moins il y en a' }),
    num('Effet partout', f.base, e('base'), { min: 0, max: 100, unit: ' %', key: 'gb' + i, title: 'Force de l’effet sur tout l’objet, avant le pinceau' }),
    el('button', { type: 'button', class: 'btn large', 'aria-pressed': String(on), onclick: () => grainPaintToggle(n, i) }, on ? 'Terminer la peinture' : 'Peindre l’effet'),
    on && [num('Pinceau', S.grainBrush.size, v => { S.grainBrush.size = Math.max(2, v); refresh({ ui: false }); }, { min: 2, max: 2000, unit: ' px', key: 'gps' }), num('Force', S.grainBrush.force, v => { S.grainBrush.force = clamp(v, 0, 100); }, { min: 0, max: 100, title: 'Le niveau d’effet vers lequel le pinceau va ; 0 % : l’enlève peu à peu', unit: ' %', key: 'gpf' }), el('p', { class: 'vide large', style: 'margin:0' }, 'Le pinceau rapproche l’effet de sa force à chaque passage. 0 % ou Alt : l’enlever peu à peu. Alt + molette : force ; Ctrl + molette : taille.')],
    f.map && el('button', { type: 'button', class: 'btn', onclick: () => edit('Effacer la peinture', q => { if (q.fx[i]) q.fx[i].map = null; }) }, 'Effacer la peinture'),
    el('button', { type: 'button', class: 'btn', title: 'Un autre tirage des grains', onclick: () => e('seed', 'Autre tirage')((f.seed || 1) + 1) }, 'Autre tirage'));
}
// Molette pendant la peinture : Alt règle la force, Ctrl la taille du pinceau
scene.addEventListener('wheel', e => {
  if (!grainPaint || !(e.altKey || e.ctrlKey || e.metaKey)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const up = e.deltaY < 0, B = S.grainBrush;
  if (e.altKey) { B.force = clamp(Math.round(B.force / 5) * 5 + (up ? 5 : -5), 0, 100); hint(`Force du pinceau : ${B.force} %`); }
  else { B.size = clamp(Math.round(B.size * (up ? 1.12 : 1 / 1.12)), 2, 2000); hint(`Taille du pinceau : ${B.size} px`); }
  refresh();
}, { capture: true, passive: false });
