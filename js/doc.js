// Document, arbre d'objets, historique ramifié, enregistrement automatique.
'use strict';

const uid = () => Math.random().toString(36).slice(2, 9);
const clone = o => structuredClone(o);

// État de l'application (hors document)
const S = {
  tool: 'select', sel: new Set(), pts: new Set(), scope: null,
  view: { z: 1, x: 0, y: 0 }, outline: false, snap: true, rulers: true,
  fill: { type: 'solid', color: '#2B5FB3', opacity: 1, on: true },
  stroke: { type: 'solid', color: '#17242E', opacity: 1, on: true, width: 2, align: 'center', cap: 'round', join: 'round', dash: [] },
  brush: { size: 32, hard: 0.8, opacity: 1, flow: 1, smooth: 0.4, color: '#D23B2A', mode: 'paint', force: .5 },
  shape: { sides: 6, points: 5, inner: 0.45, radius: 0 },
};
let doc = null;
let hist = null;
const bitmaps = new Map(); // id -> { canvas, blob, used }

const newDoc = (w = 1200, h = 800, name = 'Sans titre') => ({
  name, boards: [{ id: uid(), name: 'Plan 1', x: 0, y: 0, w, h, bg: '#FFFFFF' }],
  nodes: [], swatches: [], guides: [],
});

// ---------- Objets ----------
const base = (type, name) => ({ id: uid(), type, name, opacity: 1, blend: 'normal', fx: [] });
const mkPath = (subs, fills = [], strokes = [], name = 'Tracé') => ({ ...base('path', name), subs, rule: 'nonzero', fills, strokes });
const SHAPE_NAMES = { rect: 'Rectangle', ellipse: 'Ellipse', polygon: 'Polygone', star: 'Étoile' };
const mkShape = (kind, x, y, w, h, extra = {}) => ({
  ...base('shape', SHAPE_NAMES[kind]),
  kind, w, h, r: 0, sides: 6, inner: 0.45, m: mTrans(x, y), fills: [], strokes: [], ...extra,
});
const mkText = (x, y, text, extra = {}) => ({
  ...base('text', 'Texte'), text, m: mTrans(x, y), font: 'Bricolage Grotesque', size: 48, weight: 400, italic: false,
  lh: 1.2, track: 0, align: 'left', bw: null, fills: [{ type: 'solid', color: '#17242E', opacity: 1, on: true }], strokes: [], ...extra,
});
const mkGroup = (children, name = 'Groupe') => ({ ...base('group', name), children });
const mkPixel = (bmp, w, h, m, name = 'Calque pixel') => ({ ...base('pixel', name), bmp, w, h, m, adj: {} });
const ADJ0 = { brightness: 100, contrast: 100, saturate: 100, hue: 0, sepia: 0, grayscale: 0, invert: 0 };

const kids = n => n.children || [];
function locate(id, list = doc.nodes, parent = null) {
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) return { node: list[i], list, i, parent };
    if (list[i].children) { const r = locate(id, list[i].children, list[i]); if (r) return r; }
  }
  return null;
}
const nodeOf = id => locate(id)?.node || null;
const eachNode = (fn, list = doc.nodes, depth = 0) => list.forEach(n => { fn(n, depth); if (n.children) eachNode(fn, n.children, depth + 1); });
const scopeList = () => (S.scope && nodeOf(S.scope)?.children) || doc.nodes;
// Sélection dans l'ordre d'empilement (bas vers haut)
const selected = () => { const o = []; if (S.sel.size) eachNode(n => { if (S.sel.has(n.id)) o.push(n); }); return o; };
const leaves = (ns, o = []) => { ns.forEach(n => n.children ? leaves(n.children, o) : o.push(n)); return o; };
// Nouveaux identifiants pour une copie. Les jonctions de lignes : sans jm, la copie n'est reliée à rien ;
// avec jm (partagé par toutes les copies d'une même opération), les copies restent reliées entre elles seulement.
const freshJ = (p, jm) => { if (!p.j) return; if (!jm) { delete p.j; return; } if (!jm.has(p.j)) jm.set(p.j, uid()); p.j = jm.get(p.j); doc.joints ||= {}; };
const freshIds = (n, jm = null) => { n.id = uid(); n.subs?.forEach(s => s.pts.forEach(p => freshJ(p, jm))); kids(n).forEach(k => freshIds(k, jm)); return n; };
const isGrad = p => p.type === 'linear' || p.type === 'radial' || p.type === 'conic';
const paintHex = p => !p ? '#17242E' : isGrad(p) ? col(p.stops[0].c) : p.color ? col(p.color) : '#17242E'; // une couleur unie représentative
const isPixel = n => n.type === 'pixel' || n.type === 'adjust';

// ---------- Géométrie d'un objet, en coordonnées du document ----------
const boolCache = new Map();
function geom(n) { const g = baseGeom(n); return n.lpe?.length && VEC(n) ? lpeApply(n, g) : g; }
function baseGeom(n) {
  switch (n.type) {
    case 'path': return n.subs.map(roundCorners);
    case 'shape': return mapSubs(shapeSubs(n).map(roundCorners), n.m);
    case 'pixel': return mapSubs(shapeSubs({ kind: 'rect', w: n.w, h: n.h }), n.m);
    case 'bool': {
      const parts = n.children.filter(c => !c.hidden).map(c => ({ subs: geom(c), rule: c.rule || 'nonzero' }));
      const key = n.op + JSON.stringify(parts), hit = boolCache.get(n.id);
      if (hit?.key === key) return hit.subs;
      const subs = boolSubs(parts, n.op);
      boolCache.set(n.id, { key, subs });
      return subs;
    }
    case 'group': return n.children.flatMap(geom);
    case 'symbol': return symGeom(n);
    default: return [];
  }
}
// Transformations des copies d'une répétition vivante
function repMats(n) {
  const r = n.rep;
  if (!r) return [ID];
  const c = { x: r.cx, y: r.cy };
  if (r.mode === 'radial') return Array.from({ length: r.n }, (_, i) => mRot(360 / r.n * i, c));
  if (r.mode === 'mirror') return [ID, mMirror(r.angle, c)];
  const o = [];
  for (let j = 0; j < r.rows; j++) for (let i = 0; i < r.n; i++) o.push(mTrans(i * r.dx + (r.stagger && j % 2 ? r.dx / 2 : 0), j * r.dy));
  return o;
}
function bounds(n) {
  if (n.type === 'group') {
    const b = unionBox((n.clip ? n.children.slice(-1) : n.children).filter(c => !c.hidden).map(bounds));
    return n.rep && b ? unionBox(repMats(n).map(M => mapBox(b, M))) : b;
  }
  if (n.type === 'text') return textBounds(n);
  if (n.type === 'symbol') return mapBox(symBox(n), n.m);
  if (n.type === 'adjust') return null;
  return subsBounds(geom(n));
}

// Applique une transformation à un objet. L'épaisseur des contours ne change pas.
function transform(n, T) {
  const after = keepPattern(n, T); moveNode(n, T); after?.(); if (T[0] * T[3] - T[1] * T[2] < 0) swapSides(n); // un miroir échange les deux côtés du contour
  if (n.code?.type === 'ean13' && n.children) eanKeepDigits(n);
}
// Les chiffres d'un code-barres ne se déforment pas : ils suivent la largeur des barres (pas leur hauteur)
// et restent collés sous les barres, au même endroit.
function eanKeepDigits(g) {
  g.children.forEach(t => {
    if (t.type !== 'text' || t.name !== 'Chiffres') return;
    const m = t.m, sx = Math.hypot(m[0], m[1]); if (!sx) return;
    const c = m[0] / sx, s = m[1] / sx, f = m[0] * m[3] - m[1] * m[2] < 0 ? -1 : 1, L = [sx * c, sx * s, -sx * s * f, sx * c * f];
    const off = -t.size * .95, Q = app(m, { x: 0, y: off }); // le haut des chiffres, au ras du bas des barres
    t.m = [L[0], L[1], L[2], L[3], Q.x - L[2] * off, Q.y - L[3] * off];
  });
  const bg = g.children.find(q => q.name === 'Marge blanche' && q.type === 'shape'); if (!bg) return; // la marge blanche descend jusque sous les chiffres
  const Mi = inv(bg.m), lo = Math.max(...g.children.filter(q => q.type === 'text' && q.name === 'Chiffres').map(t => app(Mi, app(t.m, { x: 0, y: t.size * .35 })).y));
  if (lo > bg.h) bg.h = lo;
}
function moveNode(n, T) {
  if (n.mask && !n.onPath) n.mask.m = mul(T, n.mask.m); // le masque suit son objet
  (n.fx || []).forEach(f => { if (f.map) f.map.m = mul(T, f.map.m); }); // la peinture d'un effet aussi
  if (n.children) {
    n.children.forEach(c => transform(c, T));
    if (n.rep) {
      const c = app(T, { x: n.rep.cx, y: n.rep.cy }); n.rep.cx = c.x; n.rep.cy = c.y;
      if (n.rep.mode === 'grid') { n.rep.dx *= Math.hypot(T[0], T[1]); n.rep.dy *= Math.hypot(T[2], T[3]); }
      if (n.rep.mode === 'mirror') n.rep.angle += Math.atan2(T[1], T[0]) * 180 / Math.PI;
    }
    return;
  }
  if (n.type === 'path') { n.subs = mapSubs(n.subs, T); return; }
  if (!n.m || (n.type === 'text' && n.onPath)) return;
  n.m = mul(T, n.m);
  const [a, b, c, d, e, f] = n.m, sx = Math.hypot(a, b), sy = Math.hypot(c, d);
  if (sx < 1e-6 || sy < 1e-6 || Math.abs(a * c + b * d) > 1e-6 * sx * sy) return; // biais : on garde la matrice
  if (n.type === 'shape') { n.w *= sx; n.h *= sy; n.m = [a / sx, b / sx, c / sy, d / sy, e, f]; }
  if (n.type === 'text' && Math.abs(sx - sy) < 1e-6 * sx) {
    n.size *= sx; if (n.bw) n.bw *= sx;
    n.m = [a / sx, b / sx, c / sx, d / sx, e, f];
  }
}
const angleOf = n => n.m ? Math.atan2(n.m[1], n.m[0]) * 180 / Math.PI : 0;

// ---------- Texte ----------
const mctx = document.createElement('canvas').getContext('2d');
const fontOf = n => `${n.italic ? 'italic ' : ''}${n.weight} ${n.size}px "${n.font}", sans-serif`;
function setFont(ctx, n) {
  ctx.font = fontOf(n); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  if ('letterSpacing' in ctx) ctx.letterSpacing = (n.track / 1000 * n.size) + 'px';
  if ('wordSpacing' in ctx) ctx.wordSpacing = ((n.ws || 0) / 1000 * n.size) + 'px'; // espace entre les mots en plus (texte en bloc)
}
// Texte riche : n.spans = [{ a, b, font?, size?, weight?, italic?, color? }], des plages de lettres (a inclus, b exclu)
// qui changent le style de base du texte. Le dernier réglage posé sur une lettre l'emporte.
const LX_KEYS = ['wave', 'waveLen', 'rpos', 'rrot', 'rsize', 'seed', 'growA', 'growB', 'turnA', 'turnB'];
const SPAN_KEYS = ['font', 'size', 'weight', 'italic', 'color', 'track', 'caps', 'rise', 'rot', 'sx', ...LX_KEYS];
// Texte affiché (Majuscules) : même longueur que le texte écrit, sinon on garde le texte tel quel
const dispText = n => {
  if (!n.caps && !n.spans?.some(q => q.caps !== undefined)) return n.text;
  return textRuns(n).map(r => { const s = n.text.slice(r.a, r.b); if (!(r.st?.caps ?? n.caps)) return s; const u = s.toLocaleUpperCase('fr'); return u.length === s.length ? u : s; }).join('');
};
const styleOf = (n, st) => st ? { ...n, ...st } : n;
function textRuns(n) {
  const L = n.text.length; if (!n.spans?.length) return [{ a: 0, b: L, st: null }];
  const cuts = [...new Set([0, L, ...n.spans.flatMap(q => [clamp(q.a, 0, L), clamp(q.b, 0, L)])])].sort((x, y) => x - y), out = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], b = cuts[i + 1]; let st = null;
    for (const q of n.spans) if (q.a <= a && q.b >= b) for (const k of SPAN_KEYS) if (q[k] !== undefined) (st ||= {})[k] = q[k];
    const prev = out.at(-1); if (prev && JSON.stringify(prev.st) === JSON.stringify(st)) prev.b = b; else out.push({ a, b, st });
  }
  return out;
}
// Ramène les plages à des morceaux sans chevauchement, collés quand ils se ressemblent
function cleanSpans(n) { const r = n.text.length ? textRuns(n).filter(q => q.st && q.b > q.a).map(q => ({ a: q.a, b: q.b, ...q.st })) : []; if (r.length) n.spans = r; else delete n.spans; }
// Texte en bloc : toutes les lignes à la même largeur (le cadre du texte, sinon la ligne la plus longue).
// n.block = 'track' : chaque ligne garde son corps, l'espacement de ses lettres s'ouvre ou se resserre pour remplir la largeur.
// n.block = 'size' (ou true, anciens documents) : chaque ligne prend le corps qui l'amène à la largeur, comme sur les affiches.
// Les réglages calculés passent par les morceaux de style de chaque ligne (corps, approche).
// Justifier : les lignes viennent du découpage glouton habituel (largeurs réelles des lettres et des espaces dans la police).
// Une ligne qui n'est ni la dernière du texte ni finie par un retour à la ligne (sauf « justification forcée ») s'étire :
// sans ses espaces de fin, l'écart delta = largeur du cadre - largeur naturelle va aux N espaces sécables (pas aux insécables),
// delta / N chacun, au centième près, le reste sur les premiers espaces : pas de décalage cumulé, la dernière lettre tombe pile au bord.
// Si delta / N dépasse 0,5 corps, une part contrôlée de l'écart (moitié au plus, 0,06 corps par lettre au plus) passe en approche ;
// si ça ne suffit toujours pas, ou s'il n'y a qu'un mot, la ligne reste à gauche avec ses espacements naturels.
const JUST_SP = .5, JUST_TR = .06;
function justifyLines(n, L) {
  const W = n.bw, gr = new Intl.Segmenter('fr', { granularity: 'grapheme' });
  return L.map((l, li) => {
    if (li === L.length - 1 || (l.end && !n.jforce)) return l;
    const tl = l.t.replace(/[ \t]+$/, ''), lead = tl.length - tl.trimStart().length, br = [];
    for (let k = lead; k < tl.length; k++) if (tl[k] === ' ') br.push(k);
    const N = br.length; if (!N) return l;
    const layout = d => { const out = []; let x = 0, off = 0;
      for (const sg of l.segs) { const st = styleOf(n, sg.st), s2 = d ? { ...(sg.st || {}), track: (st.track || 0) + d / st.size * 1000 } : sg.st, st2 = styleOf(n, s2); setFont(mctx, st2);
        const cuts = [0, ...br.map(p => p + 1 - off).filter(c => c > 0 && c < sg.t.length), sg.t.length];
        for (let c = 0; c < cuts.length - 1; c++) { const a = cuts[c], b = cuts[c + 1]; out.push({ t: sg.t.slice(a, b), x: x + mctx.measureText(sg.t.slice(0, a)).width, st: s2, k: br.filter(p => p < off + a).length, tr: st2.track / 1000 * st2.size || 0 }); }
        setFont(mctx, st2); x += mctx.measureText(sg.t).width; off += sg.t.length; }
      return out; };
    const vis = ps => { let w = 0; for (const p of ps) { const t = p.t.replace(/[ \t]+$/, ''); if (!t) continue; setFont(mctx, styleOf(n, p.st)); w = p.x + mctx.measureText(t).width - p.tr; } return w; };
    let d = 0, ps = layout(0), delta = W - vis(ps);
    if (delta <= 0) return l;
    if (delta / N > JUST_SP * n.size) { const nl = [...gr.segment(tl)].length - 1; if (nl > 0) { d = Math.min(delta * .5, nl * JUST_TR * n.size) / nl; ps = layout(d); delta = W - vis(ps); }
      if (delta / N > JUST_SP * n.size) return l; }
    const u = .01, units = Math.round(delta / u), q = Math.floor(units / N), rem = units - q * N, fix = delta - units * u;
    const cum = k => (q * k + Math.min(k, rem)) * u + (k >= N ? fix : 0);
    return { ...l, segs: ps.map(p => ({ t: p.t, x: p.x + cum(p.k), st: p.st })), w: W, just: true };
  });
}
const BLOCKW = new Map();
function textLines(n) {
  if (n.align === 'justify' && !n.onPath && n.bw) return justifyLines(n, textLines0(n));
  if (!n.block || n.onPath) return textLines0(n);
  const mode = n.block === 'track' ? 'track' : 'size', g = new Intl.Segmenter('fr', { granularity: 'grapheme' });
  // écarter les lettres : on va à la ligne (lignes équilibrées dans chaque paragraphe) pour que les lettres s'écartent le moins possible
  const B = mode === 'track' ? blockLayout(n) : null, L = B ? textLines0({ ...n, text: B.text, bw: 0 }) : textLines0(n); if (!L.length) return L;
  const vis = segs => { // largeur visible : sans les espaces de fin ni l'approche après la dernière lettre
    let w = 0, last = null; for (const sg of segs) { const st = styleOf(n, sg.st); setFont(mctx, st); w = sg.x + mctx.measureText(sg.t).width; last = { sg, st }; }
    if (last) { setFont(mctx, last.st); const sp = last.sg.t.match(/ +$/)?.[0]; if (sp) w -= mctx.measureText(sp).width; w -= (last.st.track || 0) / 1000 * last.st.size; } return w; };
  const lay = (l, f) => { let x = 0; return l.segs.map(sg => { const s2 = f(sg, styleOf(n, sg.st)); setFont(mctx, styleOf(n, s2)); const o = { t: sg.t, x, st: s2 }; x += mctx.measureText(sg.t).width; return o; }); };
  const W = B ? B.W : n.bw || Math.max(1, ...L.map(l => vis(l.segs)));
  const out = L.map(l => {
    const w0 = l.t.trim() ? vis(l.segs) : 0; if (w0 <= .01) return l;
    if (mode === 'size') { let k = W / w0, segs;
      for (let pass = 0; pass < 2; pass++) { segs = lay(l, (sg, st) => ({ ...(sg.st || {}), size: st.size * k })); const w1 = vis(segs); if (w1 > .01) k *= W / w1; }
      return { ...l, segs, top: Math.max(...segs.map(sg => sg.st.size)), w: W }; }
    // l'écart va surtout aux espaces entre les mots (jusqu'à 0,4 corps chacune), le reste aux lettres, un peu
    const tl = l.t.replace(/ +$/, ''), n1 = [...g.segment(tl)].length - 1, G = (tl.trim().match(/ +/g) || []).reduce((a, q) => a + q.length, 0); if (n1 < 1) return l;
    const E = W - w0, wsT = G ? Math.min(E * .85, G * .4 * n.size) : 0, al = E ? wsT / E : 0;
    let ws = G ? wsT / G : 0, d = (E - wsT) / n1, segs;
    for (let pass = 0; pass < 3; pass++) { segs = lay(l, (sg, st) => ({ ...(sg.st || {}), track: (st.track || 0) + d / st.size * 1000, ws: (st.ws || 0) + ws / st.size * 1000 }));
      const err = W - vis(segs); if (G) ws += err * al / G; d += err * (G ? 1 - al : 1) / n1; }
    return { ...l, segs, w: W };
  });
  if (mode === 'track') return out; // même corps partout : l'interligne habituel
  // lignes de corps différents : écart régulier, mesuré sur les vraies lettres de chaque ligne (accents, ascendantes, jambages)
  const ink = l => { let a = 0, dd = 0; for (const sg of l.segs) { setFont(mctx, styleOf(n, sg.st)); const m = mctx.measureText(sg.t || ' '); a = Math.max(a, m.actualBoundingBoxAscent || 0); dd = Math.max(dd, m.actualBoundingBoxDescent || 0); } return [a || l.top * .7, dd]; };
  const gap = Math.max(0, n.size * (n.lh - .82)); let y = 0, prev = null;
  return out.map(l => { const [asc, desc] = ink(l); if (prev) y += prev + gap + asc; prev = desc; return { ...l, y }; });
}
// Coupures du texte en bloc : dans chaque paragraphe, des lignes de longueur proche (pas de petite dernière ligne).
// Sans cadre, on essaie plusieurs largeurs et on garde celle où la ligne la plus écartée l'est le moins.
// Une coupure remplace une espace par un retour à la ligne : le texte garde sa longueur, les styles par lettres restent en place.
function blockLayout(n) {
  const key = JSON.stringify([n.text, n.spans, n.font, n.size, n.weight, n.italic, n.track, n.caps, n.bw]); if (BLOCKW.has(key)) return BLOCKW.get(key);
  setFont(mctx, n); const T = n.text, sp = mctx.measureText(' ').width, paras = []; let p = 0;
  for (const raw of T.split('\n')) { const words = []; const re = /[^ ]+/g; let m; while ((m = re.exec(raw))) { const q = { a: p + m.index, w: mctx.measureText(m[0]).width, n: [...m[0]].length }, prev = words.at(-1);
    if (prev && (/^[%:;!?»)\]]/.test(m[0]) || /^[«(\[]$/.test(raw.slice(prev.a - p, prev.a - p + 1)) && prev.n === 1)) { prev.w += sp + q.w; prev.n += 1 + q.n; } else words.push(q); } // pas de coupure avant « % », « : », « ) »… ni après « ( » seul
    paras.push(words); p += raw.length + 1; }
  const greedy = (ws, W) => { const lines = []; let cur = [], w = 0; for (const x of ws) { const add = cur.length ? w + sp + x.w : x.w; if (cur.length && add > W) { lines.push(cur); cur = [x]; w = x.w; } else { cur.push(x); w = add; } } if (cur.length) lines.push(cur); return lines; };
  const lw = l => l.reduce((s2, x) => s2 + x.w, 0) + sp * (l.length - 1), lc = l => l.reduce((s2, x) => s2 + x.n, 0) + l.length - 1;
  const balanced = (ws, W) => { const k = greedy(ws, W).length; if (k < 2) return greedy(ws, W); let lo = Math.max(...ws.map(x => x.w)), hi = W; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (greedy(ws, m).length <= k) hi = m; else lo = m; } return greedy(ws, hi); };
  const layout = W => { const all = paras.map(ws => ws.length ? balanced(ws, W) : [[]]), ls = all.flat().filter(l => l.length), Wb = n.bw || Math.max(1, ...ls.map(lw));
    return { all, W: Wb, cost: Math.max(0, ...ls.map(l => lc(l) > 1 ? (Wb - lw(l)) / (lc(l) - 1) / n.size : 0)) + .02 * ls.length }; }; // peu d'écart, et pas trop de lignes
  let best;
  if (n.bw) best = layout(n.bw);
  else { const full = paras.filter(ws => ws.length), maxW = Math.max(1, ...full.map(lw)), lo = Math.max(1, maxW * .2, ...paras.flat().map(x => x.w));
    for (let i = 0; i <= 48; i++) { const r = layout(lo + (maxW - lo) * i / 48); if (!best || r.cost < best.cost - 1e-4) best = r; } }
  const chars = T.split(''); best.all.forEach(ls => ls.slice(1).forEach(l => { if (l.length) chars[l[0].a - 1] = '\n'; })); // l'espace avant chaque ligne devient une coupure
  const out = { text: chars.join(''), W: best.W }; if (BLOCKW.size > 200) BLOCKW.clear(); BLOCKW.set(key, out); return out;
}
function textLines0(n) {
  if (!n.spans?.length) { // texte d'un seul style (le cas courant)
    setFont(mctx, n);
    const out = [], ends = new Set();
    for (const raw of dispText(n).split('\n')) {
      if (!n.bw) { out.push(raw); ends.add(out.length - 1); continue; }
      let line = '';
      for (const word of raw.split(/(?<= )(?![%:;!?»)\]])/)) { // pas de retour à la ligne avant « % », « : », « ) »…
        if (line && mctx.measureText((line + word).trimEnd()).width > n.bw) { out.push(line.trimEnd()); line = word; } else line += word;
      }
      out.push(line); ends.add(out.length - 1);
    }
    return out.map((t, i) => { const w = mctx.measureText(t).width; return { t, w, y: i * n.lh * n.size, top: n.size, segs: [{ t, x: 0, st: null }], end: ends.has(i) }; });
  }
  const runs = textRuns(n), T = dispText(n);
  const width = (a, b) => { let w = 0; for (const r of runs) { const x = Math.max(a, r.a), y = Math.min(b, r.b); if (x < y) { setFont(mctx, styleOf(n, r.st)); w += mctx.measureText(T.slice(x, y)).width; } } return w; };
  const trim = (a, b) => { while (b > a && T[b - 1] === ' ') b--; return b; };
  const L = []; let p = 0;
  for (const raw of T.split('\n')) {
    const a0 = p, b0 = p + raw.length; p = b0 + 1;
    if (!n.bw) { L.push([a0, b0, 1]); continue; }
    const words = []; const re = / *[^ ]+(?: +[%:;!?»)\]][^ ]*)* */g; let m; while ((m = re.exec(raw))) words.push([a0 + m.index, a0 + m.index + m[0].length]);
    if (!words.length) { L.push([a0, b0, 1]); continue; }
    let cur = a0, end = words[0][1];
    for (const [wa, wb] of words.slice(1)) { if (width(cur, trim(cur, wb)) > n.bw) { L.push([cur, trim(cur, end)]); cur = wa; } end = wb; }
    L.push([cur, b0, 1]);
  }
  setFont(mctx, { ...n, size: 100 }); const fm = mctx.measureText('x'), asc = (fm.fontBoundingBoxAscent || 92) / 100, desc = (fm.fontBoundingBoxDescent || 26) / 100;
  let y = 0, prevTop = null;
  return L.map(([a, b, e]) => {
    const segs = []; let x = 0, top = 0;
    for (const r of runs) { const u = Math.max(a, r.a), v = Math.min(b, r.b); if (u < v) { const st = styleOf(n, r.st); setFont(mctx, st); const t = T.slice(u, v), w = mctx.measureText(t).width; segs.push({ t, x, st: r.st }); x += w; top = Math.max(top, st.size); } }
    if (!top) top = styleOf(n, runs.find(r => a >= r.a && a <= r.b)?.st).size; // ligne vide : la taille de la lettre où elle se trouve
    if (prevTop !== null) y += n.lh * (prevTop + top) / 2 + (desc - asc) * (prevTop - top) / 2; prevTop = top; // comme l'interligne du navigateur (même rendu qu'en écriture)
    return { t: T.slice(a, b), w: x, y, top, segs, end: !!e };
  });
}
// ---------- Lettre par lettre ----------
// n.lx : vague, désordre (position, rotation, taille), progression de taille et de rotation du début à la fin ;
// rise (décalage vertical), rot (rotation) et sx (largeur %) se règlent aussi sur des lettres choisies (n.spans).
const LX0 = { wave: 0, waveLen: 8, rpos: 0, rrot: 0, rsize: 0, seed: 1, growA: 100, growB: 100, turnA: 0, turnB: 0 };
const lxOf = n => ({ ...LX0, ...n.lx });
const lxHash = (i, k, s) => { let h = Math.imul(i + 1, 2654435761) ^ Math.imul(k + 7, 40503) ^ Math.imul(s | 0, 2246822519); h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
function letterFx(n) {
  if (n.noFx || n.onPath) return false;
  const on = l => l.wave || l.rpos || l.rrot || l.rsize || (l.growA ?? 100) !== 100 || (l.growB ?? 100) !== 100 || l.turnA || l.turnB || l.rise || l.rot || (l.sx ?? 100) !== 100;
  return !!(on({ ...n.lx, rise: n.rise, rot: n.rot, sx: n.sx }) || n.spans?.some(on));
}
// Chaque lettre avec sa matrice (coordonnées du texte) : { c, adv, st, M }
function letterGlyphs(n, lines = textLines(n)) {
  const L = lxOf(n), seg = new Intl.Segmenter('fr', { granularity: 'grapheme' }), all = [];
  lines.forEach(l => l.segs.forEach(sg => { const st = styleOf(n, sg.st); setFont(mctx, st); let s = ''; for (const { segment: c } of seg.segment(sg.t)) { const a0 = mctx.measureText(s).width; s += c; all.push({ c, l, st, sg: sg.st, adv: mctx.measureText(s).width - a0 }); } }));
  // les lettres choisies ont leurs propres réglages : la vague et la progression se comptent dans chaque groupe
  const W = new Map(), cnt = new Map();
  all.forEach(g => { g.L = { ...L }; if (g.sg) for (const k of LX_KEYS) if (g.sg[k] !== undefined) g.L[k] = g.sg[k]; g.key = JSON.stringify(g.L); g.j = cnt.get(g.key) || 0; cnt.set(g.key, g.j + 1); });
  all.forEach((g, i) => {
    const L = g.L, N = cnt.get(g.key), t = N > 1 ? g.j / (N - 1) : 0, h = k => lxHash(i, k, L.seed);
    g.s = Math.max(.01, (L.growA + (L.growB - L.growA) * t) / 100 * (1 + L.rsize / 100 * (h(4) - .5) * 2)); g.sx = (g.st.sx ?? 100) / 100;
    g.rot = (g.st.rot || 0) + L.turnA + (L.turnB - L.turnA) * t + L.rrot * (h(3) - .5) * 2;
    g.dy = -(g.st.rise || 0) - L.wave * Math.sin(2 * Math.PI * g.j / Math.max(1, L.waveLen)) + L.rpos * (h(1) - .5) * 2; g.dx = L.rpos * (h(2) - .5) * 2;
    g.w = g.adv * g.s * g.sx; W.set(g.l, (W.get(g.l) || 0) + g.w);
  });
  const X = new Map();
  for (const g of all) {
    if (!X.has(g.l)) X.set(g.l, lineX(n, { w: W.get(g.l) }));
    const x = X.get(g.l); X.set(g.l, x + g.w);
    g.M = mul(mTrans(x + g.w / 2 + g.dx, g.l.y + g.dy), mul(mRot(-g.rot), mScale(g.s * g.sx, g.s)));
  }
  return all;
}
function textBox(n, lines = textLines(n)) {
  if (letterFx(n)) { const g = letterGlyphs(n, lines); if (g.length) return unionBox(g.map(q => mapBox({ x: -q.adv / 2, y: -q.st.size * .92, w: q.adv, h: q.st.size * 1.18 }, q.M))); }
  const w = n.bw || Math.max(1, ...lines.map(l => l.w)), t0 = lines[0]?.top ?? n.size, last = lines.at(-1);
  const x = n.bw ? 0 : n.align === 'center' ? -w / 2 : n.align === 'right' ? -w : 0;
  return { x, y: -t0 * 0.92, w, h: (last?.y || 0) + (last?.top ?? n.size) * 0.26 + t0 * 0.92 };
}
const lineX = (n, l) => { const W = n.bw || 0; return n.align === 'center' ? (W - l.w) / 2 : n.align === 'right' ? W - l.w : 0; };
function textBounds(n) {
  if (n.onPath) {
    const g = glyphsOnPath(n);
    if (g) return g.length ? unionBox(g.map(q => mapBox({ x: -q.w / 2, y: -n.size * 0.8, w: q.w, h: n.size }, q.m))) : null;
  }
  return mapBox(textBox(n), n.m);
}
// Position de chaque lettre le long du tracé porteur
function glyphsOnPath(n) {
  const host = anyNode(n.onPath), subs = host && geom(host);
  if (!subs?.length) return null;
  const p = toPaperSub(subs[0]), L = p.length, out = [];
  setFont(mctx, n);
  const t = dispText(n).replace(/\n/g, ' '), total = mctx.measureText(t).width;
  let start = (n.po || 0) / 100 * L;
  if (n.align === 'center') start -= total / 2; else if (n.align === 'right') start -= total;
  for (let i = 0; i < t.length; i++) {
    const a = mctx.measureText(t.slice(0, i)).width, w = mctx.measureText(t.slice(0, i + 1)).width - a;
    let at = start + a + w / 2;
    if (p.closed) at = ((at % L) + L) % L;
    if (at < 0 || at > L) continue;
    if (n.flip) at = L - at;
    const q = p.getPointAt(at), tg = p.getTangentAt(at);
    if (!q || !tg) continue;
    out.push({ c: t[i], w, m: mul(mTrans(q.x, q.y), mRot(tg.angle + (n.flip ? 180 : 0))) });
  }
  return out;
}

// ---------- Couleurs ----------
// '@id' désigne une nuance globale : la modifier met à jour tous les objets qui l'utilisent
const col = c => {
  const h = c?.[0] === '@' ? doc.swatches.find(s => s.id === c.slice(1))?.c : c;
  return /^#[0-9a-f]{6}$/i.test(h) ? h : '#000000';
};
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgbHex = a => '#' + a.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const rgba = (h, o = 1) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${o})`; };
const toLin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const toGam = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055);
function toOk(h) {
  const [r, g, b] = hexRgb(h).map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromOk([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return rgbHex([4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(toGam));
}
// Interpolation OKLab : pas de gris au milieu d'un dégradé
function gradStops(p) {
  const st = [...p.stops].sort((a, b) => a.o - b.o), out = [];
  st.forEach((s, i) => {
    out.push([s.o, col(s.c), s.a ?? 1]);
    const n = st[i + 1];
    if (!n || n.o - s.o < 1e-3) return;
    const A = toOk(col(s.c)), B = toOk(col(n.c));
    for (let k = 1; k < 8; k++) { const t = k / 8; out.push([lerp(s.o, n.o, t), fromOk(A.map((v, j) => lerp(v, B[j], t))), lerp(s.a ?? 1, n.a ?? 1, t)]); }
  });
  return out;
}

// ---------- Historique ramifié ----------
// Revenir en arrière puis modifier ouvre une branche ; aucune suite n'est effacée.
function initHist(label = 'Début') {
  const id = uid();
  hist = { nodes: { [id]: { id, parent: null, kids: [], label, doc: clone(doc), t: Date.now() } }, root: id, cur: id };
}
let lastCommit = { key: null, t: 0 };
const MAX_STATES = 32;
function commit(label, key = null) {
  globalThis.solveJoints?.(); // les lignes reliées suivent avant l'instantané
  globalThis.anchorPatterns?.(); // un motif posé sur un tracé reçoit son ancre
  const now = Date.now(), cur = hist.nodes[hist.cur];
  if (key && lastCommit.key === key && now - lastCommit.t < 900 && !cur.kids.length && cur.parent) {
    cur.doc = clone(doc); cur.t = now; cur.thumb = null;
  } else {
    const id = uid();
    hist.nodes[id] = { id, parent: cur.id, kids: [], label, doc: clone(doc), t: now };
    cur.kids.push(id); cur.next = id; hist.cur = id;
    trimHist();
  }
  lastCommit = { key, t: now };
  saveSoon(); refresh();
}
// Au-delà de 32 états, les plus anciens sont retirés, sur toutes les branches.
// Restent toujours : l'état courant et les états épinglés (ils ne comptent pas dans la limite).
// Chaque état garde un document complet : en retirer un ne change rien aux autres ;
// ses suites sont rattachées à son parent (ou deviennent la nouvelle racine).
function dropState(id) {
  const n = hist.nodes[id], p = n.parent && hist.nodes[n.parent];
  if (p) {
    const at = p.kids.indexOf(id); p.kids.splice(at, 1, ...n.kids); n.kids.forEach(k => { hist.nodes[k].parent = p.id; });
    if (p.next === id) p.next = n.next && n.kids.includes(n.next) ? n.next : n.kids.at(-1);
  } else { // racine : la suite la plus récente la remplace, les autres s'y rattachent
    const [heir, ...rest] = [...n.kids].sort((a, b) => hist.nodes[b].t - hist.nodes[a].t); const h = hist.nodes[heir];
    h.parent = null; rest.forEach(k => { hist.nodes[k].parent = heir; h.kids.unshift(k); }); hist.root = heir;
  }
  delete hist.nodes[id];
}
function trimHist() {
  for (;;) {
    const all = Object.values(hist.nodes), free = all.filter(n => !n.pin && n.id !== hist.cur && !(n.id === hist.root && !n.kids.length));
    if (all.filter(n => !n.pin).length <= MAX_STATES || !free.length) return;
    dropState(free.reduce((a, b) => b.t < a.t ? b : a).id);
  }
}
async function goTo(id) {
  const st = hist.nodes[id];
  if (!st) return;
  hist.cur = id; lastCommit.key = null;
  for (let n = st; n.parent; n = hist.nodes[n.parent]) hist.nodes[n.parent].next = n.id;
  const was = doc.edit?.id; doc = clone(st.doc); if (doc.edit?.id !== was) doc.edit ? fitEdit() : fitAll(); // on entre ou on sort d'un symbole
  S.sel = new Set([...S.sel].filter(nodeOf)); S.pts.clear();
  if (S.scope && !nodeOf(S.scope)) S.scope = null;
  await loadBitmaps(doc);
  saveSoon(); refresh();
}
const undo = () => { const p = hist.nodes[hist.cur].parent; if (p) goTo(p); };
const redo = () => { const c = hist.nodes[hist.cur], n = c.next && hist.nodes[c.next] ? c.next : c.kids.at(-1); if (n) goTo(n); };

// ---------- Images et calques pixel ----------
// Chaque trait crée une nouvelle image : les états d'historique restent intacts.
function addBitmap(canvas) {
  const id = uid();
  bitmaps.set(id, { canvas, blob: null, used: Date.now() });
  return id;
}
const sealBitmap = id => { // copie compressée, qui permet de libérer la mémoire des anciens états
  const b = bitmaps.get(id);
  if (!b || b.blob || !b.canvas) return Promise.resolve();
  return new Promise(r => b.canvas.toBlob(x => { b.blob = x; r(); evict(); }, 'image/png'));
};
function evict() {
  const keep = new Set(bitmapIds(doc));
  [...bitmaps].filter(([id, b]) => b.canvas && b.blob && !keep.has(id)).sort((a, b) => b[1].used - a[1].used).slice(10).forEach(([, b]) => { b.canvas = null; });
}
const bitmapIds = d => { const o = []; eachNode(n => { if (n.bmp) o.push(n.bmp); if (n.mask) o.push(n.mask.bmp); (n.fx || []).forEach(f => f.map?.bmp && o.push(f.map.bmp)); }, allLists(d).flat()); if (d.sel) o.push(d.sel.bmp); return o; };
async function blobCanvas(blob) {
  const im = await createImageBitmap(blob), c = document.createElement('canvas');
  c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); im.close();
  return c;
}
const loadBitmaps = d => Promise.all(bitmapIds(d).map(async id => {
  const b = bitmaps.get(id);
  if (!b) return;
  b.used = Date.now();
  if (!b.canvas && b.blob) b.canvas = await blobCanvas(b.blob);
}));

// ---------- Enregistrement automatique (IndexedDB) ----------
const db = new Promise(r => {
  try {
    const q = indexedDB.open('tangente', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('kv');
    q.onsuccess = () => r(q.result); q.onerror = () => r(null);
  } catch { r(null); }
});
async function kvSet(k, v) {
  const d = await db; if (!d) throw new Error('stockage indisponible');
  return new Promise((ok, ko) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = t.onabort = () => ko(t.error); });
}
async function kvGet(k) {
  const d = await db; if (!d) return null;
  return new Promise(ok => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); });
}
const histData = () => ({ ...hist, nodes: Object.fromEntries(Object.entries(hist.nodes).map(([k, n]) => [k, { ...n, thumb: null }])) });
async function packBitmaps() {
  const ids = [...new Set(Object.values(hist.nodes).flatMap(n => bitmapIds(n.doc)))];
  await Promise.all(ids.map(sealBitmap));
  return ids.filter(id => bitmaps.get(id)?.blob).map(id => [id, bitmaps.get(id).blob]);
}
let saveTimer = 0;
function saveSoon() { clearTimeout(saveTimer); setSaved('Modifié'); saveTimer = setTimeout(saveNow, 350); }
async function saveNow() {
  try { const bm = await packBitmaps(); await kvSet('doc', { v: 1, hist: histData(), bitmaps: bm }); setSaved('Enregistré'); }
  catch { setSaved('Non enregistré'); }
}
// Copie de secours du document qu'on s'apprête à remplacer
async function backup() {
  if (!hist || Object.keys(hist.nodes).length < 2) return;
  const h = histData(); try { await kvSet('prev', { v: 1, hist: h, bitmaps: await packBitmaps() }); } catch { toast('Copie de secours impossible : stockage plein'); }
}
async function reopenPrevious() {
  const d = await kvGet('prev'); if (!d?.hist?.nodes?.[d.hist.cur]) return toast('Aucun document précédent');
  await backup(); await openData(d.hist, d.bitmaps); saveSoon(); fitAll(); toast(`${doc.name} rouvert`);
}
async function restore() {
  const d = await kvGet('doc');
  if (!d?.hist?.nodes?.[d.hist.cur]) return false;
  await openData(d.hist, d.bitmaps);
  return true;
}
async function openData(h, bms) {
  bitmaps.clear();
  bms.forEach(([id, blob]) => bitmaps.set(id, { blob, canvas: null, used: 0 }));
  hist = h; trimHist(); doc = clone(h.nodes[h.cur].doc); globalThis.anchorPatterns?.();
  S.sel.clear(); S.pts.clear(); S.scope = null;
  await loadBitmaps(doc);
}
