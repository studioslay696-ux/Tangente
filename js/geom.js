// Géométrie : matrices, points de Bézier, boîtes, conversions Paper.js.
// Un tracé = { subs: [{ closed, pts: [{x, y, ix, iy, ox, oy, k, r}] }] }
//   ix/iy, ox/oy : poignées entrante et sortante, relatives au point
//   k : 'c' angle, 's' symétrique, 'a' asymétrique, 'u' auto-lissé ; r : arrondi du coin
'use strict';

paper.setup(new paper.Size(10, 10));
paper.settings.insertItems = false;

const ID = [1, 0, 0, 1, 0, 0];
const KAPPA = 0.5522847498;

const mul = (A, B) => [
  A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1],
  A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3],
  A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5],
];
const inv = M => {
  const d = M[0] * M[3] - M[1] * M[2] || 1e-12;
  return [M[3] / d, -M[1] / d, -M[2] / d, M[0] / d,
    (M[2] * M[5] - M[3] * M[4]) / d, (M[1] * M[4] - M[0] * M[5]) / d];
};
const app = (M, p) => ({ x: M[0] * p.x + M[2] * p.y + M[4], y: M[1] * p.x + M[3] * p.y + M[5] });
const mTrans = (x, y) => [1, 0, 0, 1, x, y];
const mScale = (sx, sy, c = { x: 0, y: 0 }) => [sx, 0, 0, sy, c.x - sx * c.x, c.y - sy * c.y];
const mRot = (deg, c = { x: 0, y: 0 }) => {
  const a = deg * Math.PI / 180, s = Math.sin(a), k = Math.cos(a);
  return [k, s, -s, k, c.x - k * c.x + s * c.y, c.y - s * c.x - k * c.y];
};
// Symétrie par rapport à une droite passant par c, d'angle deg
const mMirror = (deg, c) => mul(mRot(deg, c), mul(mScale(1, -1, c), mRot(-deg, c)));

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = (v, n = 2) => { const f = 10 ** n; return Math.round(v * f) / f; };
const P = (x, y, k = 'c', ix = 0, iy = 0, ox = 0, oy = 0) => ({ x, y, ix, iy, ox, oy, k, r: 0 });

const mapSubs = (subs, M) => subs.map(s => ({
  closed: s.closed,
  pts: s.pts.map(p => ({
    ...p, x: M[0] * p.x + M[2] * p.y + M[4], y: M[1] * p.x + M[3] * p.y + M[5],
    ix: M[0] * p.ix + M[2] * p.iy, iy: M[1] * p.ix + M[3] * p.iy,
    ox: M[0] * p.ox + M[2] * p.oy, oy: M[1] * p.ox + M[3] * p.oy,
  })),
}));

const segCount = s => s.closed && s.pts.length > 1 ? s.pts.length : s.pts.length - 1;
// Segment i sous forme de 4 points de contrôle
const seg = (s, i) => {
  const a = s.pts[i], b = s.pts[(i + 1) % s.pts.length];
  return [{ x: a.x, y: a.y }, { x: a.x + a.ox, y: a.y + a.oy }, { x: b.x + b.ix, y: b.y + b.iy }, { x: b.x, y: b.y }];
};
const mid = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
const splitBez = (c, t) => {
  const a = mid(c[0], c[1], t), b = mid(c[1], c[2], t), d = mid(c[2], c[3], t);
  const e = mid(a, b, t), f = mid(b, d, t), g = mid(e, f, t);
  return [[c[0], a, e, g], [g, f, d, c[3]]];
};
const bezAt = (c, t) => {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
  return { x: a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x, y: a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y };
};
const isLine = c => dist(c[0], c[1]) < 1e-6 && dist(c[2], c[3]) < 1e-6;
const bezLen = c => {
  if (isLine(c)) return dist(c[0], c[3]);
  let L = 0, q = c[0];
  for (let i = 1; i <= 24; i++) { const p = bezAt(c, i / 24); L += dist(p, q); q = p; }
  return L;
};
const bezTimeAt = (c, len) => {
  const total = bezLen(c);
  if (isLine(c)) return total ? len / total : 0;
  let L = 0, q = c[0];
  for (let i = 1; i <= 24; i++) {
    const p = bezAt(c, i / 24), d = dist(p, q);
    if (L + d >= len) return (i - 1 + (d ? (len - L) / d : 0)) / 24;
    L += d; q = p;
  }
  return 1;
};

// Point le plus proche sur un ensemble de sous-tracés
function nearestOn(subs, p) {
  let best = null;
  subs.forEach((s, si) => {
    for (let i = 0; i < segCount(s); i++) {
      const c = seg(s, i), line = isLine(c);
      let bt = 0, bd = Infinity;
      if (line) { // paramètre linéaire sur un segment droit
        const l2 = dist(c[0], c[3]) ** 2 || 1;
        bt = clamp(((p.x - c[0].x) * (c[3].x - c[0].x) + (p.y - c[0].y) * (c[3].y - c[0].y)) / l2, 0, 1);
        bd = dist(mid(c[0], c[3], bt), p);
      } else {
        for (let k = 0; k <= 20; k++) { const d = dist(bezAt(c, k / 20), p); if (d < bd) { bd = d; bt = k / 20; } }
        for (let step = 0.025; step > 1e-4; step /= 2) for (const t of [bt - step, bt + step]) {
          if (t < 0 || t > 1) continue;
          const d = dist(bezAt(c, t), p);
          if (d < bd) { bd = d; bt = t; }
        }
      }
      if (!best || bd < best.d) best = { d: bd, sub: si, seg: i, t: bt, line, p: line ? mid(c[0], c[3], bt) : bezAt(c, bt) };
    }
  });
  return best;
}

// Ajoute un point sans changer la forme ; renvoie son indice
function insertPoint(s, i, t) {
  const a = s.pts[i], b = s.pts[(i + 1) % s.pts.length], c = seg(s, i);
  if (isLine(c)) {
    s.pts.splice(i + 1, 0, P(lerp(a.x, b.x, t), lerp(a.y, b.y, t)));
    return i + 1;
  }
  const [l, r] = splitBez(c, t), m = l[3];
  a.ox = l[1].x - a.x; a.oy = l[1].y - a.y;
  b.ix = r[2].x - b.x; b.iy = r[2].y - b.y;
  if (a.k === 's') a.k = 'a';
  if (b.k === 's') b.k = 'a';
  s.pts.splice(i + 1, 0, P(m.x, m.y, 'a', l[2].x - m.x, l[2].y - m.y, r[1].x - m.x, r[1].y - m.y));
  return i + 1;
}

// Suppression qui réajuste les poignées voisines pour garder la forme
function removePoint(s, i) {
  const n = s.pts.length, p = s.pts[i];
  if (n > 2 && (s.closed || (i > 0 && i < n - 1))) {
    const a = s.pts[(i - 1 + n) % n], b = s.pts[(i + 1) % n];
    const c1 = seg(s, (i - 1 + n) % n), c2 = seg(s, i);
    if (!isLine(c1) || !isLine(c2)) {
      const l1 = bezLen(c1), l2 = bezLen(c2), t = clamp(l1 / (l1 + l2 || 1), 0.05, 0.95);
      const h = (q, hx, hy, k) => Math.hypot(hx, hy) > 1e-6 ? [hx / k, hy / k] : [(p.x - q.x) / 3, (p.y - q.y) / 3];
      [a.ox, a.oy] = h(a, a.ox, a.oy, t);
      [b.ix, b.iy] = h(b, b.ix, b.iy, 1 - t);
    }
  }
  s.pts.splice(i, 1);
  if (s.pts.length < 3) s.closed = false;
}

// Poignées calculées pour les points auto-lissés
function autoSmooth(s) {
  const n = s.pts.length;
  s.pts.forEach((p, i) => {
    if (p.k !== 'u') return;
    const a = s.pts[s.closed ? (i - 1 + n) % n : i - 1], b = s.pts[s.closed ? (i + 1) % n : i + 1];
    if (!a || !b || n < 3) { p.ix = p.iy = p.ox = p.oy = 0; return; }
    const da = dist(a, p), db = dist(p, b);
    // tangente pondérée par les distances : évite les boucles entre points inégaux
    let tx = (p.x - a.x) / (da || 1) * db + (b.x - p.x) / (db || 1) * da;
    let ty = (p.y - a.y) / (da || 1) * db + (b.y - p.y) / (db || 1) * da;
    const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    p.ix = -tx * da * 0.36; p.iy = -ty * da * 0.36; p.ox = tx * db * 0.36; p.oy = ty * db * 0.36;
  });
}

// Coins arrondis par point (sans toucher au tracé source)
function roundCorners(s) {
  if (!s.pts.some(p => p.r > 0)) return s;
  const n = s.pts.length, segs = [], cut = s.pts.map(() => 0), info = [];
  for (let i = 0; i < segCount(s); i++) segs.push(seg(s, i));
  const lens = segs.map(bezLen), before = i => s.closed ? (i - 1 + n) % n : i - 1;
  s.pts.forEach((p, i) => {
    const ci = segs[before(i)], co = segs[i];
    if (!(p.r > 0) || !ci || !co) return;
    const back = [ci[2], ci[1], ci[0]].find(q => dist(q, p) > 1e-6), fwd = [co[1], co[2], co[3]].find(q => dist(q, p) > 1e-6);
    if (!back || !fwd) return;
    const a1 = Math.atan2(back.y - p.y, back.x - p.x), a2 = Math.atan2(fwd.y - p.y, fwd.x - p.x);
    let th = Math.abs(a1 - a2); if (th > Math.PI) th = 2 * Math.PI - th;
    if (th < 0.02 || th > Math.PI - 0.02) return;
    cut[i] = Math.min(p.r / Math.tan(th / 2), Math.min(lens[before(i)], lens[i]) * 0.4999);
    info[i] = cut[i] * Math.tan(th / 2) * 4 / 3 * Math.tan((Math.PI - th) / 4);
  });
  const cutSeg = segs.map((c, i) => {
    const e = cut[(i + 1) % n], t0 = cut[i] ? bezTimeAt(c, cut[i]) : 0, t1 = e ? bezTimeAt(c, lens[i] - e) : 1;
    if (isLine(c)) { const u = mid(c[0], c[3], t0), v = mid(c[0], c[3], t1); return [u, u, v, v]; }
    let r = c;
    if (t1 < 1) r = splitBez(r, t1)[0];
    if (t0 > 0) r = splitBez(r, t0 / t1)[1];
    return r;
  });
  const dir = (a, b, l) => { const d = dist(a, b) || 1; return [(b.x - a.x) / d * l, (b.y - a.y) / d * l]; };
  const out = [];
  s.pts.forEach((p, i) => {
    const ci = cutSeg[before(i)], co = cutSeg[i];
    if (!info[i]) { // point inchangé, poignées éventuellement raccourcies par le voisin
      const q = P(p.x, p.y, p.k, p.ix, p.iy, p.ox, p.oy);
      if (ci) { q.ix = ci[2].x - p.x; q.iy = ci[2].y - p.y; }
      if (co) { q.ox = co[1].x - p.x; q.oy = co[1].y - p.y; }
      out.push(q); return;
    }
    const A = ci[3], B = co[0], h = info[i];
    out.push(P(A.x, A.y, 'c', ci[2].x - A.x, ci[2].y - A.y, ...dir(A, p, h)));
    out.push(P(B.x, B.y, 'c', ...dir(B, p, h), co[1].x - B.x, co[1].y - B.y));
  });
  return { closed: s.closed, pts: out };
}

const poly = pts => [{ closed: true, pts }];

// Contour local d'une forme dynamique, dans la boîte 0..w × 0..h
function shapeSubs(n) {
  const { w, h } = n;
  if (n.kind === 'ellipse') {
    const a = w / 2, b = h / 2, u = a * KAPPA, v = b * KAPPA;
    return poly([P(a, 0, 's', -u, 0, u, 0), P(w, b, 's', 0, -v, 0, v), P(a, h, 's', u, 0, -u, 0), P(0, b, 's', 0, v, 0, -v)]);
  }
  let pts;
  if (n.kind === 'rect') pts = [P(0, 0), P(w, 0), P(w, h), P(0, h)];
  else {
    const star = n.kind === 'star', c = star ? n.sides * 2 : n.sides;
    pts = Array.from({ length: c }, (_, i) => {
      const a = -Math.PI / 2 + i * 2 * Math.PI / c, r = star && i % 2 ? n.inner : 1;
      return P((Math.cos(a) * r + 1) * w / 2, (Math.sin(a) * r + 1) * h / 2);
    });
  }
  if (n.r > 0) pts.forEach(p => { p.r = n.r; });
  return poly(pts);
}

function bezExt(a, b, c, d, out) {
  const A = -a + 3 * b - 3 * c + d, B = 2 * (a - 2 * b + c), C = b - a;
  const at = t => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };
  const ts = [];
  if (Math.abs(A) < 1e-9) { if (Math.abs(B) > 1e-9) ts.push(-C / B); }
  else { const D = B * B - 4 * A * C; if (D >= 0) { const q = Math.sqrt(D); ts.push((-B + q) / (2 * A), (-B - q) / (2 * A)); } }
  for (const t of ts) if (t > 0 && t < 1) out.push(at(t));
}
function subsBounds(subs) {
  const xs = [], ys = [];
  for (const s of subs) {
    for (const p of s.pts) { xs.push(p.x); ys.push(p.y); }
    for (let i = 0; i < segCount(s); i++) {
      const c = seg(s, i);
      if (isLine(c)) continue;
      bezExt(c[0].x, c[1].x, c[2].x, c[3].x, xs); bezExt(c[0].y, c[1].y, c[2].y, c[3].y, ys);
    }
  }
  if (!xs.length) return null;
  const lo = a => a.reduce((m, v) => Math.min(m, v)), hi = a => a.reduce((m, v) => Math.max(m, v));
  const x = lo(xs), y = lo(ys);
  return { x, y, w: hi(xs) - x, h: hi(ys) - y };
}
const unionBox = bs => {
  bs = bs.filter(Boolean);
  if (!bs.length) return null;
  const x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y));
  return { x, y, w: Math.max(...bs.map(b => b.x + b.w)) - x, h: Math.max(...bs.map(b => b.y + b.h)) - y };
};
const boxCorners = b => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
const boxOf = pts => {
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};
const mapBox = (b, M) => b && boxOf(boxCorners(b).map(p => app(M, p)));
const hitsBox = (a, b) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
const inBox = (b, p) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

function toPath2D(subs, path = new Path2D()) {
  for (const s of subs) {
    if (!s.pts.length) continue;
    path.moveTo(s.pts[0].x, s.pts[0].y);
    for (let i = 0; i < segCount(s); i++) {
      const c = seg(s, i);
      if (isLine(c)) path.lineTo(c[3].x, c[3].y);
      else path.bezierCurveTo(c[1].x, c[1].y, c[2].x, c[2].y, c[3].x, c[3].y);
    }
    if (s.closed) path.closePath();
  }
  return path;
}
function toSvgD(subs, n = 2) {
  const f = v => round(v, n);
  return subs.filter(s => s.pts.length).map(s => {
    let d = `M${f(s.pts[0].x)} ${f(s.pts[0].y)}`;
    for (let i = 0; i < segCount(s); i++) {
      const c = seg(s, i);
      d += isLine(c) ? `L${f(c[3].x)} ${f(c[3].y)}` : `C${c.slice(1).map(p => `${f(p.x)} ${f(p.y)}`).join(' ')}`;
    }
    return d + (s.closed ? 'Z' : '');
  }).join('');
}

const toPaperSub = s => new paper.Path({
  segments: s.pts.map(p => new paper.Segment([p.x, p.y], [p.ix, p.iy], [p.ox, p.oy])), closed: s.closed, insert: false,
});
const toPaper = (subs, rule = 'nonzero') => {
  const it = subs.length === 1 ? toPaperSub(subs[0]) : new paper.CompoundPath({ children: subs.map(toPaperSub), insert: false });
  it.fillRule = rule;
  return it;
};
function fromPaper(item) {
  if (!item) return [];
  const paths = item.children ? item.children : [item];
  return paths.filter(p => p.segments && p.segments.length > 1).map(p => ({
    closed: p.closed,
    pts: p.segments.map(s => {
      const i = s.handleIn, o = s.handleOut, li = i.length, lo = o.length;
      let k = 'c';
      if (li > 1e-4 && lo > 1e-4 && Math.abs(i.x * o.y - i.y * o.x) / (li * lo) < 0.01 && i.x * o.x + i.y * o.y < 0) k = Math.abs(li - lo) < 0.01 * li ? 's' : 'a';
      return P(s.point.x, s.point.y, k, li > 1e-4 ? i.x : 0, li > 1e-4 ? i.y : 0, lo > 1e-4 ? o.x : 0, lo > 1e-4 ? o.y : 0);
    }),
  }));
}

const BOOL = { union: 'unite', subtract: 'subtract', intersect: 'intersect', exclude: 'exclude' };
function boolSubs(list, op) { // list : [{subs, rule}] du bas vers le haut
  let acc = null;
  for (const g of list) {
    if (!g.subs.length) continue;
    const it = toPaper(g.subs.map(s => ({ ...s, closed: true })), g.rule);
    acc = acc ? acc[BOOL[op]](it, { insert: false }) : it;
  }
  return fromPaper(acc);
}
