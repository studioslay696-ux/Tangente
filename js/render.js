// Rendu du document sur un canevas 2D. Sert à l'écran, aux vignettes et à l'export.
'use strict';

const BLENDS = [['normal', 'Normal'], ['darken', 'Obscurcir'], ['multiply', 'Produit'], ['color-burn', 'Densité couleur +'], ['lighten', 'Éclaircir'], ['screen', 'Superposition'], ['color-dodge', 'Densité couleur −'], ['overlay', 'Incrustation'], ['soft-light', 'Lumière tamisée'], ['hard-light', 'Lumière crue'], ['difference', 'Différence'], ['exclusion', 'Exclusion'], ['hue', 'Teinte'], ['saturation', 'Saturation'], ['color', 'Couleur'], ['luminosity', 'Luminosité']];
const gco = b => !b || b === 'normal' ? 'source-over' : b;
const cssVar = v => getComputedStyle(document.body).getPropertyValue(v).trim();

const adjCss = a => {
  const v = { ...ADJ0, ...a }, o = [], t = lutCss(a);
  if (t) o.push(t);
  if (v.brightness !== 100) o.push(`brightness(${v.brightness}%)`);
  if (v.contrast !== 100) o.push(`contrast(${v.contrast}%)`);
  if (v.saturate !== 100) o.push(`saturate(${v.saturate}%)`);
  if (v.hue) o.push(`hue-rotate(${v.hue}deg)`);
  if (v.sepia) o.push(`sepia(${v.sepia}%)`);
  if (v.grayscale) o.push(`grayscale(${v.grayscale}%)`);
  if (v.invert) o.push(`invert(${v.invert}%)`);
  return o.join(' ');
};
const fxCss = (fx, k) => (fx || []).filter(f => f.on !== false && (f.type === 'blur' || f.type === 'shadow')).map(f => f.type === 'blur' ? `blur(${f.blur * k}px)`
  : `drop-shadow(${f.dx * k}px ${f.dy * k}px ${f.blur * k / 2}px ${rgba(col(f.color), f.opacity)})`).join(' ');

// Dégradé : positions relatives à la boîte locale de l'objet
function gradPts(p, n) {
  const g = p.g || { x0: 0, y0: 0.5, x1: 1, y1: 0.5 };
  let b, M = ID;
  if (n.type === 'shape') { b = { x: 0, y: 0, w: n.w, h: n.h }; M = n.m; }
  else if (n.type === 'text' && !n.onPath) { b = textBox(n); M = n.m; }
  else b = bounds(n) || { x: 0, y: 0, w: 1, h: 1 };
  const w = b.w || 1, h = b.h || 1;
  return { a: app(M, { x: b.x + g.x0 * w, y: b.y + g.y0 * h }), b: app(M, { x: b.x + g.x1 * w, y: b.y + g.y1 * h }), box: { ...b, w, h }, M };
}
function paintStyle(ctx, p, n, back = ID) {
  if (p.type === 'solid') return rgba(col(p.color), p.opacity ?? 1);
  if (p.type === 'pattern') return patPaint(ctx, p, n, back);
  if (p.type === 'mesh') return meshPaint(ctx, p, n, back);
  const q = gradPts(p, n), a = app(back, q.a), b = app(back, q.b);
  const g = p.type === 'linear' ? ctx.createLinearGradient(a.x, a.y, b.x, b.y)
    : p.type === 'radial' ? ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, Math.max(0.01, dist(a, b)))
      : ctx.createConicGradient(Math.atan2(b.y - a.y, b.x - a.x), a.x, a.y);
  gradStops(p).forEach(([o, c, al]) => g.addColorStop(clamp(o, 0, 1), rgba(c, al * (p.opacity ?? 1))));
  return g;
}

const isOn = p => p.on !== false;
function setStroke(ctx, s, k = 1) {
  ctx.lineWidth = s.width * k; ctx.lineCap = s.cap || 'butt'; ctx.lineJoin = s.join || 'miter'; ctx.miterLimit = 10;
  ctx.setLineDash(s.dash?.some(v => v > 0) ? s.dash : []);
}
function drawGeom(ctx, n, subs) {
  const path = toPath2D(subs), rule = n.rule || 'nonzero';
  for (const f of n.fills) if (isOn(f)) { ctx.fillStyle = paintStyle(ctx, f, n); ctx.fill(path, rule); }
  for (const s of n.strokes) {
    if (!isOn(s) || !(s.width > 0)) continue;
    ctx.save();
    const br = brushOf(s); if (br && br.kind !== 'calli') { drawBrush(ctx, n, subs, s, br); ctx.restore(); continue; }
    ctx.strokeStyle = paintStyle(ctx, s, n); const vary = banded(s);
    const closed = subs.length && subs.every(q => q.closed);
    if (closed && s.align === 'inner') { ctx.clip(path, rule); setStroke(ctx, s, 2); }
    else if (closed && s.align === 'outer') {
      const b = subsBounds(subs), m = strokeMax(s) * 12 + 10, out = new Path2D();
      out.rect(b.x - m, b.y - m, b.w + 2 * m, b.h + 2 * m); out.addPath(path);
      ctx.clip(out, 'evenodd'); setStroke(ctx, s, 2);
    } else setStroke(ctx, s);
    if (vary) { ctx.fillStyle = ctx.strokeStyle; ctx.fill(toPath2D(bandSubs(subs, s, closed && (s.align === 'inner' || s.align === 'outer') ? 2 : 1))); } else ctx.stroke(path);
    const hs = arrowSubs(subs, s); if (hs.length) { ctx.fillStyle = ctx.strokeStyle; ctx.fill(toPath2D(hs)); } // pointes de flèche
    ctx.restore();
  }
}
function drawText(ctx, n) {
  const glyphs = n.onPath && glyphsOnPath(n), lines = glyphs ? null : textLines(n), lg = !glyphs && letterFx(n) && letterGlyphs(n, lines);
  const run = fn => {
    if (glyphs) for (const g of glyphs) { ctx.save(); ctx.transform(...g.m); fn(g.c, -g.w / 2, 0, g.m); ctx.restore(); }
    else if (lg) for (const g of lg) { ctx.save(); ctx.transform(...n.m); ctx.transform(...g.M); fn(g.c, -g.adv / 2, 0, mul(n.m, g.M), g.sg); ctx.restore(); } // lettre par lettre
    else { ctx.save(); ctx.transform(...n.m); lines.forEach(l => l.segs.forEach(g => fn(g.t, lineX(n, l) + g.x, l.y, n.m, g.st))); ctx.restore(); }
  };
  // texte riche : chaque morceau garde sa police et sa taille ; sa couleur remplace celle des remplissages
  for (const f of n.fills) if (isOn(f)) run((t, x, y, M, st) => { setFont(ctx, styleOf(n, st)); ctx.fillStyle = st?.color || paintStyle(ctx, f, n, inv(M)); ctx.fillText(t, x, y); });
  for (const s of n.strokes) if (isOn(s) && s.width > 0) run((t, x, y, M, st) => { setFont(ctx, styleOf(n, st)); setStroke(ctx, s); ctx.strokeStyle = paintStyle(ctx, s, n, inv(M)); ctx.strokeText(t, x, y); });
}

// Calques temporaires pour l'opacité de groupe, les modes de fusion et les effets
const pool = [];
function tempLayer(ctx) {
  const c = pool.pop() || document.createElement('canvas');
  c.width = ctx.canvas.width; c.height = ctx.canvas.height; // remet aussi l'état à zéro
  const x = c.getContext('2d');
  x.setTransform(ctx.getTransform());
  return x;
}
function dropLayer(ctx, x, alpha, blend, filter) {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha *= alpha; ctx.globalCompositeOperation = gco(blend);
  if (filter) ctx.filter = filter;
  ctx.drawImage(x.canvas, 0, 0); ctx.restore(); pool.push(x.canvas);
}

// Aspect sur le bord seulement : l'opacité et la fusion agissent depuis le bord de l'objet jusqu'à n.aspEdge vers l'intérieur,
// puis s'estompe vite ; le cœur de l'objet reste tel quel. Le bord se trouve en floutant le vide autour de l'objet, puis par un seuil.
// « Le long de l'objet » (n.aspLin = { a : angle, s, e : début et fin en % }) : même effet, mais d'un bout à l'autre de l'objet
const edgeOn = n => (n.aspEdge > 0 || !!n.aspLin) && !n.aspKeep && (n.opacity < 1 || (n.blend || 'normal') !== 'normal' || !!n.aspEdgeStyle);
// Styles du bord pour les motifs : vers l'extérieur, les traits s'affinent, raccourcissent ou s'espacent (au lieu de s'estomper)
const hash1 = i => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
// Distance de chaque pixel plein au vide le plus proche (deux passes, à peu près euclidienne)
function inkDistance(d, w, h) {
  const D = new Float32Array(w * h), BIG = 1e6, R2 = Math.SQRT2;
  for (let i = 0; i < w * h; i++) D[i] = d[i * 4 + 3] >= 128 ? BIG : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!D[i]) continue; let v = D[i];
    v = Math.min(v, (x ? D[i - 1] : 0) + 1, (y ? D[i - w] : 0) + 1, (x && y ? D[i - w - 1] : 0) + R2, (y && x < w - 1 ? D[i - w + 1] : 0) + R2); D[i] = v; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (!D[i]) continue; let v = D[i];
    v = Math.min(v, (x < w - 1 ? D[i + 1] : 0) + 1, (y < h - 1 ? D[i + w] : 0) + 1, (x < w - 1 && y < h - 1 ? D[i + w + 1] : 0) + R2, (y < h - 1 && x ? D[i + w - 1] : 0) + R2); D[i] = v; }
  return D;
}
function edgeStyle(bx, prog, n, Ts) {
  const w = bx.canvas.width, h = bx.canvas.height, mode = n.aspEdgeStyle, B = bx.getImageData(0, 0, w, h), d = B.data, P = prog.getImageData(0, 0, w, h).data;
  // repère du motif : rangées et longueur des traits suivent ses tuiles ; sans motif, des rangées de 14 px
  const p = [...(n.fills || []), ...(n.strokes || [])].find(q => q.type === 'pattern' && q.on !== false), def = p && patDef(p.ref);
  let S = Ts, rh = 14, cw = 24;
  if (def) { const c = cellOf(def); S = mul(Ts, patMat(p, n)); rh = /brick|hex/.test(def.layout) ? c.h / 2 : c.h; cw = c.w; }
  const Mi = inv(S), unit = Math.sqrt(Math.abs(S[0] * S[3] - S[1] * S[2])) || 1; // pixels d'écran par unité du motif
  const ease = t => t * t * (3 - 2 * t), tint = n.aspEdgeTint?.color ? hexRgb(col(n.aspEdgeTint.color)) : null;
  let Dt = null, Dmax = 1;
  if (mode === 'fin') { Dt = inkDistance(d, w, h); // demi-épaisseur des traits : on les ronge de l'intérieur, ils restent nets
    const hs = []; for (let i = 0; i < Dt.length; i += 7) if (Dt[i] > 0 && Dt[i] < 1e5) hs.push(Dt[i]); hs.sort((a, b) => a - b); Dmax = Math.max(1, hs[Math.floor(hs.length * .97)] || 1); }
  const L = Math.max(cw * 2, rh * 4), aa = 1 / (unit * L), ra = 1 / (unit * rh); // longueur d'un tiret au plus fort ; un pixel en unités du motif
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; if (!d[i + 3]) continue; const t = P[i + 3] / 255; if (t <= 0) continue;
    let k = 1;
    if (mode === 'fin') { // épaisseur au sous-pixel : la couverture du pixel de bord compte, le trait s'amincit en douceur
      const r = Dt[i >> 2], a = d[i + 3] / 255, sd = r >= 1e5 ? 9 : r > 0 ? r - 1 + a : a, thr = ease(t) * (Dmax + .2);
      d[i + 3] = clamp(sd - thr, 0, 1) * 255; k = 1; }
    else { const u = Mi[0] * (x + .5) + Mi[2] * (y + .5) + Mi[4], v = Mi[1] * (x + .5) + Mi[3] * (y + .5) + Mi[5], row = Math.floor(v / rh), hr = hash1(row);
      if (mode === 'espace') k = clamp((hr * .95 + .03 - t) / .06, 0, 1) ** 2; // la rangée s'arrête en s'effilant un peu, pas d'un coup
      else { const fr = u / L + hr * 7.3, q = fr - Math.floor(fr), keep = 1 - .94 * ease(clamp((t - .04) / .96, 0, 1)); k = keep >= 1 ? 1 : clamp((keep - q) / aa + .5, 0, 1) * clamp(q / aa + .5, 0, 1); } }
    d[i + 3] *= k;
    if (tint && d[i + 3]) { const m = ease(clamp(t * 1.6, 0, 1)); d[i] += (tint[0] - d[i]) * m; d[i + 1] += (tint[1] - d[i + 1]) * m; d[i + 2] += (tint[2] - d[i + 2]) * m; } // dégradé de couleur vers le bord ; la couleur arrive avant que les traits ne s'effacent
  }
  bx.putImageData(B, 0, 0);
}
const edgeCache = new Map();
const keyNum = (k, v) => typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v; // clés de cache : sans les miettes de calcul
function drawEdgeAspect(ctx, n, k, ready) { // ready : l'objet déjà dessiné dans un calque (sable, etc.)
  const T = ctx.getTransform(), W = ctx.canvas.width, H = ctx.canvas.height, sc = Math.hypot(T.a, T.b) || k, sg = Math.max(.5, (n.aspLin ? 0 : n.aspEdge || 0) * sc / 1.5);
  // tout se fait dans la zone de l'objet (pas tout l'écran) ; le résultat est gardé, et resservi décalé quand on ne fait que déplacer l'objet
  const q = bounds(n), fxPad = (n.fx || []).some(f => f.on !== false && (f.type === 'shadow' || f.type === 'blur')) ? 80 * sc : 0, pad = Math.ceil(sg * 3 + fxPad) + 2;
  const scr = (x, y) => [T.a * x + T.c * y + T.e, T.b * x + T.d * y + T.f];
  let x0 = 0, y0 = 0, x1 = W, y1 = H, ox = 0, oy = 0, free = false;
  if (q) { const cs = [[q.x, q.y], [q.x + q.w, q.y], [q.x, q.y + q.h], [q.x + q.w, q.y + q.h]].map(([x, y]) => scr(x, y));
    const mx = Math.min(...cs.map(p => p[0])), my = Math.min(...cs.map(p => p[1])), ax = Math.floor(mx) - pad, ay = Math.floor(my) - pad; // taille fixe : ne varie pas d'un pixel selon la position
    const bx = ax + Math.ceil(Math.max(...cs.map(p => p[0])) - mx) + 2 * pad + 1, by = ay + Math.ceil(Math.max(...cs.map(p => p[1])) - my) + 2 * pad + 1;
    x0 = clamp(ax, 0, W); x1 = clamp(bx, 0, W); y0 = clamp(ay, 0, H); y1 = clamp(by, 0, H);
    free = x0 === ax && x1 === bx && y0 === ay && y1 === by; // entièrement visible : le rendu ne dépend pas de la position
    [ox, oy] = scr(q.x, q.y); }
  const w = x1 - x0, h = y1 - y0; if (w <= 0 || h <= 0) { if (ready) pool.push(ready.canvas); return; }
  let id = n;
  if (free) { id = clone(n); transform(id, mTrans(-q.x, -q.y)); }
  const key = JSON.stringify([id, free ? [T.a, T.b, T.c, T.d, w, h] : [T.a, T.b, T.c, T.d, T.e, T.f, W, H]], keyNum), ck = n.id + '|' + W + 'x' + H; // une entrée par taille de toile : écran, miniatures…
  let hit = edgeCache.get(ck);
  if (hit?.key !== key) {
    const body = ready || tempLayer(ctx); if (!ready) { drawBody(body, n, k); if (n.mask && n.mask.on !== false) maskOut(body, n.mask, k); }
    const mk = (cw, chh) => { const c = document.createElement('canvas'); c.width = cw; c.height = chh; return c.getContext('2d', { willReadFrequently: true }); };
    let prog = null, edge; // avancée de l'effet : 0 = rien, 1 = effet entier ; prog pour les styles de motif, edge pour l'opacité
    if (n.aspLin) { // le long de l'objet : une rampe linéaire sur toute sa longueur, dans la direction choisie
      const L = n.aspLin, a = (L.a || 0) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), b = q || { x: 0, y: 0, w: 1, h: 1 };
      const pr = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => x * dx + y * dy), lo = Math.min(...pr), hi = Math.max(...pr), cx = b.x + b.w / 2, cy = b.y + b.h / 2, c0 = (lo + hi) / 2;
      const at = v => { const [X, Y] = scr(cx + dx * (v - c0), cy + dy * (v - c0)); return [X - x0, Y - y0]; };
      const [ax, ay] = at(lo + (hi - lo) * (L.s ?? 0) / 100), [bx2, by2] = at(lo + (hi - lo) * (L.e ?? 100) / 100);
      const ramp = () => { const e = mk(w, h), gr = e.createLinearGradient(ax, ay, bx2, by2); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)'); e.fillStyle = gr; e.fillRect(0, 0, w, h); return e; };
      edge = ramp(); if (n.aspEdgeStyle) prog = ramp();
    } else {
    // le flou se calcule en plus petit quand il est large (même résultat, bien plus rapide)
    const f = Math.max(1, Math.min(8, Math.floor(sg / 3))), sw = Math.max(1, Math.ceil(w / f)), shh = Math.max(1, Math.ceil(h / f));
    const out = mk(sw, shh); out.fillStyle = '#000'; out.fillRect(0, 0, sw, shh); out.globalCompositeOperation = 'destination-out'; out.drawImage(body.canvas, x0, y0, w, h, 0, 0, w / f, h / f);
    // la silhouette pleine de l'objet aussi : les trous d'un motif (rayures, pois…) ne sont pas des bords
    const g = geom(n); if (g.length) { out.setTransform(T.a / f, T.b / f, T.c / f, T.d / f, (T.e - x0) / f, (T.f - y0) / f); out.fillStyle = '#000'; out.fill(toPath2D(g), n.rule || 'nonzero');
      const sw0 = Math.max(0, ...leaves([n]).flatMap(z => (z.strokes || []).filter(isOn).map(st => st.width || 0))); if (sw0) { out.lineWidth = sw0; out.lineJoin = 'round'; out.stroke(toPath2D(g)); } out.setTransform(1, 0, 0, 1, 0, 0); }
    const m = mk(sw, shh); m.filter = `blur(${sg / f}px)`; m.drawImage(out.canvas, 0, 0); m.filter = 'none';
    // seuil : le vide flouté vaut ~0,07 à la largeur choisie et ~0,15 aux 7 dixièmes ; on en fait un bord net, plein jusque-là puis fondu court
    const im = m.getImageData(0, 0, sw, shh), D = im.data, lo = .068 * 255, hi = .147 * 255;
    // avancée vers le bord : 0 à la limite intérieure, 1 sur le bord (pour les styles de motif)
    if (n.aspEdgeStyle) { const pd = new ImageData(sw, shh); for (let i = 3; i < D.length; i += 4) pd.data[i] = clamp((D[i] - lo) / (127.5 - lo), 0, 1) * 255;
      const pc = mk(sw, shh); pc.putImageData(pd, 0, 0); prog = mk(w, h); prog.imageSmoothingEnabled = true; prog.drawImage(pc.canvas, 0, 0, w / f, h / f, 0, 0, w, h); }
    for (let i = 3; i < D.length; i += 4) { const v = (D[i] - lo) / (hi - lo); D[i] = v <= 0 ? 0 : v >= 1 ? 255 : v * v * (3 - 2 * v) * 255; D[i - 3] = D[i - 2] = D[i - 1] = 0; }
    m.putImageData(im, 0, 0);
    edge = mk(w, h); edge.imageSmoothingEnabled = true; edge.drawImage(m.canvas, 0, 0, w / f, h / f, 0, 0, w, h);
    }
    let src = body.canvas, sx = -x0, sy = -y0;
    if (prog) { const b2 = mk(w, h); b2.drawImage(body.canvas, -x0, -y0); edgeStyle(b2, prog, n, [T.a, T.b, T.c, T.d, T.e - x0, T.f - y0]); src = b2.canvas; sx = sy = 0; }
    // fusion normale : une seule image, alpha × (1 − bord × (1 − opacité)). Deux morceaux superposés laissaient une bande claire là où ils se raccordent
    let one = null; if ((n.blend || 'normal') === 'normal') { one = mk(w, h); one.drawImage(src, sx, sy); if (n.opacity < 1) { one.globalAlpha = 1 - n.opacity; one.globalCompositeOperation = 'destination-out'; one.drawImage(edge.canvas, 0, 0); } }
    const core = mk(w, h); core.drawImage(src, sx, sy); core.globalCompositeOperation = 'destination-out'; core.drawImage(edge.canvas, 0, 0); // le cœur
    edge.globalCompositeOperation = 'source-in'; edge.drawImage(src, sx, sy); // la part du bord, aux couleurs de l'objet
    pool.push(body.canvas); hit = { key, one: one?.canvas, core: core.canvas, edge: edge.canvas, rx: x0 - ox, ry: y0 - oy }; edgeCache.set(ck, hit);
    if (edgeCache.size > 30) edgeCache.delete(edgeCache.keys().next().value);
  } else if (ready) pool.push(ready.canvas);
  const px = free ? Math.round(ox + hit.rx) : x0, py = free ? Math.round(oy + hit.ry) : y0;
  // le cœur tel quel, puis le bord avec l'opacité, la fusion et les effets
  if (hit.one) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); const fx = fxCss(n.fx, k); if (fx) ctx.filter = fx; ctx.drawImage(hit.one, px, py); ctx.restore(); return; }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(hit.core, px, py);
  ctx.globalAlpha *= n.opacity; ctx.globalCompositeOperation = gco(n.blend); const fx = fxCss(n.fx, k); if (fx) ctx.filter = fx;
  ctx.drawImage(hit.edge, px, py); ctx.restore();
}
// Retire d'un calque temporaire ce que le masque cache
function maskOut(x, m, k) {
  const c = canvasOf(m); if (!c) return;
  x.save(); x.filter = m.feather ? `blur(${m.feather * k}px)` : 'none'; x.globalAlpha = m.density; x.globalCompositeOperation = 'destination-out';
  x.transform(...m.m); x.drawImage(c, 0, 0, m.w, m.h); x.restore();
}
function drawNode(ctx, n, k) {
  if (n.hidden) return;
  if (S.editing === n.id) { if (S.editPreview?.id !== n.id) return; n = S.editPreview; } // aperçu des effets de lettres pendant l'écriture
  const masked = n.mask && n.mask.on !== false;
  if (n.type === 'adjust') { // agit sur tout ce qui est dessous
    const f = adjCss(n.adj);
    if (!f || !n.opacity) return;
    const x = tempLayer(ctx);
    x.setTransform(1, 0, 0, 1, 0, 0); x.filter = f; x.drawImage(ctx.canvas, 0, 0);
    if (masked) { x.setTransform(ctx.getTransform()); maskOut(x, n.mask, k); }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = n.opacity;
    if (n.opacity === 1 && !masked) ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(x.canvas, 0, 0); ctx.restore(); pool.push(x.canvas);
    return;
  }
  const gr = typeof grainOn === 'function' && grainOn(n); if (gr) { drawGrain(ctx, n, k, gr); return; } // Fumée / sable : l'objet passe en grains
  if (edgeOn(n)) { drawEdgeAspect(ctx, n, k); return; }
  const fx = fxCss(n.fx, k), paints = n.fills ? n.fills.filter(isOn).length + n.strokes.filter(isOn).length : n.type === 'pixel' ? 1 : 9;
  if (masked || ((n.opacity < 1 || n.blend !== 'normal' || fx) && (paints > 1 || fx))) {
    const x = tempLayer(ctx); drawBody(x, n, k); if (masked) maskOut(x, n.mask, k); dropLayer(ctx, x, n.opacity, n.blend, fx); return;
  }
  ctx.save(); ctx.globalAlpha *= n.opacity;
  if (n.blend !== 'normal') ctx.globalCompositeOperation = gco(n.blend);
  drawBody(ctx, n, k); ctx.restore();
}
function drawBody(ctx, n, k) {
  if (n.type === 'group') {
    for (const M of repMats(n)) {
      ctx.save(); ctx.transform(...M);
      let list = n.children;
      if (n.clip && list.length) { const top = list.at(-1); ctx.clip(toPath2D(geom(top)), top.rule || 'nonzero'); list = list.slice(0, -1); }
      list.forEach(c => drawNode(ctx, c, k)); ctx.restore();
    }
  } else if (n.type === 'symbol') drawSymbol(ctx, n, k);
  else if (n.type === 'text') drawText(ctx, n);
  else if (n.type === 'pixel') {
    const c = bitmaps.get(n.bmp)?.canvas;
    if (!c) return;
    ctx.save(); ctx.transform(...n.m); const f = adjCss(n.adj); if (f) ctx.filter = f;
    ctx.imageSmoothingEnabled = k * Math.hypot(n.m[0], n.m[1]) < 4; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c, 0, 0, n.w, n.h); ctx.restore();
  } else drawGeom(ctx, n, geom(n));
}
function drawOutline(ctx, list, k) {
  ctx.lineWidth = 1 / k; ctx.strokeStyle = cssVar('--encre');
  for (const n of list) {
    if (n.hidden || n.type === 'adjust') continue;
    if (n.children) for (const M of repMats(n)) { ctx.save(); ctx.transform(...M); drawOutline(ctx, n.children, k); ctx.restore(); }
    else if (n.type === 'symbol') { const s = Math.sqrt(Math.abs(n.m[0] * n.m[3] - n.m[1] * n.m[2])); ctx.save(); ctx.transform(...n.m); inside(() => drawOutline(ctx, expand(n), k * s)); ctx.restore(); ctx.lineWidth = 1 / k; }
    else if (n.type === 'text') drawText(ctx, { ...n, fills: [], strokes: [{ type: 'solid', color: rgbHex(cssRgb('--encre')), width: 1 / k }] });
    else ctx.stroke(toPath2D(geom(n)));
  }
}
const cssRgb = v => { const c = cssVar(v); return hexRgb(c.length === 4 ? '#' + [...c.slice(1)].map(x => x + x).join('') : c); };

// Dessine le document avec la transformation M (document vers pixels)
function drawDoc(ctx, M, { boards = doc.boards, bg = true, outline = false, nodes = doc.nodes, raw = false } = {}) {
  const k = Math.hypot(M[0], M[1]);
  ctx.setTransform(...M);
  if (bg) for (const b of boards) if (b.bg) { ctx.fillStyle = outline ? cssVar('--panneau') : col(b.bg); ctx.fillRect(b.x, b.y, b.w, b.h); }
  const tiled = !raw && bg && !outline && doc.edit?.kind === 'pattern' && nodes === doc.nodes; if (tiled) drawTiling(ctx, k);
  if (outline) drawOutline(ctx, nodes, k); else nodes.forEach(n => drawNode(ctx, n, k));
  if (tiled) veilTiling(ctx);
}
// Rendu d'un plan de travail à une échelle donnée
function renderBoard(b, scale, bg = true) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(b.w * scale)); c.height = Math.max(1, Math.round(b.h * scale));
  drawDoc(c.getContext('2d'), [scale, 0, 0, scale, -b.x * scale, -b.y * scale], { boards: [b], bg });
  return c;
}
