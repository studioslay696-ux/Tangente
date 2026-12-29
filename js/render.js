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
const edgeOn = n => n.aspEdge > 0 && !n.aspKeep && (n.opacity < 1 || (n.blend || 'normal') !== 'normal');
function drawEdgeAspect(ctx, n, k, ready) { // ready : l'objet déjà dessiné dans un calque (sable, etc.)
  const body = ready || tempLayer(ctx); if (!ready) { drawBody(body, n, k); if (n.mask && n.mask.on !== false) maskOut(body, n.mask, k); }
  const W = body.canvas.width, H = body.canvas.height, sc = Math.hypot(...ctx.getTransform().toFloat64Array().slice(0, 2)) || k;
  const out = tempLayer(ctx); out.setTransform(1, 0, 0, 1, 0, 0); out.fillStyle = '#000'; out.fillRect(0, 0, W, H); out.globalCompositeOperation = 'destination-out'; out.drawImage(body.canvas, 0, 0);
  const sg = Math.max(.5, n.aspEdge * sc / 1.5), edge = tempLayer(ctx); edge.setTransform(1, 0, 0, 1, 0, 0); edge.filter = `blur(${sg}px)`;
  edge.drawImage(out.canvas, 0, 0); edge.filter = 'none';
  // seuil : le vide flouté vaut ~0,07 à la largeur choisie et ~0,15 aux 7 dixièmes ; on en fait un bord net, plein jusque-là puis fondu court
  const T = ctx.getTransform(), q = bounds(n), pad = Math.ceil(sg * 3) + 2;
  let x0 = 0, y0 = 0, x1 = W, y1 = H;
  if (q) { const cs = [[q.x, q.y], [q.x + q.w, q.y], [q.x, q.y + q.h], [q.x + q.w, q.y + q.h]].map(([x, y]) => [T.a * x + T.c * y + T.e, T.b * x + T.d * y + T.f]);
    x0 = clamp(Math.floor(Math.min(...cs.map(p => p[0]))) - pad, 0, W); x1 = clamp(Math.ceil(Math.max(...cs.map(p => p[0]))) + pad, 0, W);
    y0 = clamp(Math.floor(Math.min(...cs.map(p => p[1]))) - pad, 0, H); y1 = clamp(Math.ceil(Math.max(...cs.map(p => p[1]))) + pad, 0, H); }
  if (x1 > x0 && y1 > y0) { const im = edge.getImageData(x0, y0, x1 - x0, y1 - y0), D = im.data, lo = .068 * 255, hi = .147 * 255;
    for (let i = 3; i < D.length; i += 4) { const v = (D[i] - lo) / (hi - lo); D[i] = v <= 0 ? 0 : v >= 1 ? 255 : v * v * (3 - 2 * v) * 255; D[i - 3] = D[i - 2] = D[i - 1] = 0; }
    edge.putImageData(im, x0, y0); }
  out.globalCompositeOperation = 'copy'; out.drawImage(body.canvas, 0, 0); out.globalCompositeOperation = 'destination-out'; out.drawImage(edge.canvas, 0, 0); // le cœur
  edge.globalCompositeOperation = 'source-in'; edge.drawImage(body.canvas, 0, 0); // la part du bord, aux couleurs de l'objet
  // le cœur tel quel, puis le bord avec l'opacité, la fusion et les effets
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(out.canvas, 0, 0); ctx.restore(); pool.push(out.canvas, body.canvas);
  dropLayer(ctx, edge, n.opacity, n.blend, fxCss(n.fx, k));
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
