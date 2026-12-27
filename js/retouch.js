// Contours de pixels et de lettres, correcteur, recadrage, encodage AVIF.
'use strict';

// ---------- Du pixel au Bézier ----------
// Suit la courbe alpha = 50 % avec une précision inférieure au pixel, repère les angles, puis ajuste des courbes.
function traceAlpha(canvas, tol = .6) {
  const W = canvas.width, H = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, W, H).data, V = W + 3;
  const v = (x, y) => x < 0 || y < 0 || x >= W || y >= H ? 0 : d[(y * W + x) * 4 + 3];
  const h = (x, y) => ((y + 1) * V + x + 1) * 2, w = (x, y) => h(x, y) + 1, next = new Map();
  const SEG = { 8: 'LT', 4: 'TR', 2: 'RB', 1: 'BL', 12: 'LR', 6: 'TB', 3: 'RL', 9: 'BT', 7: 'TL', 11: 'RT', 13: 'BR', 14: 'LB', 5: 'TRBL', 10: 'LTRB' };
  for (let y = -1; y < H; y++) {
    let a = 0, e = 0;
    for (let x = -1; x < W; x++) { // cellule entre quatre centres de pixels
      const b = v(x + 1, y) > 127 ? 1 : 0, c = v(x + 1, y + 1) > 127 ? 1 : 0, code = a * 8 + b * 4 + c * 2 + e, s = SEG[code];
      if (s) for (let i = 0; i < s.length; i += 2) { const id = k => k === 'T' ? h(x, y) : k === 'B' ? h(x, y + 1) : k === 'L' ? w(x, y) : w(x + 1, y); next.set(id(s[i]), id(s[i + 1])); }
      a = b; e = c;
    }
  }
  const pos = id => { const k = id >> 1, x = k % V - 1, y = Math.floor(k / V) - 1, side = id & 1, p = v(x, y), q = side ? v(x, y + 1) : v(x + 1, y), t = q === p ? .5 : clamp((127.5 - p) / (q - p), 0, 1); return side ? { x: x + .5, y: y + .5 + t } : { x: x + .5 + t, y: y + .5 }; };
  const subs = [];
  while (next.size) {
    const start = next.keys().next().value, pts = []; let i = start;
    do { const n = next.get(i); if (n === undefined) break; next.delete(i); const p = pos(i); if (!pts.length || dist(p, pts.at(-1)) > .05) pts.push(p); i = n; } while (i !== start);
    if (pts.length > 5) { const s = fitLoop(pts, tol); if (s) subs.push(s); }
  }
  return subs;
}
function fitLoop(pts, tol) {
  const n = pts.length, K = Math.min(7, Math.floor(n / 4)), turn = pts.map((p, i) => { const a = pts[(i - K + n) % n], b = pts[(i + K) % n]; let t = Math.abs(Math.atan2(b.y - p.y, b.x - p.x) - Math.atan2(p.y - a.y, p.x - a.x)); return t > Math.PI ? 2 * Math.PI - t : t; });
  const corners = []; for (let i = 0; i < n; i++) { if (turn[i] < .62) continue; let top = true; for (let k = 1; k <= K; k++) if (turn[(i + k) % n] > turn[i] || turn[(i - k + n) % n] >= turn[i]) { top = false; break; } if (top) corners.push(i); }
  const flat = r => { const a = r[0], b = r.at(-1), l = dist(a, b); return l > 0 && r.every(p => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / l < tol); };
  if (corners.length < 2) {
    const o = corners[0] || 0, q = new paper.Path({ segments: pts.map((_, i) => { const p = pts[(i + o) % n]; return [p.x, p.y]; }), closed: true, insert: false }); q.simplify(tol * tol); return fromPaper(q)[0] || null;
  }
  // L'antialias émousse les angles : on les reconstruit par l'intersection des deux côtés
  const sharp = corners.map(i => {
    const at = k => pts[(i + k + 9 * n) % n], a1 = at(-K), a2 = at(-2), b1 = at(2), b2 = at(K), r = { x: a2.x - a1.x, y: a2.y - a1.y }, s = { x: b2.x - b1.x, y: b2.y - b1.y }, D0 = r.x * s.y - r.y * s.x;
    if (Math.abs(D0) < 1e-6) return pts[i]; const t = ((b1.x - a1.x) * s.y - (b1.y - a1.y) * s.x) / D0, q = { x: a1.x + r.x * t, y: a1.y + r.y * t }; return dist(q, pts[i]) < 2 ? q : pts[i];
  });
  const out = [];
  corners.forEach((c, j) => {
    const e = corners[(j + 1) % corners.length], len = (e - c + n) % n || n, run = [sharp[j]]; for (let k = 2; k < len - 1; k++) run.push(pts[(c + k) % n]); run.push(sharp[(j + 1) % corners.length]);
    let q; if (run.length < 4 || flat(run)) q = [P(run[0].x, run[0].y), P(run.at(-1).x, run.at(-1).y)];
    else { const it = new paper.Path({ segments: run.map(p => [p.x, p.y]), insert: false }); it.simplify(tol * tol); q = fromPaper(it)[0].pts; }
    const l = out.at(-1); if (l) { l.ox = q[0].ox; l.oy = q[0].oy; l.k = 'c'; out.push(...q.slice(1)); } else { q[0].k = 'c'; out.push(...q); }
  });
  const z = out.pop(); out[0].ix = z.ix; out[0].iy = z.iy; return { closed: true, pts: out };
}

// ---------- Texte en tracés ----------
const loadScript = src => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error(src)); document.head.append(s); });
const faces = new Map(); let fontLib = null;
// Dessin exact pour les polices du studio ; null si le navigateur simule le gras ou l'italique
async function realFace(n) {
  fontLib ||= loadScript('vendor/opentype.min.js').then(() => loadScript('vendor/fontdata.js')); try { await fontLib; } catch { fontLib = null; return null; }
  const set = window.FONTDATA[n.font];
  if (!set) { try { return (await userFace(n)) ?? null; } catch { return null; } } // police importée ou de l'ordinateur
  if (n.italic) return null;
  const w = Object.keys(set).map(Number), t = n.weight, up = w.filter(x => x >= t), down = w.filter(x => x <= t).reverse();
  const pickW = t > 500 ? up[0] ?? down[0] : t < 400 ? down[0] ?? up[0] : up.find(x => x <= 500) ?? down[0] ?? up[0]; if (t >= 600 && pickW < 600) return null;
  const key = n.font + pickW; if (!faces.has(key)) faces.set(key, opentype.parse(Uint8Array.from(atob(set[pickW]), c => c.charCodeAt(0)).buffer)); return faces.get(key);
}
function letterMaker(n, face) {
  const cache = new Map();
  return c => {
    if (cache.has(c)) return cache.get(c); let subs = null; const g = face && [...c].length === 1 && face.charToGlyph(c);
    if (g && (g.index || !c.trim())) { const dd = g.getPath(0, 0, n.size).toPathData(4); subs = dd ? fromPaper(new paper.CompoundPath({ pathData: dd, insert: false })).map(s => { const a = s.pts[0], b = s.pts.at(-1); if (s.pts.length > 2 && dist(a, b) < 1e-3) { a.ix = b.ix; a.iy = b.iy; s.pts.pop(); } return { ...s, closed: true }; }) : []; }
    else if (!c.trim()) subs = [];
    else { // autre police : la lettre est dessinée en très grand, puis suivie au contour
      const E = 1000, f = { ...n, size: E, track: 0 }; setFont(mctx, f); const m = mctx.measureText(c), l = Math.ceil(m.actualBoundingBoxLeft) + 8, u = Math.ceil(m.actualBoundingBoxAscent) + 8, cv = newCanvas(l + m.actualBoundingBoxRight + 8, u + m.actualBoundingBoxDescent + 8), x = cv.getContext('2d'); setFont(x, f); x.fillText(c, l, u);
      subs = mapSubs(traceAlpha(cv), mul(mScale(n.size / E, n.size / E), mTrans(-l, -u)));
    }
    cache.set(c, subs); return subs;
  };
}
async function outlineText(keep) {
  const ids = need(n => n.type === 'text', 'Sélectionne un texte').map(n => n.id); if (!ids.length) return; const out = [];
  for (const id of ids) {
    let n = nodeOf(id); const face = await realFace(n); n = nodeOf(id); if (!n) continue; const make = letterMaker(n, face), L = [], on = n.onPath && glyphsOnPath(n);
    if (on) for (const g of on) L.push([g.c, mul(g.m, mTrans(-g.w / 2, 0))]);
    else if (letterFx(n)) for (const g of letterGlyphs(n)) L.push([g.c, mul(mul(n.m, g.M), mTrans(-g.adv / 2, 0)), g.sg]);
    else textLines(n).forEach(l => l.segs.forEach(sg => { const st = styleOf(n, sg.st); setFont(mctx, st); let s = ''; for (const { segment: c } of new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(sg.t)) { s += c; const a = mctx.measureText(s).width - mctx.measureText(c).width; /* tient compte du crénage */ L.push([c, mul(n.m, mTrans(lineX(n, l) + sg.x + a, l.y)), sg.st]); } }));
    const makers = new Map([['null', make]]); // texte riche : une forme de lettres par police et taille
    for (const [, , st] of L) { const k = JSON.stringify(st ?? null); if (!makers.has(k)) { const q = styleOf(n, st); makers.set(k, letterMaker(q, q.font === n.font ? face : await realFace(q))); } }
    const letters = L.map(([c, M, st]) => ({ c, st, subs: mapSubs(makers.get(JSON.stringify(st ?? null))(c), M) })).filter(l => l.subs.length); if (!letters.length) continue;
    const paints = [...n.fills, ...n.strokes], keepLook = { opacity: n.opacity, blend: n.blend, fx: clone(n.fx), ...(n.mask ? { mask: clone(n.mask) } : {}) }; let r;
    if (paints.some(p => p.type !== 'solid')) { // un dégradé traverse tout le mot : un seul tracé
      r = { ...mkPath(letters.flatMap(l => l.subs), clone(n.fills), clone(n.strokes), n.name), ...keepLook }; const b = bounds(r);
      [...r.fills, ...r.strokes].forEach((p, i) => { if (p.type === 'pattern') { const L = mul(inv(patFrame(p, r)), patMat(paints[i], n)); p.t = { x: L[4], y: L[5], s: Math.hypot(L[0], L[1]), a: Math.atan2(L[1], L[0]) * 180 / Math.PI }; return; } if (p.type === 'solid') return; const q = gradPts(paints[i], n), f = z => [(z.x - b.x) / (b.w || 1), (z.y - b.y) / (b.h || 1)], [x0, y0] = f(q.a), [x1, y1] = f(q.b); p.g = { x0, y0, x1, y1 }; });
    } else r = { ...mkGroup(letters.map(l => mkPath(l.subs, l.st?.color ? clone(n.fills).map(p => ({ ...p, color: l.st.color })) : clone(n.fills), clone(n.strokes), l.c)), n.name), ...keepLook };
    if (keep) { n.hidden = true; replaceNode(n.id, n, r); } else replaceNode(n.id, r); out.push(r.id);
  }
  if (!out.length) return toast('Ce texte n’a rien à convertir'); S.sel = new Set(out); S.pts.clear(); commit('Convertir le texte en tracés');
}
CMD.push(C('outtext', 'Convertir le texte en tracés', () => outlineText(false), 'ctrl+shift+o'), C('outkeep', 'Convertir en gardant le texte caché', () => outlineText(true)));

// ---------- Correcteur ----------
// La texture vient de la source, la couleur et la lumière viennent du pourtour de la zone.
function healStroke(d, off, reach) {
  const mc = d.clip ? d.tmp : d.buf, W = mc.width, H = mc.height, all = mc.getContext('2d').getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (all[(y * W + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const oc = d.out.getContext('2d'); oc.globalAlpha = 1; oc.globalCompositeOperation = 'copy'; oc.drawImage(d.old, 0, 0); oc.globalCompositeOperation = 'source-over'; if (x1 < 0) return;
  x0 = Math.max(0, x0 - 3); y0 = Math.max(0, y0 - 3); x1 = Math.min(W - 1, x1 + 3); y1 = Math.min(H - 1, y1 + 3); const w = x1 - x0 + 1, h = y1 - y0 + 1, N = w * h, img = d.old.getContext('2d').getImageData(0, 0, W, H).data;
  const M = new Uint8Array(N); for (let i = 0; i < N; i++) M[i] = all[((y0 + (i / w | 0)) * W + x0 + i % w) * 4 + 3];
  if (!off) off = findSource(img, all, W, H, M, x0, y0, w, h, reach);
  const src = new Float32Array(N * 3), df = new Float32Array(N * 3), known = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const x = x0 + i % w, y = y0 + (i / w | 0), k = (y * W + x) * 4; let a = 255, s = -1;
    if (off) { s = (clamp(Math.round(y + off.y), 0, H - 1) * W + clamp(Math.round(x + off.x), 0, W - 1)) * 4; a = img[s + 3]; }
    if (!M[i] && img[k + 3] && a) known[i] = 1; for (let c = 0; c < 3; c++) { const q = s < 0 ? 0 : img[s + c]; src[i * 3 + c] = q; if (known[i]) df[i * 3 + c] = img[k + c] - q; }
  }
  membrane(df, known, w, h);
  const o = oc.getImageData(x0, y0, w, h), op = S.brush.opacity / 255; for (let i = 0; i < N; i++) if (M[i]) { const a = M[i] * op; for (let c = 0; c < 3; c++) o.data[i * 4 + c] = lerp(o.data[i * 4 + c], clamp(src[i * 3 + c] + df[i * 3 + c], 0, 255), a); } oc.putImageData(o, x0, y0);
}
// Cherche autour de la zone l'endroit dont la texture ressemble le plus au pourtour
function findSource(img, all, W, H, M, x0, y0, w, h, reach) {
  const ring = [], inner = [], step = Math.max(1, Math.floor(Math.sqrt(w * h / 6000)));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) { if (M[y * w + x]) { inner.push([x0 + x, y0 + y]); continue; } let near = false; for (const [a, b] of [[-3, 0], [3, 0], [0, -3], [0, 3], [-step, 0], [step, 0], [0, -step], [0, step]]) { const p = x + a, q = y + b; if (p >= 0 && q >= 0 && p < w && q < h && M[q * w + p]) near = true; } if (near) ring.push([x0 + x, y0 + y]); }
  const thin = (a, n) => a.filter((_, i) => i % Math.ceil(a.length / n || 1) === 0), R = thin(ring, 300), I = thin(inner, 200); let bestO = null, bestC = Infinity; if (!R.length) return null;
  for (const f of [1.15, 1.6, 2.2, 3, 4.2, 6]) for (let i = 0; i < 24; i++) {
    const a = i / 24 * 2 * Math.PI, dx = Math.round(Math.cos(a) * reach * f), dy = Math.round(Math.sin(a) * reach * f);
    const free = p => { const x = p[0] + dx, y = p[1] + dy; if (x < 0 || y < 0 || x >= W || y >= H) return false; const k = (y * W + x) * 4 + 3; return img[k] > 250 && !all[k]; }; if (!I.every(free) || !R.every(p => p[0] + dx >= 0 && p[1] + dy >= 0 && p[0] + dx < W && p[1] + dy < H)) continue;
    let cost = 0; for (let c = 0; c < 3; c++) { let s = 0, s2 = 0; for (const [x, y] of R) { const q = img[(y * W + x) * 4 + c] - img[((y + dy) * W + x + dx) * 4 + c]; s += q; s2 += q * q; } const m = s / R.length; cost += s2 / R.length - m * m + m * m * .15; } cost += f * 2;
    if (cost < bestC) { bestC = cost; bestO = { x: dx, y: dy }; }
  }
  return bestO;
}
// Prolonge en douceur les valeurs connues : pyramide grossière puis relaxation
function membrane(f, known, w, h) {
  const fill = (v, k, W, H) => {
    if (W <= 2 && H <= 2) { const m = [0, 0, 0]; let n = 0; for (let i = 0; i < W * H; i++) if (k[i]) { n++; for (let c = 0; c < 3; c++) m[c] += v[i * 3 + c]; } for (let i = 0; i < W * H; i++) if (!k[i]) for (let c = 0; c < 3; c++) v[i * 3 + c] = n ? m[c] / n : 0; return; }
    const a = Math.ceil(W / 2), b = Math.ceil(H / 2), u = new Float32Array(a * b * 3), n = new Uint8Array(a * b);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!k[i]) continue; const j = (y >> 1) * a + (x >> 1); n[j]++; for (let c = 0; c < 3; c++) u[j * 3 + c] += v[i * 3 + c]; } for (let j = 0; j < a * b; j++) if (n[j]) for (let c = 0; c < 3; c++) u[j * 3 + c] /= n[j];
    fill(u, n, a, b); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!k[i]) { const j = (y >> 1) * a + (x >> 1); for (let c = 0; c < 3; c++) v[i * 3 + c] = u[j * 3 + c]; } }
    const list = []; for (let i = 0; i < W * H; i++) if (!k[i]) list.push(i);
    for (let t = 0; t < 24; t++) for (const i of list) { const x = i % W, y = i / W | 0, l = x ? i - 1 : i + 1, r = x < W - 1 ? i + 1 : i - 1, p = y ? i - W : i + W, q = y < H - 1 ? i + W : i - W; for (let c = 0; c < 3; c++) v[i * 3 + c] = ((v[(l < W * H ? l : i) * 3 + c]) + v[(r >= 0 ? r : i) * 3 + c] + v[(p < W * H ? p : i) * 3 + c] + v[(q >= 0 ? q : i) * 3 + c]) / 4; }
  };
  fill(f, known, w, h);
}
tools.heal = brushTool('heal', 'Correcteur', 'd', 'Peins sur un défaut pour l’effacer. Alt + clic choisit la source à la main.');
tools.heal.extra = function () { return this.src ? [el('button', { class: 'btn', onclick: () => { this.src = this.off = null; refresh(); } }, 'Source automatique')] : [el('span', { class: 'vide' }, 'Source automatique')]; };

// ---------- Recadrage ----------
// Change le plan de travail : rien n'est coupé, ce qui dépasse reste disponible.
let crop = null; S.cropRatio = 'libre'; S.cropGrid = 'tiers';
const RATIOS = [['libre', 'Libre'], ['orig', 'Proportions actuelles'], ['1', 'Carré'], ['0.8', '4:5'], ['1.5', '3:2'], ['0.6667', '2:3'], ['1.7778', '16:9'], ['0.5625', '9:16'], ['0.7071', 'A4']];
const cropBoard = () => crop && doc.boards.find(b => b.id === crop.id);
function openCrop(b) { crop = { id: b.id, cx: b.x + b.w / 2, cy: b.y + b.h / 2, w: b.w, h: b.h, a: 0, level: false }; applyRatio(); }
const ratioOf = () => { const b = cropBoard(); return S.cropRatio === 'libre' || !b ? 0 : S.cropRatio === 'orig' ? b.w / b.h : +S.cropRatio; };
function applyRatio() { const r = ratioOf(); if (!r) return; const b = cropBoard(); let w = b.w, h = w / r; if (h > b.h) { h = b.h; w = h * r; } Object.assign(crop, { w, h }); fitCrop(); }
function fitCrop() { // plus grand cadre incliné contenu dans le plan
  const b = cropBoard(), t = crop.a * Math.PI / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t)); crop.cx = b.x + b.w / 2; crop.cy = b.y + b.h / 2;
  const k = Math.min(b.w / (crop.w * c + crop.h * s), b.h / (crop.w * s + crop.h * c)); crop.w *= k; crop.h *= k;
}
const cropM = () => mul(mTrans(crop.cx, crop.cy), mRot(crop.a));
const cropPts = () => HANDLES.map(([u, v]) => app(cropM(), { x: (u - .5) * crop.w, y: (v - .5) * crop.h }));
function doCrop() {
  const b = cropBoard(); if (!b) return; const c = { x: crop.cx, y: crop.cy }, W = Math.max(1, Math.round(crop.w)), H = Math.max(1, Math.round(crop.h)), old = { x: b.x, y: b.y, w: b.w, h: b.h };
  if (Math.abs(crop.a) > 1e-4) doc.nodes.forEach(n => { const q = bounds(n) || (n.mask && mapBox({ x: 0, y: 0, w: n.mask.w, h: n.mask.h }, n.mask.m)); if (q && (doc.boards.length < 2 || hitsBox(q, old))) transform(n, mRot(-crop.a, c)); });
  // le coin garde sa place dans le document ; seul un angle fait tourner le contenu
  Object.assign(b, { x: round(c.x - crop.w / 2), y: round(c.y - crop.h / 2), w: W, h: H }); doc.sel = null; crop = null; setTool('select'); commit('Recadrer'); fitAll(); toast('Recadré. Ce qui dépasse du plan est conservé.');
}
tools.crop = {
  name: 'Recadrage', key: 'z', cursor: 'default', help: 'Ajuste le cadre, puis Entrée. Glisse hors du cadre pour l’incliner.',
  enter() { const c = unionBox(selected().map(bounds)); openCrop((c && doc.boards.find(b => hitsBox(b, c))) || doc.boards[0]); },
  leave() { crop = null; },
  opts: () => [pick('Proportions', S.cropRatio, RATIOS, v => { S.cropRatio = v; applyRatio(); refresh(); }), pick('Grille', S.cropGrid, [['tiers', 'Règle des tiers'], ['or', 'Nombre d’or'], ['grille', 'Quadrillage'], ['diag', 'Diagonales'], ['non', 'Sans grille']], v => { S.cropGrid = v; refresh(); }),
    num('Angle', -crop.a, v => { crop.a = clamp(-v, -45, 45); fitCrop(); refresh(); }, { min: -45, max: 45, step: .5, unit: '°', key: 'ca' }), num('L', crop.w, v => { crop.w = v; const r = ratioOf(); if (r) crop.h = v / r; refresh(); }, { min: 1, max: 20000, key: 'cw' }), num('H', crop.h, v => { crop.h = v; const r = ratioOf(); if (r) crop.w = v * r; refresh(); }, { min: 1, max: 20000, key: 'ch' }),
    el('button', { class: 'btn', 'aria-pressed': String(crop.level), onclick: () => { crop.level = !crop.level; hint(crop.level ? 'Trace une ligne le long de l’horizon ou d’un mur.' : undefined); } }, 'Redresser'), el('button', { class: 'btn', onclick: () => setTool('select') }, 'Annuler'), el('button', { class: 'btn plein', onclick: doCrop }, 'Recadrer')],
  hit(s) { const tol = matchMedia('(pointer: coarse)').matches ? 18 : 9, q = cropPts().map(toScr), i = q.findIndex(p => dist(p, s) < tol); if (i >= 0) return { t: 'size', i }; const l = app(inv(cropM()), toDoc(s)); return { t: Math.abs(l.x) <= crop.w / 2 && Math.abs(l.y) <= crop.h / 2 ? 'move' : 'turn' }; },
  hover(p, s) { if (!cropBoard()) return 'default'; if (crop.level) return 'crosshair'; const h = this.hit(s); return h.t === 'move' ? 'move' : h.t === 'turn' ? 'grab' : RESIZE[((Math.round((Math.atan2(HANDLES[h.i][1] - .5, HANDLES[h.i][0] - .5) + crop.a * Math.PI / 180) / (Math.PI / 4)) % 4) + 4) % 4]; },
  down(e, p, s) {
    if (!cropBoard()) return; if (crop.level) { D = { t: 'level', p0: p, p }; return; } const h = this.hit(s);
    if (h.t === 'turn') { const o = doc.boards.find(b => b.id !== crop.id && inBox(b, p)); if (o) { openCrop(o); refresh(); return; } } D = { ...h, p0: p, c: { ...crop } };
  },
  move(e, p) {
    if (!D) return; const c = D.c;
    if (D.t === 'level') { D.p = p; refresh({ ui: false }); return; }
    if (D.t === 'move') { crop.cx = c.cx + p.x - D.p0.x; crop.cy = c.cy + p.y - D.p0.y; }
    else if (D.t === 'turn') { let a = c.a + (Math.atan2(p.y - c.cy, p.x - c.cx) - Math.atan2(D.p0.y - c.cy, D.p0.x - c.cx)) * 180 / Math.PI; a = ((a + 540) % 360) - 180; if (e.shiftKey) a = Math.round(a / 5) * 5; crop.a = clamp(a, -45, 45); hint(`${round(-crop.a, 1)}°`); }
    else {
      const M = mul(mTrans(c.cx, c.cy), mRot(c.a)), q = app(inv(M), p), [u, v] = HANDLES[D.i], ce = e.altKey, r = ratioOf() || (e.shiftKey ? c.w / c.h : 0), ax = ce ? 0 : (.5 - u) * c.w, ay = ce ? 0 : (.5 - v) * c.h, f = ce ? 2 : 1, m = 4 / S.view.z;
      let w = u === .5 ? c.w : Math.max(m, (q.x - ax) * (u ? 1 : -1) * f), h = v === .5 ? c.h : Math.max(m, (q.y - ay) * (v ? 1 : -1) * f);
      if (r) { if (u === .5) w = h * r; else if (v === .5) h = w / r; else if (w / h > r) h = w / r; else w = h * r; }
      const k = app(M, { x: ce || u === .5 ? 0 : ax + (u ? w : -w) / 2, y: ce || v === .5 ? 0 : ay + (v ? h : -h) / 2 }); Object.assign(crop, { w, h, cx: k.x, cy: k.y }); hint(`${Math.round(w)} × ${Math.round(h)}`);
    }
    refresh({ ui: false });
  },
  up() {
    const d = D; D = null; if (!d) return; if (d.t === 'level' && dist(d.p0, d.p) * S.view.z > 12) { let a = Math.atan2(d.p.y - d.p0.y, d.p.x - d.p0.x) * 180 / Math.PI; a -= Math.round(a / 90) * 90; crop.level = false; crop.a = clamp(a, -45, 45); fitCrop(); }
    refresh();
  },
  overlay(ctx) {
    if (!cropBoard()) return; const q = cropPts().map(toScr), W = scene.clientWidth, H = scene.clientHeight, o = new Path2D(); o.rect(0, 0, W, H); [0, 2, 4, 6].forEach((i, k) => k ? o.lineTo(q[i].x, q[i].y) : o.moveTo(q[i].x, q[i].y)); o.closePath(); ctx.fillStyle = 'rgba(20,32,43,.55)'; ctx.fill(o, 'evenodd');
    const at = (u, v) => ({ x: lerp(lerp(q[0].x, q[2].x, u), lerp(q[6].x, q[4].x, u), v), y: lerp(lerp(q[0].y, q[2].y, u), lerp(q[6].y, q[4].y, u), v) }), ln = (a, b) => { ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2.5; line(ctx, a, b); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1; line(ctx, a, b); };
    const g = { tiers: [1 / 3, 2 / 3], or: [.382, .618], grille: [1, 2, 3, 4, 5, 6, 7].map(i => i / 8) }[S.cropGrid] || []; g.forEach(t => { ln(at(t, 0), at(t, 1)); ln(at(0, t), at(1, t)); }); if (S.cropGrid === 'diag') { ln(at(0, 0), at(1, 1)); ln(at(1, 0), at(0, 1)); }
    [[0, 2], [2, 4], [4, 6], [6, 0]].forEach(([a, b]) => ln(q[a], q[b])); q.forEach(p => dot(ctx, p, 5, '#fff', '#14202B', true)); if (D?.t === 'level') { ctx.lineWidth = 2; ctx.strokeStyle = ROUGE; line(ctx, toScr(D.p0), toScr(D.p)); ctx.lineWidth = 1; }
  },
};
addEventListener('keydown', e => { if (S.tool !== 'crop' || typing(e) || document.querySelector('dialog[open], .pop')) return; if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); e.stopImmediatePropagation(); doCrop(); } }, true);

// ---------- AVIF ----------
// Une image AVIF est une image clé AV1 dans une boîte HEIF. Le navigateur encode, on écrit la boîte.
const u8 = (...p) => { const a = p.flat(1).map(q => q instanceof Uint8Array ? q : typeof q === 'string' ? new TextEncoder().encode(q) : new Uint8Array([q])), o = new Uint8Array(a.reduce((s, q) => s + q.length, 0)); let i = 0; a.forEach(q => { o.set(q, i); i += q.length; }); return o; };
const be = (v, n) => Uint8Array.from({ length: n }, (_, i) => Math.floor(v / 256 ** (n - 1 - i)) & 255);
const bx = (t, ...p) => { const b = u8(...p); return u8(be(b.length + 8, 4), t, b); }, fbx = (t, v, f, ...p) => bx(t, v, be(f, 3), ...p);
async function av1Still(y, u, v, w, h, quant) {
  const base0 = { width: w, height: h, bitrateMode: 'quantizer', latencyMode: 'quality', framerate: 1 }; let cfg = null;
  for (const l of ['08', '12', '16']) { const c = { ...base0, codec: `av01.0.${l}M.08` }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) { cfg = c; break; } } catch { /* niveau suivant */ } } if (!cfg) throw new Error('avif');
  let out = null, err = null; const enc = new VideoEncoder({ output: c => { out ||= new Uint8Array(c.byteLength); c.copyTo(out); }, error: e => { err = e; } }); enc.configure(cfg);
  const fr = new VideoFrame(u8(y, u, v), { format: 'I420', codedWidth: w, codedHeight: h, timestamp: 0, colorSpace: { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'smpte170m', fullRange: true } });
  enc.encode(fr, { keyFrame: true, av1: { quantizer: quant } }); fr.close(); try { await enc.flush(); } catch (e) { err ||= e; } if (enc.state !== 'closed') enc.close(); if (err || !out) throw err || new Error('avif');
  const keep = []; let seq = null; // on retire le délimiteur temporel, interdit dans un fichier AVIF
  for (let i = 0; i < out.length;) { const s = i, hd = out[i++], t = hd >> 3 & 15; if (hd & 4) i++; let n = 0; if (hd & 2) { for (let k = 0; k < 8; k++) { const b = out[i++]; n += (b & 127) * 2 ** (7 * k); if (!(b & 128)) break; } } else n = out.length - i; if (t === 1) seq = out.subarray(i, i + n); if (t !== 2) keep.push(out.subarray(s, i + n)); i += n; }
  let bit = 0; const rd = n => { let r = 0; while (n--) { r = r * 2 + (seq[bit >> 3] >> 7 - (bit & 7) & 1); bit++; } return r; }; let level = 8, tier = 0;
  if (seq) { rd(3); rd(1); if (rd(1)) level = rd(5); else if (!rd(1)) { rd(1); rd(5); rd(12); level = rd(5); if (level > 7) tier = rd(1); } }
  return { data: u8(keep), av1C: bx('av1C', 0x81, level, tier << 7 | 0x0c, 0) };
}
async function encodeAvif(cv, q) {
  if (!('VideoEncoder' in window)) throw new Error('avif');
  const w = cv.width, h = cv.height, cw = w + 1 >> 1, ch = h + 1 >> 1, d = cv.getContext('2d').getImageData(0, 0, w, h).data, n = w * h, Y = new Uint8ClampedArray(n), U = new Uint8ClampedArray(cw * ch), Vv = new Uint8ClampedArray(cw * ch), A = new Uint8Array(n); let clear = false;
  for (let i = 0, k = 0; i < n; i++, k += 4) { Y[i] = .299 * d[k] + .587 * d[k + 1] + .114 * d[k + 2]; A[i] = d[k + 3]; if (A[i] < 255) clear = true; }
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { // une couleur pour quatre pixels, pondérée par leur opacité
    let r = 0, g = 0, b = 0, t = 0; for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) { const k = (Math.min(h - 1, j * 2 + v) * w + Math.min(w - 1, i * 2 + u)) * 4, a = d[k + 3] + .001; r += d[k] * a; g += d[k + 1] * a; b += d[k + 2] * a; t += a; }
    r /= t; g /= t; b /= t; U[j * cw + i] = 128 - .168736 * r - .331264 * g + .5 * b; Vv[j * cw + i] = 128 + .5 * r - .418688 * g - .081312 * b;
  }
  const qz = Math.round(clamp(250 * ((100 - q) / 100) ** .65, 2, 250)), still = (y, u, v, z) => av1Still(y, u, v, w, h, z).catch(e => { if (z < 64) throw e; return av1Still(y, u, v, w, h, z >> 2); }), b8 = a => new Uint8Array(a.buffer), main = await still(b8(Y), b8(U), b8(Vv), qz), grey = new Uint8Array(cw * ch).fill(128), al = clear ? await still(A, grey, grey, qz >> 1) : null, items = al ? [main, al] : [main];
  const props = [fbx('ispe', 0, 0, be(w, 4), be(h, 4)), fbx('pixi', 0, 0, 3, 8, 8, 8), main.av1C, bx('colr', 'nclx', be(1, 2), be(13, 2), be(6, 2), 0x80)]; if (al) props.push(al.av1C, fbx('auxC', 0, 0, 'urn:mpeg:mpegB:cicp:systems:auxiliary:alpha', 0));
  const ipma = fbx('ipma', 0, 0, be(items.length, 4), be(1, 2), 4, 1, 2, 0x83, 4, ...(al ? [be(2, 2), 4, 1, 2, 0x85, 6] : [])), ftyp = bx('ftyp', 'avif', be(0, 4), 'avif', 'mif1', 'miaf', 'MA1B');
  const meta = at => { let o = at; return fbx('meta', 0, 0, fbx('hdlr', 0, 0, be(0, 4), 'pict', be(0, 12), 0), fbx('pitm', 0, 0, be(1, 2)), fbx('iloc', 0, 0, 0x44, 0, be(items.length, 2), ...items.flatMap((t, i) => { const r = [be(i + 1, 2), be(0, 2), be(1, 2), be(o, 4), be(t.data.length, 4)]; o += t.data.length; return r; })), fbx('iinf', 0, 0, be(items.length, 2), ...items.map((_, i) => fbx('infe', 2, 0, be(i + 1, 2), be(0, 2), 'av01', i ? 'Alpha' : 'Color', 0))), ...(al ? [fbx('iref', 0, 0, bx('auxl', be(2, 2), be(1, 2), be(1, 2)))] : []), bx('iprp', bx('ipco', ...props), ipma)); };
  const size = ftyp.length + meta(0).length + 8, blob = new Blob([ftyp, meta(size), bx('mdat', ...items.map(t => t.data))], { type: 'image/avif' });
  (await createImageBitmap(blob)).close(); return blob; // relecture : un fichier illisible n'est jamais proposé
}
