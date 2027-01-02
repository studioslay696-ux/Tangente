// Packaging : troisième mode de l'app, à côté de Studio et Planche.
// Un modèle (étiquette, étui, boîte postale…) et ses dimensions en mm donnent un gabarit (coupe, pli, colle, fond perdu,
// zone de sécurité) sur un plan de travail ; le design se fait avec les outils du Studio, et l'aperçu 3D suit en direct.
// Toutes les mesures du modèle sont en mm ; dans le document, 1 mm = 96 / 25,4 unités (l'impression sort à l'échelle 1:1).
'use strict';

const PMM = 96 / 25.4;
const PK_COL = { cut: '#E4002B', fold: '#00A0E3', glue: '#2BB673', bleed: '#E5007E', safe: '#00B4C8', text: '#5A6B78' };

// ---------- Modèles ----------
// Une face : { id, name, x, y, w, h (mm), poly?, ellipse?, parent?, side ('above'|'below'|'left'|'right' du parent), angle, design, glue, rot }
const rectPoly = f => [[f.x, f.y], [f.x + f.w, f.y], [f.x + f.w, f.y + f.h], [f.x, f.y + f.h]];
const ellPoly = (f, n = 72) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [f.x + f.w / 2 + Math.cos(a) * f.w / 2, f.y + f.h / 2 + Math.sin(a) * f.h / 2]; });
const polyOf = f => f.poly || (f.ellipse ? ellPoly(f) : rectPoly(f));

function tuckBox({ L, W, H }) {
  const t = clamp(W * .55, 8, 22), g = clamp(W * .7, 7, 16), dh = Math.min(W - 1, Math.max(8, W * .7)), y0 = W + t;
  const xF = g, xR = g + L, xB = g + L + W, xL = g + 2 * L + W, F = [];
  const face = o => F.push(o);
  face({ id: 'front', name: 'Face', x: xF, y: y0, w: L, h: H, design: true });
  face({ id: 'right', name: 'Côté droit', x: xR, y: y0, w: W, h: H, parent: 'front', side: 'right', angle: 90, design: true });
  face({ id: 'back', name: 'Dos', x: xB, y: y0, w: L, h: H, parent: 'right', side: 'right', angle: 90, design: true });
  face({ id: 'left', name: 'Côté gauche', x: xL, y: y0, w: W, h: H, parent: 'back', side: 'right', angle: 90, design: true });
  const tp = Math.min(g * .6, H * .12);
  face({ id: 'glue', name: 'Patte de colle', x: 0, y: y0, w: g, h: H, poly: [[g, y0], [0, y0 + tp], [0, y0 + H - tp], [g, y0 + H]], parent: 'front', side: 'left', angle: 92, glue: true });
  face({ id: 'top', name: 'Dessus', x: xB, y: y0 - W, w: L, h: W, parent: 'back', side: 'above', angle: 90, design: true, rot: 180 });
  const r = Math.min(t * .9, L * .2);
  face({ id: 'tuckT', name: 'Rabat', x: xB, y: y0 - W - t, w: L, h: t, poly: [[xB, y0 - W], [xB + L, y0 - W], [xB + L - r * .35, y0 - W - t], [xB + r * .35, y0 - W - t]], parent: 'top', side: 'above', angle: 95 });
  const dust = (id, x, up) => { const y = up ? y0 : y0 + H, s = up ? -1 : 1;
    face({ id, name: 'Rabat anti-poussière', x, y: up ? y0 - dh : y0 + H, w: W, h: dh, poly: [[x, y], [x + W, y], [x + W - 1.5, y + s * dh * .55], [x + W * .45, y + s * dh], [x + 1.5, y + s * dh]], parent: id.includes('R') ? 'right' : 'left', side: up ? 'above' : 'below', angle: 95 }); };
  dust('dustTR', xR, true); dust('dustTL', xL, true); dust('dustBR', xR, false); dust('dustBL', xL, false);
  face({ id: 'bottom', name: 'Dessous', x: xF, y: y0 + H, w: L, h: W, parent: 'front', side: 'below', angle: 90, design: true });
  face({ id: 'tuckB', name: 'Rabat', x: xF, y: y0 + H + W, w: L, h: t, poly: [[xF, y0 + H + W], [xF + L, y0 + H + W], [xF + L - r * .35, y0 + H + W + t], [xF + r * .35, y0 + H + W + t]], parent: 'bottom', side: 'below', angle: 95 });
  return F;
}
function mailerBox({ L, W, H }) {
  const tk = H * .75, F = [], face = o => F.push(o), X0 = 2 * H, Yl = tk + H, Yb = Yl + W, Yf = Yb + H + W;
  face({ id: 'base', name: 'Fond', x: X0, y: Yb + H, w: L, h: W, design: true });
  face({ id: 'back', name: 'Arrière', x: X0, y: Yb, w: L, h: H, parent: 'base', side: 'above', angle: 90, design: true, rot: 180 });
  face({ id: 'lid', name: 'Couvercle', x: X0, y: Yl, w: L, h: W, parent: 'back', side: 'above', angle: 90, design: true, rot: 180 });
  face({ id: 'lidF', name: 'Rabat avant (rentre dans la boîte)', x: X0, y: tk, w: L, h: H, parent: 'lid', side: 'above', angle: 90, inner: true });
  const r = Math.min(tk * .8, L * .15);
  face({ id: 'lidT', name: 'Languette', x: X0, y: 0, w: L, h: tk, poly: [[X0, tk], [X0 + L, tk], [X0 + L - r, 0], [X0 + r, 0]], parent: 'lidF', side: 'above', angle: 95 });
  const ls = H * .92;
  face({ id: 'lidSL', name: 'Rabat du couvercle', x: X0 - ls, y: Yl, w: ls, h: W, poly: [[X0, Yl], [X0, Yl + W], [X0 - ls, Yl + W - ls * .4], [X0 - ls, Yl + ls * .4]], parent: 'lid', side: 'left', angle: 90 });
  face({ id: 'lidSR', name: 'Rabat du couvercle', x: X0 + L, y: Yl, w: ls, h: W, poly: [[X0 + L, Yl], [X0 + L, Yl + W], [X0 + L + ls, Yl + W - ls * .4], [X0 + L + ls, Yl + ls * .4]], parent: 'lid', side: 'right', angle: 90 });
  face({ id: 'front', name: 'Avant', x: X0, y: Yf, w: L, h: H, parent: 'base', side: 'below', angle: 90, design: true });
  face({ id: 'frontIn', name: 'Avant intérieur', x: X0, y: Yf + H, w: L, h: H, parent: 'front', side: 'below', angle: 178 });
  face({ id: 'sideL', name: 'Côté gauche', x: X0 - H, y: Yb + H, w: H, h: W, parent: 'base', side: 'left', angle: 90, design: true });
  face({ id: 'sideLi', name: 'Côté intérieur', x: X0 - 2 * H, y: Yb + H, w: H, h: W, parent: 'sideL', side: 'left', angle: 178 });
  face({ id: 'sideR', name: 'Côté droit', x: X0 + L, y: Yb + H, w: H, h: W, parent: 'base', side: 'right', angle: 90, design: true });
  face({ id: 'sideRi', name: 'Côté intérieur', x: X0 + L + H, y: Yb + H, w: H, h: W, parent: 'sideR', side: 'right', angle: 178 });
  const ear = (id, x, y, par, side) => { const s = side === 'left' ? -1 : 1, x0 = side === 'left' ? x + H : x, ty = y === Yb ? 1 : 0;
    face({ id, name: 'Oreille', x, y, w: H, h: H, poly: [[x0, y], [x0, y + H], [x0 + s * H, y + H - (ty ? 0 : H * .3)], [x0 + s * H, y + (ty ? H * .3 : 0)]], parent: par, side, angle: 92 }); };
  ear('earBL', X0 - H, Yb, 'back', 'left'); ear('earBR', X0 + L, Yb, 'back', 'right'); ear('earFL', X0 - H, Yf, 'front', 'left'); ear('earFR', X0 + L, Yf, 'front', 'right');
  return F;
}
const wrapLabel = ({ D, H, O }) => { const w = Math.PI * D; return [{ id: 'label', name: 'Étiquette', x: 0, y: 0, w, h: H, design: true }, ...(O > 0 ? [{ id: 'over', name: 'Recouvrement', x: w, y: 0, w: O, h: H, glue: true }] : [])]; };
const dimsOk = (d, rules) => { for (const [ok, msg] of rules) if (!ok(d)) return msg; return null; };
const PACK_MODELS = {
  'label-rect': { name: 'Étiquette rectangulaire', fam: 'Étiquettes', dims: [['W', 'Largeur', 90], ['H', 'Hauteur', 60], ['R', 'Arrondi des coins', 3]], view: 'flat',
    faces: d => [{ id: 'label', name: 'Étiquette', x: 0, y: 0, w: d.W, h: d.H, design: true, radius: d.R }], check: d => dimsOk(d, [[d => d.R * 2 <= Math.min(d.W, d.H), 'L’arrondi est plus grand que la moitié de l’étiquette.']]) },
  'label-round': { name: 'Étiquette ronde', fam: 'Étiquettes', dims: [['D', 'Diamètre', 60]], view: 'flat', faces: d => [{ id: 'label', name: 'Étiquette', x: 0, y: 0, w: d.D, h: d.D, ellipse: true, design: true }] },
  'label-oval': { name: 'Étiquette ovale', fam: 'Étiquettes', dims: [['W', 'Largeur', 90], ['H', 'Hauteur', 60]], view: 'flat', faces: d => [{ id: 'label', name: 'Étiquette', x: 0, y: 0, w: d.W, h: d.H, ellipse: true, design: true }] },
  'wrap-bottle': { name: 'Étiquette de bouteille', fam: 'Étiquettes', dims: [['D', 'Diamètre du contenant', 66], ['H', 'Hauteur de l’étiquette', 80], ['O', 'Recouvrement', 8]], view: 'bottle', faces: wrapLabel, wrap: true },
  'wrap-jar': { name: 'Étiquette de pot', fam: 'Étiquettes', dims: [['D', 'Diamètre du contenant', 85], ['H', 'Hauteur de l’étiquette', 55], ['O', 'Recouvrement', 8]], view: 'jar', faces: wrapLabel, wrap: true },
  'wrap-can': { name: 'Étiquette de canette', fam: 'Étiquettes', dims: [['D', 'Diamètre du contenant', 66], ['H', 'Hauteur de l’étiquette', 100], ['O', 'Recouvrement', 6]], view: 'can', faces: wrapLabel, wrap: true },
  'tuck': { name: 'Étui à rabats rentrants', fam: 'Boîtes', dims: [['L', 'Longueur (face)', 60], ['W', 'Profondeur (côté)', 40], ['H', 'Hauteur', 120]], view: 'fold', faces: tuckBox, seq: { right: 0, back: 0, left: 0, glue: 0, dustBL: 1, dustBR: 1, bottom: 1.8, tuckB: 2.5, dustTL: 3.3, dustTR: 3.3, top: 4.1, tuckT: 4.8 },
    check: d => dimsOk(d, [[d => d.W >= 12, 'La profondeur doit faire au moins 12 mm pour que les rabats tiennent.'], [d => d.W <= d.L * 2.5, 'La profondeur est trop grande par rapport à la longueur : le rabat ne fermerait pas.']]) },
  'mailer': { name: 'Boîte postale', fam: 'Boîtes', dims: [['L', 'Largeur', 220], ['W', 'Profondeur', 160], ['H', 'Hauteur', 60]], view: 'fold', faces: mailerBox, up: true, seq: { earBL: 0, earBR: 0, earFL: 0, earFR: 0, back: .9, front: .9, frontIn: 1.7, sideL: 2.3, sideR: 2.3, sideLi: 3, sideRi: 3, lidSL: 3.8, lidSR: 3.8, lid: 4.5, lidF: 5.3, lidT: 5.9 },
    check: d => dimsOk(d, [[d => d.H * 2 < d.W, 'La hauteur doit être moins de la moitié de la profondeur (les côtés intérieurs se replient dans la boîte).'], [d => d.H >= 15, 'La hauteur doit faire au moins 15 mm.']]) },
};
const packModel = p => p?.model === 'custom' ? customModel(p.custom) : PACK_MODELS[p?.model];
// Un modèle perso (dessiné dans l'app ou importé) : { name, w, h (mm), cut, fold, glue : sous-tracés en mm }
const customModel = c => { if (!c) return null; const pans = customPans(c), fold = pans.length > 1;
  return { name: c.name, fam: 'Mes modèles', dims: [], view: fold ? 'fold' : 'flat', custom: c, faces: () => [
    ...(fold ? clone(pans) : [{ id: 'all', name: c.name, x: 0, y: 0, w: c.w, h: c.h, subs: c.cut, poly: flatPoly(c.cut), design: true }]),
    ...c.glue.map((g, i) => { const b = subsBounds(g), poly = flatPoly(g), m = poly.reduce((a, [x, y]) => [a[0] + x / poly.length, a[1] + y / poly.length], [0, 0]), on = fold && pans.find(q => pip(q.poly, m));
      return { id: 'glue' + i, name: 'Zone de colle', x: b.x, y: b.y, w: b.w, h: b.h, subs: g, poly, glue: true, ...(on ? { parent: on.id, hinge: on.hinge || { a: [0, 0], b: [1, 0] }, angle: 0, follow: true } : {}) }; })] }; };
const pip = (poly, [x, y]) => { let o = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) o = !o; } return o; };
// Les pans d'un gabarit perso : la découpe partagée le long des plis. Chaque pan tourne autour du pli qui le relie au pan principal (le plus grand).
const PANS = new Map();
function customPans(c) {
  const key = c.id + '|' + JSON.stringify([c.cut, c.fold]).length + '|' + c.w + 'x' + c.h; if (PANS.has(key)) return PANS.get(key);
  let out = []; try { out = splitPans(c); } catch (e) { console.warn('Pans du gabarit', e); }
  if (PANS.size > 20) PANS.clear(); PANS.set(key, out); return out;
}
function splitPans(c) {
  // les plis : segments droits, prolongés d'un rien pour bien toucher la découpe
  const segs = []; for (const q of flattenSubs(c.fold, .5)) { const pts = q.closed ? [...q.pts, q.pts[0]] : q.pts;
    let a = pts[0]; for (let i = 1; i < pts.length; i++) { const b = pts[i], n = pts[i + 1]; // on fusionne les points alignés
      if (n && Math.abs((b.x - a.x) * (n.y - a.y) - (b.y - a.y) * (n.x - a.x)) < .05 * Math.hypot(n.x - a.x, n.y - a.y)) continue;
      if (Math.hypot(b.x - a.x, b.y - a.y) > 2) segs.push([a, b]); a = b; } }
  if (!segs.length) return [];
  const w = .03, strip = ([a, b]) => { const L = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, e = .6, nx = -uy * w, ny = ux * w, A = { x: a.x - ux * e, y: a.y - uy * e }, B = { x: b.x + ux * e, y: b.y + uy * e };
    return { closed: true, pts: [P(A.x + nx, A.y + ny), P(B.x + nx, B.y + ny), P(B.x - nx, B.y - ny), P(A.x - nx, A.y - ny)] }; };
  const parts = flattenSubs(boolSubs([{ subs: c.cut, rule: 'evenodd' }, { subs: segs.map(strip), rule: 'nonzero' }], 'subtract'), .5).filter(q => q.pts.length > 2).map(q => ({ poly: q.pts.map(p => [p.x, p.y]), area: polyArea(q.pts) }));
  // contours extérieurs (pas dans un autre) = pans ; les trous sont ignorés dans l'aperçu
  const pans = parts.filter(q => q.area > 4 && !parts.some(o => o !== q && o.area > q.area && pip(o.poly, q.poly[0]))).sort((a, b) => b.area - a.area);
  if (pans.length < 2) return [];
  pans.forEach((q, i) => { const xs = q.poly.map(p => p[0]), ys = q.poly.map(p => p[1]); q.x = Math.min(...xs); q.y = Math.min(...ys); q.w = Math.max(...xs) - q.x; q.h = Math.max(...ys) - q.y;
    q.c = [q.poly.reduce((a, p) => a + p[0], 0) / q.poly.length, q.poly.reduce((a, p) => a + p[1], 0) / q.poly.length]; q.i = i; });
  // quels pans se touchent par un pli
  const edges = []; for (const [a, b] of segs) { const L = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / L * .4, ny = (b.x - a.x) / L * .4, hit = new Map();
    for (const t of [.2, .35, .5, .65, .8]) { const m = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t], A = pans.find(q => pip(q.poly, [m[0] + nx, m[1] + ny])), B = pans.find(q => pip(q.poly, [m[0] - nx, m[1] - ny]));
      if (A && B && A !== B) { const k = Math.min(A.i, B.i) + '-' + Math.max(A.i, B.i); hit.set(k, [A, B]); } }
    for (const [A, B] of hit.values()) edges.push({ A, B, a: [a.x, a.y], b: [b.x, b.y] }); }
  // arbre depuis le pan principal : parmi les grands pans, celui qui a le plus de plis autour de lui
  const deg = q => edges.filter(e => e.A === q || e.B === q).length, big = pans.filter(q => q.area >= pans[0].area * .6);
  const root = big.sort((a, b) => deg(b) - deg(a) || b.area - a.area)[0]; pans.splice(pans.indexOf(root), 1); pans.unshift(root); pans.forEach((q, i) => { q.i = i; });
  const seen = new Set([root]), queue = [root];
  while (queue.length) { const p = queue.shift(); for (const e of edges) { const q = e.A === p ? e.B : e.B === p ? e.A : null; if (!q || seen.has(q)) continue; seen.add(q); q.parent = p; q.hinge = { a: e.a, b: e.b }; queue.push(q); } }
  // noms lisibles : selon la place autour du pan principal
  const where = q => { const dx = q.c[0] - root.c[0], dy = q.c[1] - root.c[1]; return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'à gauche' : 'à droite') : (dy < 0 ? 'en haut' : 'en bas'); };
  return pans.map((q, i) => ({ id: 'pan' + i, name: i ? `Pan ${i + 1} (${where(q)})` : 'Pan principal', x: q.x, y: q.y, w: q.w, h: q.h, poly: q.poly, design: true,
    ...(q.parent ? { parent: 'pan' + q.parent.i, hinge: q.hinge, angle: 90 } : {}) }));
}
const flatPoly = subs => { const s = flattenSubs(subs, .8).filter(q => q.closed && q.pts.length > 2).sort((a, b) => polyArea(b.pts) - polyArea(a.pts))[0]; return s ? s.pts.map(p => [p.x, p.y]) : [[0, 0]]; };
const polyArea = pts => Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p.x * q.y - q.x * p.y; }, 0) / 2);
function packLayout(p) {
  const M = packModel(p); if (!M) return null;
  const faces = M.faces(p.d);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of faces) for (const [x, y] of polyOf(f)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (M.custom) { x0 = 0; y0 = 0; x1 = M.custom.w; y1 = M.custom.h; } // déjà calé sur 0, 0
  faces.forEach(f => { f.x -= x0; f.y -= y0; if (f.poly) f.poly = f.poly.map(([x, y]) => [x - x0, y - y0]); });
  faces.forEach(f => { if (f.hinge) f.hinge = { a: [f.hinge.a[0] - x0, f.hinge.a[1] - y0], b: [f.hinge.b[0] - x0, f.hinge.b[1] - y0] }; });
  return { faces, w: x1 - x0, h: y1 - y0, M, p };
}
function packError(model, d) {
  const M = PACK_MODELS[model]; if (!M) return null;
  for (const [k, l] of M.dims) { const v = d[k], min = k === 'R' || k === 'O' ? 0 : 5; if (!(v >= min) || v > 2000) return `${l} : entre ${min} et 2000 mm.`; }
  return M.check?.(d) || null;
}
// La charnière d'une face avec son parent : un segment (mm)
function hingeOf(f, faces) {
  const p = faces.find(q => q.id === f.parent); if (!p) return null;
  if (f.side === 'above' || f.side === 'below') { const y = f.side === 'above' ? f.y + f.h : f.y; return { axis: 'x', at: y, a: [Math.max(f.x, p.x), y], b: [Math.min(f.x + f.w, p.x + p.w), y] }; }
  const x = f.side === 'left' ? f.x + f.w : f.x; return { axis: 'y', at: x, a: [x, Math.max(f.y, p.y)], b: [x, Math.min(f.y + f.h, p.y + p.h)] };
}

// ---------- Le gabarit dans le document ----------
// Un document peut porter plusieurs packagings (doc.packs), chacun à sa place (p.x, p.y : coin de sa zone, marges comprises).
// doc.packOn : celui qu'on travaille. Un ancien document (doc.pack seul) est converti à la volée.
function packs() {
  if (doc.pack && !doc.packs) { const p = doc.pack, b = doc.boards.find(q => q.id === p.board); p.id ||= uid(); p.x = b ? b.x : 0; p.y = b ? b.y : 0; if (b) b.pack = true;
    const g = doc.nodes.find(n => isGabarit(n) && !n.packId); if (g) g.packId = p.id; doc.packs = [p]; doc.packOn = p.id; delete doc.pack; }
  return doc.packs || [];
}
const curPack = () => { const l = packs(); return l.find(p => p.id === doc.packOn) || l[0] || null; };
const packBoard = (p = curPack()) => p && doc.boards.find(b => b.id === p.board);
const isGabarit = n => n?.pack === 'gabarit';
const gabOf = p => doc.nodes.find(n => isGabarit(n) && n.packId === p.id);
const packOrigin = (p = curPack()) => ({ x: p.x + (p.bleed + 6) * PMM, y: p.y + (p.bleed + 6) * PMM });
const packRect = (p = curPack(), L = packLayout(p)) => ({ x: p.x, y: p.y, w: Math.ceil((L.w + 2 * (p.bleed + 6)) * PMM), h: Math.ceil((L.h + 2 * (p.bleed + 6)) * PMM) });
const PACK_GRID = { step: 5, sub: 2, mm: true, margin: 3, gutter: 3, cols: 0, rows: 0 }; // grille en mm, calée sur le gabarit
function fitPackBoard(b) { // un plan de packaging entoure tous ses packagings ; vide, il disparaît
  if (!b?.pack) return; const ps = packs().filter(p => p.board === b.id);
  if (!ps.length) { doc.boards = doc.boards.filter(q => q !== b); return; }
  const u = unionBox(ps.map(p => packRect(p))); Object.assign(b, { x: Math.floor(u.x), y: Math.floor(u.y), w: Math.ceil(u.w), h: Math.ceil(u.h) });
  b.name = ps.length > 1 ? 'Packagings' : packModel(ps[0]).name;
  if (!b.grid?.mm) b.grid = { ...GRID0, ...PACK_GRID, on: !!b.grid?.on };
}
const subsOfPoly = (pts, o) => ({ closed: true, pts: pts.map(([x, y]) => P(o.x + x * PMM, o.y + y * PMM)) });
function roundRectSubs(f, o) {
  const r = Math.min(f.radius || 0, f.w / 2, f.h / 2) * PMM, x = o.x + f.x * PMM, y = o.y + f.y * PMM, w = f.w * PMM, h = f.h * PMM;
  const s = { closed: true, pts: [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)] }; if (r > 0) s.pts.forEach(q => { q.r = r; }); return roundCorners(s);
}
const faceAll = (f, o) => f.subs ? mapSubs(f.subs, [PMM, 0, 0, PMM, o.x, o.y]) : [faceSubs(f, o)]; // un modèle perso garde ses vraies courbes (et ses trous)
function faceSubs(f, o) {
  if (f.ellipse) { const cx = o.x + (f.x + f.w / 2) * PMM, cy = o.y + (f.y + f.h / 2) * PMM, rx = f.w / 2 * PMM, ry = f.h / 2 * PMM, k = .5523;
    return { closed: true, pts: [P(cx, cy - ry, 's', -rx * k, 0, rx * k, 0), P(cx + rx, cy, 's', 0, -ry * k, 0, ry * k), P(cx, cy + ry, 's', rx * k, 0, -rx * k, 0), P(cx - rx, cy, 's', 0, ry * k, 0, -ry * k)] }; }
  if (f.radius) return roundRectSubs(f, o);
  return subsOfPoly(polyOf(f), o);
}
function buildGabarit(p, L, o) {
  const st = (c, w, dash = []) => [{ ...clone(S.stroke), color: c, width: w * PMM, dash: dash.map(v => v * PMM), cap: 'butt' }];
  const kids = [], faces = L.faces;
  const cut = boolSubs(faces.map(f => ({ subs: faceAll(f, o), rule: 'nonzero' })), 'union');
  if (p.bleed > 0) { const b = LPE.offset.run(cut, { d: p.bleed * PMM, join: 'miter' }); kids.push(mkPath(b, [], st(PK_COL.bleed, .2, [1, 1]), 'Fond perdu')); }
  faces.filter(f => f.glue).forEach(f => kids.push(mkPath(faceAll(f, o), [{ type: 'solid', color: PK_COL.glue, opacity: .22, on: true }], [], 'Zone de colle')));
  faces.filter(f => f.design && f.subs && p.safe > 0).forEach(f => { const g = LPE.offset.run(faceAll(f, o), { d: -p.safe * PMM, join: 'miter' }); if (g.length) kids.push(mkPath(g, [], st(PK_COL.safe, .2, [.6, .8]), 'Zone de sécurité')); });
  faces.filter(f => f.design && !f.subs && p.safe > 0).forEach(f => {
    const s = p.safe, g = { ...f, x: f.x + s, y: f.y + s, w: f.w - 2 * s, h: f.h - 2 * s, radius: Math.max(0, (f.radius || 0) - s), poly: null };
    if (g.w > 0 && g.h > 0) kids.push(mkPath(faceAll(g, o), [], st(PK_COL.safe, .2, [.6, .8]), 'Zone de sécurité'));
  });
  const folds = faces.map(f => hingeOf(f, faces)).filter(Boolean).map(h => ({ closed: false, pts: [P(o.x + h.a[0] * PMM, o.y + h.a[1] * PMM), P(o.x + h.b[0] * PMM, o.y + h.b[1] * PMM)] }));
  if (L.M.custom) folds.push(...mapSubs(L.M.custom.fold, [PMM, 0, 0, PMM, o.x, o.y]));
  if (L.M.wrap && faces[1]) folds.push({ closed: false, pts: [P(o.x + faces[1].x * PMM, o.y), P(o.x + faces[1].x * PMM, o.y + faces[1].h * PMM)] });
  if (folds.length) kids.push(mkPath(folds, [], st(L.M.wrap ? PK_COL.glue : PK_COL.fold, .3, L.M.wrap ? [.8, .8] : [3, 1.5]), L.M.wrap ? 'Début du recouvrement' : 'Pli'));
  kids.push(mkPath(cut, [], st(PK_COL.cut, .3), 'Coupe'));
  // noms des faces, sens de lecture et cotes
  if (!p.noTags) faces.filter(f => f.design || f.glue).forEach(f => {
    const fs = clamp(Math.min(f.w, f.h) * .09, 2.2, 5) * PMM, cx = o.x + (f.x + f.w / 2) * PMM, cy = o.y + (f.y + f.h / 2) * PMM;
    const t = mkText(cx, cy, `${f.name}${f.design ? ' ↑' : ''}\n${round(f.w, 1).toString().replace('.', ',')} × ${round(f.h, 1).toString().replace('.', ',')} mm`, { size: fs, align: 'center', lh: 1.3, fills: [{ type: 'solid', color: PK_COL.text, opacity: .75, on: true }], name: 'Nom de face' });
    t.m = mul(mTrans(cx, cy), mul(mRot(f.rot || 0), mTrans(0, -fs * .3))); kids.push(t);
  });
  const g = mkGroup(kids, 'Gabarit (ne s’imprime pas)'); g.pack = 'gabarit'; g.locked = true; return g;
}
// Les faces en unités du document
const absFaces = (L, o) => L.faces.map(f => ({ ...f, X: o.x + f.x * PMM, Y: o.y + f.y * PMM, Wd: f.w * PMM, Hd: f.h * PMM }));
const faceAt = (fs, x, y) => fs.filter(f => f.design || f.glue).find(f => x >= f.X && x <= f.X + f.Wd && y >= f.Y && y <= f.Y + f.Hd) || fs.find(f => x >= f.X && x <= f.X + f.Wd && y >= f.Y && y <= f.Y + f.Hd);
// Le dessin d'un packaging : ce dont le centre tombe dans sa zone
const designNodes = (p = curPack()) => { if (!p) return []; const r = packRect(p); return doc.nodes.filter(n => !isGabarit(n) && !n.hidden && (() => { const q = bounds(n); if (!q) return false; const cx = q.x + q.w / 2, cy = q.y + q.h / 2; return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h; })()); };

// Pose ou recalcule le packaging. Le design déjà posé suit sa face (même position relative).
function packApply(next, label, noCommit) {
  const err = packError(next.model, next.d); if (err) { toast(err); return false; }
  const prev = next.id && packs().find(q => q.id === next.id), old = prev && packLayout(prev), oldF = old && absFaces(old, packOrigin(prev));
  const keepNodes = prev ? designNodes(prev) : [], g0 = prev && gabOf(prev);
  const L = packLayout(next); next.id ||= uid(); let b = doc.boards.find(q => q.id === next.board);
  if (!b) { const u = unionBox(doc.boards); b = { id: uid(), name: L.M.name, x: Math.round(u.x + u.w + 200), y: u.y, w: 10, h: 10, bg: '#FFFFFF', pack: true }; doc.boards.push(b); next.board = b.id; }
  if (next.x == null) { // nouveau : à droite des packagings déjà sur ce plan, sinon au coin du plan
    const rs = packs().filter(q => q.board === b.id).map(q => packRect(q));
    if (rs.length) { const u = unionBox(rs); next.x = Math.round(u.x + u.w + 10 * PMM); next.y = Math.round(u.y); } else { next.x = b.x; next.y = b.y; } }
  const list = (packs(), doc.packs ||= []), at = list.findIndex(q => q.id === next.id); if (at >= 0) list[at] = next; else list.push(next); doc.packOn = next.id;
  fitPackBoard(b);
  const o = packOrigin(next), nf = absFaces(L, o);
  if (oldF) keepNodes.forEach(n => {
    if (n.packFond) { const s = fondSubs(n.packFond, next, L, o); if (s) { n.subs = s; return; } }
    const q = bounds(n), cx = q.x + q.w / 2, cy = q.y + q.h / 2, f = faceAt(oldF, cx, cy); if (!f) return;
    const g = nf.find(z => z.id === f.id) || nf.find(z => z.design); if (!g) return;
    const nx = g.X + (cx - f.X) / f.Wd * g.Wd, ny = g.Y + (cy - f.Y) / f.Hd * g.Hd; transform(n, mTrans(nx - cx, ny - cy));
  });
  const g = buildGabarit(next, L, o); g.packId = next.id; const gi = g0 ? doc.nodes.indexOf(g0) : -1; if (gi >= 0) doc.nodes[gi] = g; else doc.nodes.push(g);
  if (!noCommit) commit(label || 'Packaging'); PK.tex = null; return true;
}

// ---------- Codes ----------
function packAddCode(kind, value) {
  const p0 = curPack(), b = packBoard() || doc.boards[0], L = p0 && packLayout(p0), o = p0 ? packOrigin() : { x: b.x, y: b.y };
  const f = L && absFaces(L, o).find(z => z.id === 'back') || L && absFaces(L, o).find(z => z.design);
  const x = f ? f.X + f.Wd * .5 : b.x + b.w / 2, y = f ? f.Y + f.Hd * .6 : b.y + b.h / 2;
  let g; try { g = kind === 'ean' ? mkEan(value, 0, 0) : mkQr(value, 0, 0); } catch (e) { toast(e.message); return; }
  const q = bounds(g); transform(g, mTrans(x - q.w / 2 - q.x, y - q.h / 2 - q.y));
  const i = p0 ? doc.nodes.indexOf(gabOf(p0)) : -1; doc.nodes.splice(i < 0 ? doc.nodes.length : i, 0, g); S.sel = new Set([g.id]);
  commit(kind === 'ean' ? 'Code-barres' : 'QR code');
}
function packRecode(n, value) { // change la valeur d'un code déjà posé, à la même place et à la même taille
  const q = bounds(n); let g;
  try { g = n.code.type === 'ean13' ? mkEan(value, 0, 0, n.code.scale) : mkQr(value, 0, 0, n.code.size); } catch (e) { toast(e.message); return; }
  const r = bounds(g); transform(g, mul(mTrans(q.x, q.y), mul(mScale(q.w / r.w, q.h / r.h), mTrans(-r.x, -r.y))));
  const at = locate(n.id); if (!at) return; g.id = n.id; g.name = n.name; at.list.splice(at.i, 1, g); commit('Modifier le code');
}

// ---------- Contrôles avant impression ----------
const fontSeen = new Map();
function fontThere(font) { // une police absente retombe sur la police de secours : même largeur que la secours seule
  if (!font || /^(sans-serif|serif|monospace|system-ui|cursive)$/i.test(font)) return true;
  if (fontSeen.has(font)) return fontSeen.get(font);
  const x = document.createElement('canvas').getContext('2d'), t = 'mmmmmmmmmmlli WQ@#0123', w = f => { x.font = '40px ' + f; return x.measureText(t).width; };
  const ok = ['monospace', 'serif', 'sans-serif'].some(g => Math.abs(w(`"${font}", ${g}`) - w(g)) > .5) || document.fonts.check(`12px "${font}"`) && [...document.fonts].some(f => f.family.replace(/["']/g, '') === font && f.status === 'loaded');
  fontSeen.set(font, ok); return ok;
}
const lum = h => { const [r, g, b] = hexRgb(col(h)).map(v => v / 255); return .2126 * r + .7152 * g + .0722 * b; };
function packChecks() {
  const p = curPack(), L = packLayout(p), o = packOrigin(), fs = absFaces(L, o), out = [], seen = new Set();
  const add = (level, msg, node) => { const k = msg + (node?.id || ''); if (!seen.has(k)) { seen.add(k); out.push({ level, msg, node }); } };
  const mm = v => round(v / PMM, 1).toString().replace('.', ',');
  const safePath = new Map(), tc = document.createElement('canvas').getContext('2d');
  const insideCustom = (q, f, s) => { if (!safePath.has(f.id)) safePath.set(f.id, toPath2D(LPE.offset.run(faceAll(f, o), { d: -s, join: 'miter' })));
    const P2 = safePath.get(f.id); return [[0, 0], [1, 0], [0, 1], [1, 1], [.5, 0], [.5, 1], [0, .5], [1, .5]].every(([u, v]) => tc.isPointInPath(P2, q.x + u * q.w, q.y + v * q.h, 'evenodd')); };
  const inside = (q, f, s) => { if (f.subs) return insideCustom(q, f, s); const x0 = f.X + s, y0 = f.Y + s, x1 = f.X + f.Wd - s, y1 = f.Y + f.Hd - s; return q.x >= x0 - .01 && q.y >= y0 - .01 && q.x + q.w <= x1 + .01 && q.y + q.h <= y1 + .01; };
  const over = (q, f) => q.x < f.X + f.Wd - .5 && q.x + q.w > f.X + .5 && q.y < f.Y + f.Hd - .5 && q.y + q.h > f.Y + .5;
  const nodes = designNodes(), safe = p.safe * PMM, colors = new Set();
  for (const n of nodes) {
    const q = bounds(n); if (!q) continue; const big = fs.some(f => f.design && q.w * q.h >= f.Wd * f.Hd * .6);
    const f = faceAt(fs, q.x + q.w / 2, q.y + q.h / 2);
    if (!big) {
      if (!f) add('alerte', `« ${n.name} » est en dehors du gabarit.`, n);
      else if (f.design && !inside(q, f, safe)) add('alerte', `« ${n.name} » sort de la zone de sécurité de « ${f.name} » (${mm(safe)} mm du bord).`, n);
    }
    if (!n.packFond) fs.filter(z => z.glue).forEach(z => { if (over(q, z)) add('alerte', `« ${n.name} » touche la zone de colle : l’encre peut empêcher la colle de prendre.`, n); });
    // dans les groupes : textes, images, codes
    const walk = m => {
      if (m.hidden) return;
      if (m.code?.type === 'ean13') {
        const v = eanValid(m.code.value); if (!v.ok) add('bloquant', `Code-barres invalide : ${v.msg}`, n);
        const w = bounds(m).w / PMM; if (w < 37.29 * .8 - .05) add('alerte', `Code-barres trop petit (${round(w / 37.29 * 100)} % ; au moins 80 % pour bien se scanner).`, n);
        const bars = m.children?.find(c => c.name === 'Barres'), bg = m.children?.find(c => c.name === 'Marge blanche');
        const c1 = bars?.fills?.find(isOn)?.color, c0 = bg?.fills?.find(isOn)?.color || '#FFFFFF';
        if (!bg || bg.hidden) add('alerte', 'Le code-barres n’a plus sa marge blanche.', n);
        else if (c1 && lum(c0) - lum(c1) < .5) add('alerte', 'Code-barres peu contrasté : barres foncées sur fond clair.', n);
      }
      if (m.code?.type === 'qr' && bounds(m).w / PMM < 12) add('alerte', 'QR code petit (moins de 12 mm) : il peut mal se scanner.', n);
      if (m.type === 'text') {
        const k = Math.hypot(m.m[0], m.m[1]), sizes = [m.size, ...(m.spans || []).map(s => s.size).filter(Boolean)];
        const pt = Math.min(...sizes) * k / PMM * 72 / 25.4; if (pt < p.minPt) add('alerte', `Texte trop petit dans « ${n.name} » : ${round(pt, 1).toString().replace('.', ',')} pt (seuil ${p.minPt} pt).`, n);
        for (const font of new Set([m.font, ...(m.spans || []).map(s => s.font).filter(Boolean)])) if (!fontThere(font)) add('bloquant', `Police manquante : ${font}.`, n);
      }
      if (m.type === 'pixel') {
        const c = canvasOf(m), wIn = m.w * Math.hypot(m.m[0], m.m[1]) / 96; const dpi = c ? c.width / wIn : 0;
        if (c && dpi < 300) add('alerte', `Image en ${Math.round(dpi)} dpi à taille réelle dans « ${n.name} » (300 dpi conseillés).`, n);
      }
      for (const pnt of [...(m.fills || []), ...(m.strokes || [])]) if (isOn(pnt)) (pnt.stops ? pnt.stops.map(s => s.c) : [pnt.color]).forEach(c => c && colors.add(col(c) + '|' + n.id));
      m.children?.forEach(walk);
    };
    walk(n);
  }
  // fond perdu : un fond qui arrive au bord de coupe doit dépasser de la valeur du fond perdu
  const b = packBoard(), boardBg = b.bg && col(b.bg).toUpperCase() !== '#FFFFFF';
  if (!boardBg && p.bleed > 0) for (const n of nodes) {
    const q = bounds(n); if (!q) continue;
    for (const f of fs.filter(z => z.design)) {
      if (!over(q, f)) continue;
      const hinge = side => fs.some(z => (z.parent === f.id && z.side === side) || (f.parent === z.id && f.side === { above: 'below', below: 'above', left: 'right', right: 'left' }[side]));
      const e = .3 * PMM, need = p.bleed * PMM - .1 * PMM;
      const miss = (!hinge('left') && q.x <= f.X + e && q.x > f.X - need) || (!hinge('right') && q.x + q.w >= f.X + f.Wd - e && q.x + q.w < f.X + f.Wd + need)
        || (!hinge('above') && q.y <= f.Y + e && q.y > f.Y - need) || (!hinge('below') && q.y + q.h >= f.Y + f.Hd - e && q.y + q.h < f.Y + f.Hd + need);
      if (miss) add('alerte', `Fond perdu manquant : « ${n.name} » s’arrête au bord de coupe de « ${f.name} » ; fais-le dépasser de ${mm(p.bleed * PMM)} mm.`, n);
    }
  }
  // couleurs difficiles en CMJN (au plus 40 couleurs vérifiées)
  let k = 0; const done = new Set();
  for (const e of colors) { const [c, id] = e.split('|'); if (done.has(c) || k++ > 40) continue; done.add(c); try { const r = toCmyk(hexRgb(c)); if (r.dE > 6) add('alerte', `La couleur ${c} ne s’imprime pas fidèlement en CMJN (écart ${round(r.dE, 1).toString().replace('.', ',')}).`, nodeOf(id)); } catch { /* conversion indisponible */ } }
  return out.sort((a, b) => (a.level === 'bloquant' ? 0 : 1) - (b.level === 'bloquant' ? 0 : 1));
}

// ---------- Aperçu 3D (dessiné sur une toile, projection orthographique) ----------
const PK = { on: false, yaw: -32, pitch: -20, zoom: 1, fold: 1, finish: 'mat', tex: null, texKey: '', open3d: true, big: false, fam: 'Tous', checks: null };
const V3 = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], k: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm: a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
// matrices 3 × 4 : [r00 r01 r02 tx | r10 r11 r12 ty | r20 r21 r22 tz]
const M3I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const m3 = (A, B) => { const o = []; for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) o[r * 4 + c] = A[r * 4] * B[c] + A[r * 4 + 1] * B[4 + c] + A[r * 4 + 2] * B[8 + c]; o[r * 4 + 3] = A[r * 4] * B[3] + A[r * 4 + 1] * B[7] + A[r * 4 + 2] * B[11] + A[r * 4 + 3]; } return o; };
const m3p = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3], M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7], M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]];
const m3v = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2], M[4] * p[0] + M[5] * p[1] + M[6] * p[2], M[8] * p[0] + M[9] * p[1] + M[10] * p[2]];
const rX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]; };
const rY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]; };
const tr = (x, y, z = 0) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
// Les primitives : { tex: poly (mm du gabarit) + repère 3D o/ux/uy } ou { pts: points 3D, color }
// Pliage en étapes : chaque pan a son moment (le corps, puis les rabats du fond, puis ceux du haut…), avec un départ et une arrivée en douceur
const easeIO = u => u < .5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
function foldStages(L) {
  const faces = L.faces, depth = f => { let d = 0; for (let q = f; q?.parent; q = faces.find(z => z.id === q.parent)) d++; return d; };
  const at = new Map(faces.filter(f => f.parent && !f.follow).map(f => [f.id, L.p?.seq?.[f.id] ?? L.M.seq?.[f.id] ?? depth(f) - 1])), end = Math.max(0, ...at.values()) + 1;
  return f => t => { const s = at.get(f.id); return s == null ? 1 : easeIO(clamp(t * end - s, 0, 1)); };
}
function packPrims(L, fold) {
  const M = L.M, out = [];
  if (M.view === 'fold' || M.view === 'flat') {
    const W = new Map(), faces = L.faces, stage = foldStages(L);
    const world = f => {
      if (W.has(f.id)) return W.get(f.id);
      const p = faces.find(q => q.id === f.parent); let m = M3I;
      const ang = L.p?.angles?.[f.id] ?? f.angle;
      if (p && f.hinge) { const a = ang * stage(f)(fold) * Math.PI / 180, [ax, ay] = f.hinge.a, [bx, by] = f.hinge.b, l = Math.hypot(bx - ax, by - ay) || 1, mid = polyOf(f).reduce((s, [x, y], i, A) => [s[0] + x / A.length, s[1] + y / A.length], [0, 0]);
        let ux = (bx - ax) / l, uy = (by - ay) / l; if (ux * (mid[1] - ay) - uy * (mid[0] - ax) > 0) { ux = -ux; uy = -uy; } // le pan part vers l'arrière, l'impression reste dehors
        const c = Math.cos(a), s = Math.sin(a), k = 1 - c, R0 = [c + ux * ux * k, ux * uy * k, uy * s, 0, ux * uy * k, c + uy * uy * k, -ux * s, 0, -uy * s, ux * s, c, 0];
        m = m3(world(p), m3(tr(ax, ay), m3(R0, tr(-ax, -ay)))); }
      else if (p) { const h = hingeOf(f, faces), a = ang * stage(f)(fold) * Math.PI / 180, sgn = f.side === 'above' || f.side === 'right' ? 1 : -1;
        const R = h.axis === 'x' ? m3(tr(0, h.at), m3(rX(sgn * a), tr(0, -h.at))) : m3(tr(h.at, 0), m3(rY(sgn * a), tr(-h.at, 0))); m = m3(world(p), R); }
      W.set(f.id, m); return m;
    };
    for (const f of faces) { const m = world(f); out.push({ poly: polyOf(f.radius ? { ...f, poly: roundPoly(f) } : f), o: m3p(m, [0, 0, 0]), ux: m3v(m, [1, 0, 0]), uy: m3v(m, [0, 1, 0]), face: f }); }
    return out;
  }
  // étiquette enroulée sur son contenant (axe vertical, avant vers +z)
  const lab = L.faces[0], R = lab.w / Math.PI / 2, H = lab.h, N = 72, over = L.faces[1];
  const Lw = lab.w + (over ? over.w : 0), seg = Lw / Math.ceil(Lw / (lab.w / N));
  for (let x = 0; x < Lw - 1e-6; x += seg) {
    const x1 = Math.min(Lw, x + seg), r = R + (x >= lab.w ? .25 : .12), ph = v => v / lab.w * Math.PI * 2 - Math.PI;
    const A = [r * Math.sin(ph(x)), 0, r * Math.cos(ph(x))], B = [r * Math.sin(ph(x1)), 0, r * Math.cos(ph(x1))];
    const ux = V3.k(V3.sub(B, A), 1 / (x1 - x)), o = V3.sub(A, V3.k(ux, x));
    out.push({ poly: [[x, 0], [x1, 0], [x1, H], [x, H]], o, ux, uy: [0, 1, 0], strip: true });
  }
  // le contenant : anneaux (rayon, hauteur) du haut vers le bas, en mm, l'étiquette allant de 0 à H
  const v = M.view, Rc = R - .05, rings = v === 'bottle' ? [[0, -H * .95], [Rc * .32, -H * .95], [Rc * .32, -H * .62], [Rc * .38, -H * .58], [Rc * .4, -H * .5], [Rc * .92, -H * .2], [Rc, -H * .08], [Rc, H * 1.06], [Rc * .96, H * 1.12], [0, H * 1.12]]
    : v === 'jar' ? [[0, -H * .34], [Rc * 1.03, -H * .34], [Rc * 1.03, -H * .1], [Rc, -H * .06], [Rc, H * 1.08], [Rc * .97, H * 1.13], [0, H * 1.13]]
    : [[0, -H * .1], [Rc * .82, -H * .1], [Rc * .85, -H * .06], [Rc, -H * .01], [Rc, H * 1.01], [Rc * .86, H * 1.07], [0, H * 1.07]];
  const color = v === 'bottle' ? [86, 128, 104, .55] : v === 'jar' ? [235, 236, 232, .92] : [196, 202, 208, 1];
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < 40; j++) {
    const a0 = j / 40 * Math.PI * 2, a1 = (j + 1) / 40 * Math.PI * 2, [r0, y0] = rings[i], [r1, y1] = rings[i + 1];
    const pt = (r, y, a) => [r * Math.sin(a), y, r * Math.cos(a)];
    const pts = [pt(r0, y0, a0), pt(r0, y0, a1), pt(r1, y1, a1), pt(r1, y1, a0)];
    out.push({ pts: r0 < 1e-6 ? [pts[0], pts[2], pts[3]] : r1 < 1e-6 ? [pts[0], pts[1], pts[2]] : pts, color, metal: v === 'can' });
  }
  return out;
}
const roundPoly = f => { const r = Math.min(f.radius, f.w / 2, f.h / 2), o = []; if (!r) return rectPoly(f);
  for (const [cx, cy, a0] of [[f.x + f.w - r, f.y + r, -90], [f.x + f.w - r, f.y + f.h - r, 0], [f.x + r, f.y + f.h - r, 90], [f.x + r, f.y + r, 180]]) for (let i = 0; i <= 8; i++) { const a = (a0 + i * 90 / 8) * Math.PI / 180; o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return o; };

// La texture : le design du plan de travail, sans le gabarit, en mm du gabarit
const packTexKey = () => hist.cur + '|' + JSON.stringify(curPack()) + '|' + (packBoard()?.bg || '');
function packTexture(L) {
  const b = packBoard(), key = packTexKey();
  if (PK.tex && PK.texKey === key) return PK.tex;
  const s = Math.min(6, 1800 / Math.max(L.w, L.h)), c = PK.tex?.c || document.createElement('canvas'); c.width = Math.ceil(L.w * s); c.height = Math.ceil(L.h * s); // assez fin pour l'aperçu, sans ralentir
  const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
  const o = packOrigin(), k = s / PMM;
  if (b.bg && col(b.bg).toUpperCase() !== '#FFFFFF') { x.fillStyle = col(b.bg); x.fillRect(0, 0, c.width, c.height); }
  drawDoc(x, [k, 0, 0, k, -o.x * k, -o.y * k], { bg: false, nodes: designNodes() }); // seulement ce qui est sur le plan du packaging
  PK.tex = { c, s }; PK.texKey = key; return PK.tex;
}
// ---------- Export pour Blender : un fichier .glb (glTF binaire), que Blender ouvre d'office (Fichier › Importer › glTF 2.0) ----------
// La boîte dans l'état de l'aperçu 3D (pliée comme le curseur « Plier »), chaque pan avec son morceau du dessin en texture,
// le contenant (bouteille, pot, canette) en couleur unie. Unités : mètres, l'axe Y vers le haut.
function triPoly(poly) { // polygone simple (même creux) en triangles, par oreilles
  const P2 = poly.slice(); if (P2.length > 3 && Math.hypot(P2[0][0] - P2.at(-1)[0], P2[0][1] - P2.at(-1)[1]) < 1e-9) P2.pop();
  const n = P2.length; if (n < 3) return { pts: P2, tris: [] };
  let idx = [...Array(n).keys()]; const area = P2.reduce((a, [x, y], i) => { const [x2, y2] = P2[(i + 1) % n]; return a + x * y2 - x2 * y; }, 0); if (area < 0) idx.reverse();
  const tris = [], cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  while (idx.length > 3) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cr(P2[a], P2[b], P2[c]) <= 1e-12) continue;
      if (idx.some(j => j !== a && j !== b && j !== c && cr(P2[a], P2[b], P2[j]) >= 0 && cr(P2[b], P2[c], P2[j]) >= 0 && cr(P2[c], P2[a], P2[j]) >= 0)) continue;
      tris.push([a, b, c]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) { for (let i = 1; i < idx.length - 1; i++) tris.push([idx[0], idx[i], idx[i + 1]]); idx = []; break; } // forme trop tordue : en éventail
  }
  if (idx.length === 3) tris.push(idx); return { pts: P2, tris };
}
async function packExportGlb(p = curPack()) {
  if (!p) return toast('Choisis d’abord un packaging');
  const L = packLayout(p), fold = L.M.view === 'fold' ? PK.fold : 0, prims = packPrims(L, fold);
  // la texture : le dessin du packaging, assez fin pour l'impression à l'écran (4096 px au plus)
  const sc = Math.min(12, 4096 / Math.max(L.w, L.h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(L.w * sc)); c.height = Math.max(1, Math.ceil(L.h * sc));
  const x = c.getContext('2d'), o = packOrigin(p), k = sc / PMM, b = packBoard(p);
  x.fillStyle = b?.bg ? col(b.bg) : '#FFFFFF'; x.fillRect(0, 0, c.width, c.height);
  drawDoc(x, [k, 0, 0, k, -o.x * k, -o.y * k], { bg: false, nodes: designNodes(p) });
  const png = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer());
  const P3 = q => [q[0] / 1000, -q[1] / 1000, -q[2] / 1000]; // mm → m ; y vers le haut (un demi-tour autour de X, sans miroir)
  const tex = { pos: [], uv: [], ind: [] }, flat = new Map(); // flat : couleur → { pos, ind }
  for (const q of prims) {
    if (q.pts) { const key = q.color.join(','), g = flat.get(key) || { color: q.color, metal: q.metal, pos: [], ind: [] }; flat.set(key, g); const b0 = g.pos.length / 3;
      q.pts.forEach(pt => g.pos.push(...P3(pt))); for (let i = 1; i < q.pts.length - 1; i++) g.ind.push(b0, b0 + i, b0 + i + 1); continue; }
    const { pts, tris } = triPoly(q.poly), b0 = tex.pos.length / 3;
    for (const [u, v] of pts) { tex.pos.push(...P3(V3.add(q.o, V3.add(V3.k(q.ux, u), V3.k(q.uy, v))))); tex.uv.push(u * sc / c.width, v * sc / c.height); }
    tris.forEach(t => tex.ind.push(b0 + t[0], b0 + t[1], b0 + t[2]));
  }
  // assemblage glTF binaire
  const chunks = [], views = [], accs = []; let off = 0;
  const addView = (bytes, target) => { const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); off += pad; } views.push({ buffer: 0, byteOffset: off, byteLength: bytes.byteLength, ...(target ? { target } : {}) }); chunks.push(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)); off += bytes.byteLength; return views.length - 1; };
  const addAcc = (arr, type, comp, target) => { const n = type === 'VEC3' ? 3 : type === 'VEC2' ? 2 : 1, data = comp === 5125 ? new Uint32Array(arr) : new Float32Array(arr), a = { bufferView: addView(data, target), componentType: comp, count: arr.length / n, type };
    if (type === 'VEC3') { a.min = [0, 1, 2].map(i => Math.min(...arr.filter((_, j) => j % 3 === i))); a.max = [0, 1, 2].map(i => Math.max(...arr.filter((_, j) => j % 3 === i))); }
    accs.push(a); return accs.length - 1; };
  const materials = [], prs = [];
  if (tex.ind.length) { materials.push({ name: 'Impression', doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: PK.finish === 'brillant' ? .35 : .8 } });
    prs.push({ attributes: { POSITION: addAcc(tex.pos, 'VEC3', 5126, 34962), TEXCOORD_0: addAcc(tex.uv, 'VEC2', 5126, 34962) }, indices: addAcc(tex.ind, 'SCALAR', 5125, 34963), material: 0 }); }
  for (const g of flat.values()) { const [r, gg, bb, a] = g.color, lin = v => (v / 255) ** 2.2; materials.push({ name: 'Contenant', doubleSided: true, ...(a < 1 ? { alphaMode: 'BLEND' } : {}), pbrMetallicRoughness: { baseColorFactor: [lin(r), lin(gg), lin(bb), a], metallicFactor: g.metal ? .9 : 0, roughnessFactor: g.metal ? .3 : .5 } });
    prs.push({ attributes: { POSITION: addAcc(g.pos, 'VEC3', 5126, 34962) }, indices: addAcc(g.ind, 'SCALAR', 5125, 34963), material: materials.length - 1 }); }
  const imgView = addView(png);
  const name = packName(p), json = { asset: { version: '2.0', generator: 'Tangente' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, mesh: 0 }], meshes: [{ name, primitives: prs }],
    materials, accessors: accs, bufferViews: views, buffers: [{ byteLength: off }], images: [{ bufferView: imgView, mimeType: 'image/png', name: 'Dessin' }], textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987 }] };
  if (!tex.ind.length) { delete json.textures; delete json.samplers; }
  const J = new TextEncoder().encode(JSON.stringify(json)), jl = Math.ceil(J.length / 4) * 4, bl = Math.ceil(off / 4) * 4, out = new Uint8Array(12 + 8 + jl + 8 + bl), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true); out.set(J, 20); out.fill(0x20, 20 + J.length, 20 + jl);
  dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004E4942, true); let at = 28 + jl; for (const ch of chunks) { out.set(ch, at); at += ch.byteLength; }
  download(new Blob([out], { type: 'model/gltf-binary' }), `${name.replace(/[\\/:*?"<>|]+/g, '-')}.glb`);
  toast('Exporté pour Blender : dans Blender, Fichier › Importer › glTF 2.0 (.glb)');
}
const PAPER = { mat: '#F4F2EC', brillant: '#F7F6F2', kraft: '#B9905F', blanc: '#FAFAF7' };
function render3D(cv, { transparent = false } = {}) {
  const cp = curPack(), L = cp && packLayout(cp); const x = cv.getContext('2d'), Wc = cv.width, Hc = cv.height; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, Wc, Hc);
  if (!transparent) { const g = x.createRadialGradient(Wc / 2, Hc * .45, 0, Wc / 2, Hc / 2, Math.max(Wc, Hc) * .7); g.addColorStop(0, '#F3F5F7'); g.addColorStop(1, '#D8DEE4'); x.fillStyle = g; x.fillRect(0, 0, Wc, Hc); }
  if (!L) return;
  const tex = packTexture(L), fold = L.M.view === 'fold' ? PK.fold : 0, prims = packPrims(L, fold);
  // centre et taille
  const pts = []; prims.forEach(q => { if (q.pts) pts.push(...q.pts); else q.poly.forEach(([u, v]) => pts.push(V3.add(q.o, V3.add(V3.k(q.ux, u), V3.k(q.uy, v))))); });
  const lo = [0, 1, 2].map(i => Math.min(...pts.map(p => p[i]))), hi = [0, 1, 2].map(i => Math.max(...pts.map(p => p[i]))), c = V3.k(V3.add(lo, hi), .5);
  const kp = L.M.up ? easeIO(clamp(fold * 7, 0, 1)) : 0, pre = kp ? m3(rY(Math.PI * kp), rX(-Math.PI / 2 * kp)) : M3I; // la boîte postale se redresse peu à peu : le fond en bas, l'avant vers nous
  const view = m3(rX(PK.pitch * Math.PI / 180), m3(rY(PK.yaw * Math.PI / 180), m3(pre, tr(-c[0], -c[1], -c[2]))));
  const rad = Math.max(...pts.map(p => Math.hypot(...V3.sub(p, c)))) || 1, sc = Math.min(Wc, Hc) * .42 / rad * PK.zoom;
  const scr = p => { const q = m3p(view, p); return [Wc / 2 + q[0] * sc, Hc / 2 + q[1] * sc, q[2]]; };
  const light = V3.norm([-.35, -.55, .75]), paper = PAPER[PK.finish] || PAPER.mat;
  const list = prims.map(q => {
    if (q.pts) { const s = q.pts.map(scr), c3 = V3.k(q.pts.reduce((a, p) => V3.add(a, p), [0, 0, 0]), 1 / q.pts.length);
      let n = V3.norm(m3v(view, V3.cross(V3.sub(q.pts[1], q.pts[0]), V3.sub(q.pts[q.pts.length - 1], q.pts[0]))));
      const out = m3v(view, [c3[0], 0, c3[2]]); if (V3.dot(n, out) < 0 && Math.hypot(c3[0], c3[2]) > 1e-3) n = V3.k(n, -1); // la normale vers l'extérieur du contenant
      return { q, s, z: s.reduce((a, p) => a + p[2], 0) / s.length, n }; }
    const s0 = scr(q.o), sx = scr(V3.add(q.o, q.ux)), sy = scr(V3.add(q.o, q.uy)), n = V3.norm(m3v(view, V3.cross(q.ux, q.uy)));
    const cz = q.poly.reduce((a, [u, v]) => a + scr(V3.add(q.o, V3.add(V3.k(q.ux, u), V3.k(q.uy, v))))[2], 0) / q.poly.length;
    return { q, a: [sx[0] - s0[0], sx[1] - s0[1], sy[0] - s0[0], sy[1] - s0[1], s0[0], s0[1]], z: cz, n, outer: q.face ? q.face.design && !q.face.inner : true };
  });
  // étiquette enroulée : ce qui est de dos d'abord, puis le verre de face, puis l'étiquette de face (elle est posée sur le verre)
  const rank = it => L.M.wrap ? (it.n[2] < 0 ? 0 : it.s ? 1 : 2) : fold > .999 ? (it.outer ? 1 : 0) : 0; // boîte fermée : les rabats intérieurs d'abord
  list.sort((a, b) => rank(a) - rank(b) || a.z - b.z);
  // ombre au sol
  if (!transparent) { const ys = pts.map(p => scr(p)[1]), xs = pts.map(p => scr(p)[0]), y = Math.max(...ys), w = (Math.max(...xs) - Math.min(...xs)) / 2;
    x.save(); x.fillStyle = 'rgba(20,32,43,.18)'; x.filter = `blur(${Math.round(Math.min(Wc, Hc) * .025)}px)`; x.beginPath(); x.ellipse((Math.max(...xs) + Math.min(...xs)) / 2, y + Hc * .01, w * .85, Math.max(6, w * .1), 0, 0, 7); x.fill(); x.restore(); }
  for (const it of list) {
    const front = it.n[2] >= 0, n = front ? it.n : V3.k(it.n, -1), sh = .58 + .42 * Math.max(0, V3.dot(n, light));
    if (it.s) { // contenant
      const [r, g, b, al] = it.q.color, spec = it.q.metal ? Math.pow(Math.max(0, n[0] * .3 + n[2] * .95), 14) * .7 : Math.pow(Math.max(0, V3.dot(n, V3.norm(V3.add(light, [0, 0, 1])))), 30) * .5;
      x.setTransform(1, 0, 0, 1, 0, 0); x.beginPath(); it.s.forEach(([px, py], i) => i ? x.lineTo(px, py) : x.moveTo(px, py)); x.closePath();
      x.fillStyle = `rgba(${Math.min(255, r * sh + 255 * spec)},${Math.min(255, g * sh + 255 * spec)},${Math.min(255, b * sh + 255 * spec)},${al})`; x.fill(); x.strokeStyle = x.fillStyle; x.lineWidth = .6; x.stroke(); continue;
    }
    const [a, b, cc, d, e, f] = it.a; if (Math.abs(a * d - b * cc) < 1e-6) continue;
    x.save(); x.setTransform(a, b, cc, d, e, f);
    x.beginPath(); it.q.poly.forEach(([u, v], i) => i ? x.lineTo(u, v) : x.moveTo(u, v)); x.closePath();
    x.fillStyle = front ? paper : (PK.finish === 'kraft' ? '#A88354' : '#E9E6DE'); x.fill();
    if (front) { x.save();
      if (it.q.strip) { const e = .8 / (Math.hypot(a, b) || 1), [[u0, v0], [u1], , [, v1]] = it.q.poly; x.beginPath(); x.rect(u0 - e, v0, u1 - u0 + 2 * e, v1 - v0); } // chaque bande déborde d'un pixel : pas de jour entre elles
      x.clip(); if (PK.finish === 'kraft') x.globalCompositeOperation = 'multiply'; x.drawImage(tex.c, 0, 0, tex.c.width, tex.c.height, 0, 0, tex.c.width / tex.s, tex.c.height / tex.s); x.restore();
      if (it.q.strip) { x.beginPath(); it.q.poly.forEach(([u, v], i) => i ? x.lineTo(u, v) : x.moveTo(u, v)); x.closePath(); } }
    x.fillStyle = `rgba(10,18,26,${(1 - sh) * .85})`; x.fill();
    if (front && PK.finish === 'brillant') { const sp = Math.pow(Math.max(0, V3.dot(n, V3.norm(V3.add(light, [0, 0, 1])))), 24); if (sp > .02) { x.fillStyle = `rgba(255,255,255,${sp * .5})`; x.fill(); } }
    if (!it.q.strip) { x.lineWidth = 1 / Math.sqrt(Math.abs(a * d - b * cc)); x.strokeStyle = 'rgba(20,30,40,.25)'; x.stroke(); } x.restore();
  }
}

// ---------- Interface ----------
let pkRoot = null, pkView = null, pkCanvas = null, pkRaf = 0;
function packToggle(on) {
  PK.on = on; document.body.classList.toggle('mode-pack', on);
  const [bS, , bP] = document.querySelectorAll('.bascule button'); bS?.setAttribute('aria-pressed', String(!on)); bP?.setAttribute('aria-pressed', String(on));
  try { localStorage.setItem('tangente-mode', on ? 'packaging' : ''); } catch { /* stockage indisponible */ }
  if (on) { packPanel(); if (curPack()) fitBox(packRect(), 60); }
  dispatchEvent(new Event('resize')); refresh(); packTick();
}
function pkRender() { if (!pkCanvas) return; const r = pkCanvas.getBoundingClientRect(), d = devicePixelRatio || 1, w = Math.round(r.width * d), h = Math.round(r.height * d); if (!w || !h) return;
  if (pkCanvas.width !== w || pkCanvas.height !== h) { pkCanvas.width = w; pkCanvas.height = h; } pkCanvas.dataset.k = ''; render3D(pkCanvas); }
// Fermer / ouvrir la boîte en animation (≈ 3 s), le curseur suit
function packPlay(to) {
  cancelAnimationFrame(PK.anim?.raf); const from = PK.fold, dur = (curPack()?.foldDur || 3.2) * 1000 * Math.abs(to - from); if (dur < 30) { PK.fold = to; pkRender(); return; }
  const t0 = performance.now(), a = PK.anim = { to };
  const step = now => { if (PK.anim !== a) return; const u = clamp((now - t0) / dur, 0, 1); PK.fold = from + (to - from) * u;
    const i = pkView?.querySelector('input[aria-label="Plier la boîte"]'); if (i) i.value = Math.round(PK.fold * 100);
    try { pkRender(); } catch (e) { console.warn(e); }
    if (u < 1) a.raf = requestAnimationFrame(step); else { PK.anim = null; packPanel(); } };
  a.raf = requestAnimationFrame(step); packPanel();
}
function packTick() { // l'aperçu suit le document
  cancelAnimationFrame(pkRaf); if (!PK.on) return;
  pkRaf = requestAnimationFrame(() => { setTimeout(packTick, 120); try { if (doc && pkCanvas && PK.open3d && curPack()) { const r = pkCanvas.getBoundingClientRect(), d = devicePixelRatio || 1, w = Math.round(r.width * d), h = Math.round(r.height * d);
    const key = [w, h, hist.cur, PK.yaw, PK.pitch, PK.zoom, PK.fold, PK.finish, JSON.stringify(curPack()), packBoard()?.bg].join();
    // le document a changé : on attend qu'il se stabilise un instant (frappe, glissé) avant de refaire la texture ; tourner la vue reste immédiat
    const docKey = [hist.cur, JSON.stringify(curPack()), packBoard()?.bg].join(), now = performance.now();
    if (docKey !== PK.docKey) { PK.docKey = docKey; PK.docT = now; }
    const settled = now - PK.docT > 250 || !PK.tex;
    if (w && h && key !== pkCanvas.dataset.k && (settled || PK.texKey === packTexKey())) { pkCanvas.width = w; pkCanvas.height = h; pkCanvas.dataset.k = key; render3D(pkCanvas); } } } catch (e) { console.warn('Aperçu 3D', e); } });
}
const pkSec = (title, ...c) => el('section', { class: 'pk-sec' }, el('h3', {}, title), ...c);
function packPanel() {
  if (!pkRoot) {
    pkRoot = el('aside', { id: 'pack', 'aria-label': 'Packaging' }); $('#scene').append(pkRoot);
    pkRoot.addEventListener('wheel', e => { e.stopPropagation(); }, { passive: true }); // la molette fait défiler le panneau, pas zoomer la toile derrière
    pkCanvas = el('canvas', { class: 'pk-3d', 'aria-label': 'Aperçu 3D du packaging (glisse pour tourner, molette pour zoomer)' });
    pkView = el('div', { class: 'pk-vue' }); $('#scene').append(pkView);
    let drag = null;
    pkCanvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, yaw: PK.yaw, pitch: PK.pitch }; pkCanvas.setPointerCapture(e.pointerId); });
    pkCanvas.addEventListener('pointermove', e => { if (!drag) return; PK.yaw = drag.yaw + (e.clientX - drag.x) * .5; PK.pitch = clamp(drag.pitch - (e.clientY - drag.y) * .5, -89, 89); });
    pkCanvas.addEventListener('pointerup', () => { drag = null; });
    pkView.addEventListener('wheel', e => { e.stopPropagation(); }, { passive: true }); // la molette sur l'aperçu 3D ne zoome pas la toile derrière
    pkCanvas.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); PK.zoom = clamp(PK.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), .3, 4); }, { passive: false });
    pkCanvas.addEventListener('dblclick', () => { PK.yaw = -32; PK.pitch = -20; PK.zoom = 1; });
  }
  if (pkRoot.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return; // pas pendant la saisie
  const p = curPack(), M = packModel(p);
  const choose = !p || PK.choose;
  pkRoot.replaceChildren(el('div', { class: 'pk-tete' }, el('h2', {}, 'Packaging'), p && !choose && el('span', { class: 'pk-modele' }, M.name),
    p && choose && el('button', { type: 'button', class: 'btn petit', style: 'margin-left:auto', onclick: () => { PK.choose = false; packPanel(); } }, 'Retour')),
    ...(choose ? [drawSec(), modelsSec(), makeSec()] : [drawSec(), listSec(p), dimsSec(p, M), M.view === 'fold' && foldSec(p), fondSec(p), codesSec(), checksSec(), exportSec(p)]));
  // fenêtre 3D
  pkView.hidden = !p || !PK.open3d || choose; pkView.classList.toggle('grand', PK.big);
  if (p) {
    const vb = (l, y, pi) => el('button', { type: 'button', class: 'btn petit', onclick: () => { PK.yaw = y; PK.pitch = pi; } }, l);
    pkView.replaceChildren(el('div', { class: 'pk-vue-tete' }, el('strong', {}, 'Aperçu 3D'), vb('Face', 0, 0), vb('Dos', 180, 0), vb('Côté', -90, 0), vb('Dessus', 0, -88), vb('3/4', -32, -20),
      el('span', { class: 'esp' }), el('button', { type: 'button', class: 'btn petit', onclick: () => { PK.big = !PK.big; packPanel(); } }, PK.big ? 'Réduire' : 'Agrandir'), ib('close', 'Fermer l’aperçu', () => { PK.open3d = false; packPanel(); })),
      pkCanvas,
      el('div', { class: 'pk-vue-pied' }, M.view === 'fold' && el('label', { class: 'curseur' }, el('span', {}, 'Plier'), (() => { const i = el('input', { type: 'range', min: 0, max: 100, value: Math.round(PK.fold * 100), 'aria-label': 'Plier la boîte' }); i.addEventListener('input', () => { if (PK.anim) { cancelAnimationFrame(PK.anim.raf); PK.anim = null; } PK.fold = i.value / 100; }); return i; })(), el('button', { type: 'button', class: 'btn petit pk-jouer', onclick: () => packPlay(PK.anim ? PK.anim.to ?? 1 : PK.fold > .5 ? 0 : 1) }, PK.anim ? '…' : PK.fold > .5 ? 'Ouvrir' : 'Fermer')),
        pick('Rendu', PK.finish, [['mat', 'Mat'], ['brillant', 'Brillant'], ['kraft', 'Kraft'], ['blanc', 'Carton blanc']], v => { PK.finish = v; })));
  }
}
function modelsSec() {
  const fams = ['Tous', 'Étiquettes', 'Boîtes', 'Mes modèles'], lib = myModels();
  const prev = id => { const L = packLayout({ model: id, d: Object.fromEntries(PACK_MODELS[id].dims.map(([k, , v]) => [k, v])) }), s = 100 / Math.max(L.w, L.h);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', `-4 -4 ${L.w * s + 8} ${L.h * s + 8}`); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = L.faces.map(f => `<polygon points="${polyOf(f.radius ? { ...f, poly: roundPoly(f) } : f).map(([x, y]) => `${x * s},${y * s}`).join(' ')}" class="${f.glue ? 'colle' : f.design ? 'face' : 'rabat'}"/>`).join(''); return svg; };
  return pkSec('Choisis un modèle',
    el('div', { class: 'seg pk-fam', role: 'group', 'aria-label': 'Familles' }, fams.map(f => el('button', { type: 'button', 'aria-pressed': String(PK.fam === f), onclick: () => { PK.fam = f; packPanel(); } }, f))),
    el('div', { class: 'pk-modeles' }, Object.entries(PACK_MODELS).filter(([, m]) => PK.fam === 'Tous' || m.fam === PK.fam).map(([id, m]) =>
      el('button', { type: 'button', class: 'pk-carte', onclick: () => packCreate(id) }, prev(id), el('span', {}, m.name))),
      (PK.fam === 'Tous' || PK.fam === 'Mes modèles') && lib.map(c => el('div', { class: 'pk-carte-perso' },
        el('button', { type: 'button', class: 'pk-carte', onclick: () => packCreateCustom(c) }, customPreview(c), el('span', {}, c.name)),
        ib('trash', `Supprimer le modèle « ${c.name} »`, () => { if (confirm(`Supprimer le modèle « ${c.name} » de Mes modèles ?`)) { saveMyModels(myModels().filter(q => q.id !== c.id)); packPanel(); } })))),
    PK.fam === 'Mes modèles' && !lib.length && el('p', { class: 'vide' }, 'Aucun modèle pour l’instant : crée-en un ci-dessous, ou importe un gabarit SVG.'),
    el('p', { class: 'vide' }, 'Le nouveau gabarit se place à côté des autres, sur le même plan de travail. Glisse son étiquette (au-dessus du gabarit) pour le déplacer.'));
}
function packCreate(id, keep) {
  if (typeof id === 'object') return packCreateCustom(id, keep);
  const M = PACK_MODELS[id], d0 = Object.fromEntries(M.dims.map(([k, , v]) => [k, v])), d1 = Object.fromEntries(M.dims.map(([k, , v]) => [k, keep?.d?.[k] ?? v])), d = packError(id, d1) ? d0 : d1; // les cotes gardées si elles vont au nouveau modèle
  const ok = packApply({ model: id, d, bleed: keep?.bleed ?? 3, safe: keep?.safe ?? 3, minPt: keep?.minPt ?? 6, board: keep?.board || curPack()?.board || null, id: keep?.id, x: keep?.x, y: keep?.y }, keep ? 'Changer de modèle' : 'Nouveau packaging : ' + M.name);
  if (ok) { PK.checks = null; if (curPack()) fitBox(packRect(), 60); packPanel(); }
}
function dimsSec(p, M) {
  const set = (k, v, top) => { const n = clone(p); if (top) n[k] = v; else n.d[k] = v; const err = packError(n.model, n.d); if (err) { toast(err); packPanel(); return; } packApply(n, 'Dimensions du packaging'); packPanel(); };
  const L = packLayout(p), info = M.wrap ? `Largeur de l’étiquette : π × ${fr(p.d.D)} + ${fr(p.d.O)} = ${fr(Math.PI * p.d.D + p.d.O)} mm` : `Gabarit à plat : ${fr(L.w)} × ${fr(L.h)} mm`;
  return pkSec('Dimensions (mm)',
    el('div', { class: 'grille' }, M.dims.map(([k, l]) => el('div', { class: 'large' }, num(l, p.d[k], v => set(k, v), { min: 0, max: 2000, step: 1, unit: ' mm', key: 'pk' + k }))),
      num('Fond perdu', p.bleed, v => set('bleed', clamp(v, 0, 20), true), { min: 0, max: 20, unit: ' mm', key: 'pkb' }), num('Sécurité', p.safe, v => set('safe', clamp(v, 0, 30), true), { min: 0, max: 30, unit: ' mm', key: 'pks', title: 'Zone de sécurité : distance du bord où garder textes et logos' })),
    el('p', { class: 'vide pk-info' }, info),
    el('label', { class: 'case' }, el('input', { type: 'checkbox', checked: !p.noTags, onchange: q => set('noTags', !q.target.checked, true) }), 'Afficher le nom et les dimensions des faces'),
    el('div', { class: 'rangee' }, el('button', { type: 'button', class: 'btn', onclick: ev => { const a = ev.currentTarget, d = el('div', { class: 'pop menu', role: 'menu' }, [...Object.entries(PACK_MODELS), ...myModels().map(c => [c, c])].map(([id, m]) => el('button', { type: 'button', role: 'menuitem', onclick: () => { closePops(); packCreate(id, p); } }, m.name))); closePops(); document.body.append(d); placePop(d, a.getBoundingClientRect()); d.querySelector('button').focus(); } }, 'Changer de modèle'),
      el('button', { type: 'button', class: 'btn', onclick: () => { PK.choose = true; packPanel(); } }, 'Nouveau packaging'),
      !PK.open3d && el('button', { type: 'button', class: 'btn', onclick: () => { PK.open3d = true; packPanel(); } }, 'Voir en 3D'),
      el('button', { type: 'button', class: 'btn', title: 'Un fichier .glb (glTF) : la boîte en 3D avec son dessin, pliée comme dans l’aperçu. Dans Blender : Fichier › Importer › glTF 2.0', onclick: () => packExportGlb(p) }, 'Exporter pour Blender')),
    M.custom && el('p', { class: 'vide' }, M.view === 'fold' ? 'Modèle perso : ses pans sont trouvés le long des plis et se plient dans l’aperçu 3D. Pour changer sa taille ou sa forme, modifie le dessin d’origine et recrée le modèle.' : 'Modèle perso : pour changer sa taille ou sa forme, modifie le dessin d’origine et recrée le modèle. Aucun pli ne sépare la découpe en pans : l’aperçu le montre à plat.'),
    el('div', { class: 'pk-legende' }, [['cut', 'Coupe'], ['fold', 'Pli'], ['glue', 'Colle'], ['bleed', 'Fond perdu'], ['safe', 'Sécurité']].map(([k, l]) => el('span', {}, el('i', { style: `background:${PK_COL[k]}` }), l))));
}
const fr = v => round(v, 1).toString().replace('.', ',');

// ---------- Modèles perso ----------
const MY_KEY = 'tangente-modeles-packaging';
const myModels = () => { try { return JSON.parse(localStorage.getItem(MY_KEY) || '[]'); } catch { return []; } };
const saveMyModels = l => { try { localStorage.setItem(MY_KEY, JSON.stringify(l)); } catch { toast('Impossible d’enregistrer : le stockage du navigateur est plein.'); } };
function customPreview(c) {
  const s = 100 / Math.max(c.w, c.h, 1), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), k = [s, 0, 0, s, 0, 0];
  svg.setAttribute('viewBox', `-4 -4 ${c.w * s + 8} ${c.h * s + 8}`); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<path class="face" fill-rule="evenodd" d="${toSvgD(mapSubs(c.cut, k), 1)}"/>${c.glue.map(g => `<path class="colle" d="${toSvgD(mapSubs(g, k), 1)}"/>`).join('')}${c.fold.length ? `<path class="pli" d="${toSvgD(mapSubs(c.fold, k), 1)}"/>` : ''}`;
  return svg;
}
function packCreateCustom(c, keep) {
  const ok = packApply({ model: 'custom', custom: clone(c), d: {}, bleed: keep?.bleed ?? 3, safe: keep?.safe ?? 3, minPt: keep?.minPt ?? 6, board: keep?.board || curPack()?.board || null, id: keep?.id, x: keep?.x, y: keep?.y }, keep ? 'Changer de modèle' : 'Nouveau packaging : ' + c.name);
  if (ok) { PK.checks = null; PK.choose = false; if (curPack()) fitBox(packRect(), 60); packPanel(); }
}
// Le rôle d'un trait du gabarit : donné à la main (n.packRole), sinon deviné comme le font les imprimeurs
const ROLES = { cut: 'Coupe', fold: 'Pli', glue: 'Colle', skip: 'Ignorer' };
function guessRole(n, names = '') {
  const t = (names + ' ' + (n.name || '')).toLowerCase();
  if (/perdu|bleed|s[ée]curit|safe|marge|cote|dimension|texte|text/.test(t)) return 'skip';
  if (/colle|glue|adh[ée]si/.test(t)) return 'glue';
  if (/pli|fold|crease|rain|score/.test(t)) return 'fold';
  if (/coupe|cut|d[ée]coupe|die|trim/.test(t)) return 'cut';
  const st = (n.strokes || []).find(isOn), fl = (n.fills || []).find(isOn);
  if (st?.dash?.length) return 'fold';
  if (!st && fl) return 'glue';
  return 'cut';
}
const roleOf = n => n.packRole || guessRole(n);
const pathLeaves = list => list.flatMap(n => n.hidden ? [] : n.type === 'group' ? pathLeaves(n.children) : n.type === 'path' || n.type === 'shape' ? [n] : []);
// Relie les bouts de traits de coupe ouverts (fréquent dans les gabarits importés) en contours fermés
function joinOpen(subs, tol) {
  const open = subs.filter(q => !q.closed && q.pts.length > 1).map(q => ({ closed: false, pts: q.pts.map(p => ({ ...p })) })), done = subs.filter(q => q.closed);
  const rev = q => { q.pts.reverse(); q.pts.forEach(p => { [p.ix, p.iy, p.ox, p.oy] = [p.ox, p.oy, p.ix, p.iy]; }); };
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= tol;
  const append = (c, q) => { const a = c.pts.at(-1), b = q.pts.shift(); a.ox = b.ox; a.oy = b.oy; c.pts.push(...q.pts); }; // le point commun n'est gardé qu'une fois
  const prepend = (c, q) => { const a = c.pts[0], b = q.pts.pop(); a.ix = b.ix; a.iy = b.iy; c.pts.unshift(...q.pts); };
  while (open.length) {
    const c = open.shift();
    for (let grown = true; grown;) {
      grown = false;
      if (c.pts.length > 2 && near(c.pts[0], c.pts.at(-1))) { const e = c.pts.pop(); c.pts[0].ix = e.ix; c.pts[0].iy = e.iy; c.closed = true; break; }
      for (let i = 0; i < open.length; i++) {
        const q = open[i], A = c.pts[0], Z = c.pts.at(-1);
        if (near(Z, q.pts[0])) append(c, q); else if (near(Z, q.pts.at(-1))) { rev(q); append(c, q); }
        else if (near(A, q.pts.at(-1))) prepend(c, q); else if (near(A, q.pts[0])) { rev(q); prepend(c, q); }
        else continue;
        open.splice(i, 1); grown = true; break;
      }
    }
    done.push(c);
  }
  return done;
}
// Fabrique un modèle depuis des traits du document (coordonnées du document) : { model } ou { error }
function modelFromNodes(nodes, name, names = new Map()) {
  const by = { cut: [], fold: [], glue: [] };
  for (const n of pathLeaves(nodes)) { const r = n.packRole || guessRole(n, names.get(n.id) || ''); if (by[r]) by[r].push(...geom(n).map(q => ({ closed: q.closed, pts: q.pts.map(p => ({ ...p })) }))); }
  if (!by.cut.length) return { error: 'Aucun trait de coupe : marque le contour comme « Coupe ».' };
  const joined = joinOpen(by.cut, PMM * .5), loops = joined.filter(q => q.closed && q.pts.length > 2), loose = joined.filter(q => !q.closed);
  if (!loops.length) return { error: 'La coupe n’est pas fermée : son contour doit faire le tour complet de la forme.' };
  // pair-impair : une forme dans une autre fait un trou (une fenêtre) ; l'intersection avec le grand contour remet les sens de tracé d'aplomb
  const outer = loops.reduce((m, q) => { const b = subsBounds([q]); return b.w * b.h > m.a ? { q, a: b.w * b.h } : m; }, { a: -1 }).q;
  const cut = loops.length > 1 ? boolSubs([{ subs: loops, rule: 'evenodd' }, { subs: [outer], rule: 'nonzero' }], 'intersect') : loops;
  const b = subsBounds(cut), M = [1 / PMM, 0, 0, 1 / PMM, -b.x / PMM, -b.y / PMM];
  const glue = by.glue.filter(q => q.closed).map(q => mapSubs([q], M));
  const model = { id: uid(), name: name || 'Mon modèle', w: b.w / PMM, h: b.h / PMM, cut: mapSubs(cut, M), fold: mapSubs([...by.fold, ...loose], M), glue };
  if (model.w < 5 || model.h < 5) return { error: 'Le gabarit fait moins de 5 mm : vérifie l’échelle du dessin.' };
  return { model, loose: loose.length };
}
function saveAndUse(res) {
  if (res.error) { toast(res.error); return; }
  saveMyModels([...myModels(), res.model]); PK.fam = 'Mes modèles';
  packCreateCustom(res.model);
  toast(`Modèle « ${res.model.name} » créé (${fr(res.model.w)} × ${fr(res.model.h)} mm) et rangé dans Mes modèles.` + (res.loose ? ` ${res.loose} trait${res.loose > 1 ? 's' : ''} de coupe non fermé${res.loose > 1 ? 's' : ''} gardé${res.loose > 1 ? 's' : ''} comme pli : vérifie le gabarit.` : ''));
}
// Importer un gabarit SVG (Illustrator, Inkscape, imprimeur…) : unités en mm respectées
function importDieline(txt, fileName) {
  const root = paper.project.importSVG(txt, { insert: false, expandShapes: true, applyMatrix: true }); if (!root) { toast('Ce fichier SVG ne se lit pas.'); return; }
  // la lecture du SVG convertit déjà les mm, cm, pt… du fichier en unités du document (96 par pouce)
  const nodes = [], names = new Map(), hex = c => rgbHex([c.red * 255, c.green * 255, c.blue * 255]);
  const walk = (it, trail) => {
    const t = trail + ' ' + (it.name || '');
    if (it.clipMask) return; // le cadre du fichier, pas un trait du gabarit
    if (it instanceof paper.Path || it instanceof paper.CompoundPath) {
      const subs = fromPaper(it); if (!subs.length) return;
      const n = mkPath(subs, it.fillColor && it.fillColor.alpha !== 0 ? [{ type: 'solid', color: hex(it.fillColor.convert('rgb')), opacity: 1, on: true }] : [],
        it.strokeColor && it.strokeWidth ? [{ ...clone(S.stroke), color: hex(it.strokeColor.convert('rgb')), dash: it.dashArray?.length ? [...it.dashArray] : [] }] : [], it.name || 'Trait');
      nodes.push(n); names.set(n.id, t); return;
    }
    (it.children || []).forEach(c => walk(c, t));
  };
  walk(root, '');
  if (!nodes.length) { toast('Aucun trait dans ce fichier.'); return; }
  saveAndUse(modelFromNodes(nodes, fileName.replace(/\.svg$/i, ''), names));
}
// ---------- Un packaging depuis un dessin : on dessine le contour (et ses plis en pointillés), un clic, c'est fait ----------
function packFromDrawing() {
  const ns = sels().filter(n => !isGabarit(n) && !n.packId); if (!ns.length) { toast('Dessine le contour de ta boîte ou de ton étiquette, sélectionne-le, puis clique encore.'); return; }
  let res = modelFromNodes(ns, '');
  if (res.error) { // rien de reconnu comme coupe (une forme pleine, par exemple) : la plus grande forme fermée est le contour
    const leaves = pathLeaves(ns).filter(n => geom(n).some(q => q.closed)), big = leaves.reduce((m, n) => { const b = bounds(n); return b && b.w * b.h > m.a ? { n, a: b.w * b.h } : m; }, { a: -1 }).n;
    if (big) { const cp = clone(ns), mark = l => l.forEach(n => { if (n.id === big.id) n.packRole = 'cut'; if (n.children) mark(n.children); }); mark(cp); res = modelFromNodes(cp, ''); } }
  if (res.error) { toast(res.error); return; }
  const n = packs().length + 1, name = 'Mon packaging ' + n; res.model.name = name;
  const cut = unionBox(pathLeaves(ns).filter(z => (z.packRole || guessRole(z)) === 'cut' || geom(z).some(q => q.closed)).map(bounds).filter(Boolean)) || unionBox(ns.map(bounds));
  const bleed = 3, pad = (bleed + 6) * PMM, cx = cut.x + cut.w / 2, cy = cut.y + cut.h / 2;
  const board = doc.boards.find(b => b.pack && cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h);
  // le dessin devient le gabarit : ses traits sont retirés (Ctrl+Z les rend)
  ns.forEach(z => locate(z.id) && replaceNode(z.id)); prune(); S.sel.clear();
  const ok = packApply({ model: 'custom', custom: res.model, d: {}, bleed, safe: 3, minPt: 6, board: board?.id || null, x: Math.round(cut.x - pad), y: Math.round(cut.y - pad) }, 'Packaging depuis le dessin');
  if (!ok) return; PK.checks = null; PK.choose = false; packPanel(); refresh();
  toast(`${name} : ${fr(res.model.w)} × ${fr(res.model.h)} mm` + (res.model.fold.length ? ', avec ses plis' : '') + '. Tu peux dessiner dessus.');
}
// Marquer les cotes : de vraies lignes de cote (en mm) ajoutées au dessin, pour la sélection
function packMarkDims() {
  const ns = selected().filter(n => !isGabarit(n)); if (!ns.length) { toast('Sélectionne un objet pour marquer ses cotes.'); return; }
  const q = unionBox(ns.map(bounds).filter(Boolean)); if (!q) return;
  const C = '#3A57C8', st = [{ type: 'solid', color: C, opacity: 1, on: true, width: .25 * PMM }], g = 5 * PMM, tk = 1.5 * PMM, sz = 3 * PMM, out = [];
  const mm = v => fr(v / PMM) + ' mm';
  const cote = (a, b, t) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l * tk, ny = dx / l * tk;
    out.push(mkPath([{ closed: false, pts: [P(a.x, a.y), P(b.x, b.y)] }, { closed: false, pts: [P(a.x - nx, a.y - ny), P(a.x + nx, a.y + ny)] }, { closed: false, pts: [P(b.x - nx, b.y - ny), P(b.x + nx, b.y + ny)] }], [], clone(st), 'Ligne de cote'));
    const tx = mkText(0, 0, t, { size: sz, font: 'Plex Cond', weight: 600, fills: [{ type: 'solid', color: C, opacity: 1, on: true }], name: 'Cote ' + t }), tb = bounds(tx);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, vert = Math.abs(dx) < Math.abs(dy);
    const px = vert ? mx + tk * 1.5 : mx - tb.w / 2, py = vert ? my - tb.h / 2 : my - tk * 1.5 - tb.h;
    transform(tx, mTrans(px - tb.x, py - tb.y)); out.push(tx); };
  const n0 = ns.length === 1 && ns[0].type === 'path' ? geom(ns[0]) : null, ln = n0 && n0.length === 1 && !n0[0].closed && n0[0].pts.length === 2 ? n0[0].pts : null;
  if (ln) { const [a, b] = ln, dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, ox = dy / l * g, oy = -dx / l * g; cote({ x: a.x + ox, y: a.y + oy }, { x: b.x + ox, y: b.y + oy }, mm(l)); }
  else { if (q.w > .01) cote({ x: q.x, y: q.y - g }, { x: q.x + q.w, y: q.y - g }, mm(q.w)); if (q.h > .01) cote({ x: q.x + q.w + g, y: q.y }, { x: q.x + q.w + g, y: q.y + q.h }, mm(q.h)); }
  const grp = mkGroup(out, 'Cotes'); addNode(grp); S.sel = new Set([grp.id]); commit('Marquer les cotes'); renderUI(); refresh();
}
function drawSec() {
  const ns = sels().filter(n => !isGabarit(n));
  return pkSec('Depuis mon dessin',
    el('p', { class: 'vide' }, 'Dessine le contour (rectangle, forme, tracé) à la taille voulue. Les traits en pointillés deviennent des plis. Sélectionne, puis :'),
    el('div', { class: 'rangee' }, el('button', { type: 'button', class: 'btn plein', disabled: !ns.length, onclick: packFromDrawing }, 'Faire un packaging de mon dessin'),
      el('button', { type: 'button', class: 'btn', disabled: !selected().length, title: 'Ajoute au dessin des lignes de cote en mm (largeur, hauteur, ou longueur d’un trait)', onclick: packMarkDims }, 'Marquer les cotes')));
}
function makeSec() {
  const sel = pathLeaves(sels()), count = r => sel.filter(n => roleOf(n) === r).length;
  const name = el('input', { class: 'pk-champ', placeholder: 'Nom du modèle', 'aria-label': 'Nom du modèle', value: '' });
  const tag = r => el('button', { type: 'button', class: 'btn petit', disabled: !sel.length, onclick: () => { edit('Rôle dans le gabarit', q => { pathLeaves([q]).forEach(z => { z.packRole = r; }); }); packPanel(); } }, ROLES[r]);
  const file = el('input', { type: 'file', accept: '.svg,image/svg+xml', hidden: true, onchange: async e => { const f = e.target.files[0]; e.target.value = ''; if (f) importDieline(await f.text(), f.name); } });
  return pkSec('Créer ou importer un modèle',
    el('p', { class: 'vide' }, 'Dessine ton gabarit avec les outils (Studio), sélectionne-le, dis ce qu’est chaque trait, puis crée le modèle. Un trait en pointillés est pris pour un pli, une forme pleine sans contour pour de la colle, le reste pour la coupe.'),
    sel.length ? el('p', { class: 'pk-info' }, `Sélection : ${count('cut')} coupe · ${count('fold')} pli · ${count('glue')} colle` + (count('skip') ? ` · ${count('skip')} ignoré` : ''))
      : el('p', { class: 'vide' }, 'Rien de sélectionné.'),
    el('div', { class: 'rangee' }, el('span', { class: 'pk-l', style: 'margin:0;align-self:center' }, 'La sélection est :'), tag('cut'), tag('fold'), tag('glue'), tag('skip')),
    el('div', { class: 'rangee' }, name, el('button', { type: 'button', class: 'btn', disabled: !sel.length, onclick: () => saveAndUse(modelFromNodes(sels(), name.value.trim() || 'Mon modèle')) }, 'Créer le modèle')),
    el('div', { class: 'rangee' }, el('button', { type: 'button', class: 'btn', onclick: () => file.click() }, 'Importer un gabarit SVG…'), file),
    el('p', { class: 'vide' }, 'Gabarit SVG d’imprimeur ou d’Illustrator : les calques nommés coupe / cut, pli / fold, colle / glue sont reconnus, les tailles en mm sont respectées. Le fond perdu et la zone de sécurité sont recalculés.'));
}
// Le tracé d'un fond : tout le packaging, ou une face (il dépasse du fond perdu sauf sur les plis). Recalculé quand les cotes changent.
function fondSubs(target, p, L, o) {
  const fs = absFaces(L, o), bl = p.bleed * PMM;
  if (target === 'all') { // tout le gabarit sauf les zones de colle (l'encre empêche la colle de prendre)
    const all = LPE.offset.run(boolSubs(L.faces.map(f => ({ subs: faceAll(f, o), rule: 'nonzero' })), 'union'), { d: bl, join: 'miter' }), glue = fs.filter(f => f.glue);
    return glue.length ? boolSubs([{ subs: all, rule: 'nonzero' }, ...glue.map(f => ({ subs: f.subs ? LPE.offset.run(faceAll(f, o), { d: bl, join: 'miter' }) : [glueKnock(f, o, bl)], rule: 'nonzero' }))], 'subtract') : all; }
  const f = fs.find(z => z.id === target); if (!f) return null;
  const hinge = side => fs.some(z => (z.parent === f.id && z.side === side) || (f.parent === z.id && f.side === { above: 'below', below: 'above', left: 'right', right: 'left' }[side]));
  if (f.ellipse || f.radius || f.subs) return LPE.offset.run(faceAll(f, o), { d: bl, join: 'round' });
  const x0 = f.X - (hinge('left') ? 0 : bl), x1 = f.X + f.Wd + (hinge('right') ? 0 : bl), y0 = f.Y - (hinge('above') ? 0 : bl), y1 = f.Y + f.Hd + (hinge('below') ? 0 : bl);
  return [{ closed: true, pts: [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)] }];
}
const glueKnock = (f, o, bl) => { // la zone de colle et le fond perdu au-delà de son bord libre
  const h = f.side === 'left' ? [-bl, -bl, bl, 2 * bl] : f.side === 'right' ? [0, -bl, bl, 2 * bl] : f.side === 'above' ? [-bl, -bl, 2 * bl, bl] : f.side === 'below' ? [-bl, 0, 2 * bl, bl] : [0, -bl, bl, 2 * bl]; // sans parent : le recouvrement d'une étiquette, bord libre à droite
  const x = o.x + (f.x + h[0]) * PMM, y = o.y + (f.y + h[1]) * PMM, w = (f.w + h[2]) * PMM, hh = (f.h + h[3]) * PMM;
  return { closed: true, pts: [P(x, y), P(x + w, y), P(x + w, y + hh), P(x, y + hh)] }; };
function fondSec(p) {
  const L = packLayout(p), faces = L.faces.filter(f => f.design);
  const proxy = { type: 'solid', color: '#F2C14E', opacity: 1 }; let target = 'all';
  const put = () => {
    const subs = fondSubs(target, p, L, packOrigin()); if (!subs) return;
    const n = mkPath(subs, [{ type: 'solid', color: proxy.color, opacity: 1, on: true }], [], target === 'all' ? 'Fond du packaging' : 'Fond : ' + L.faces.find(z => z.id === target).name); n.packFond = target;
    const first = doc.nodes.findIndex(q => designNodes().includes(q)); doc.nodes.splice(first < 0 ? doc.nodes.findIndex(isGabarit) : first, 0, n); S.sel = new Set([n.id]); commit('Fond');
  };
  return pkSec('Fond',
    el('div', { class: 'grille' }, el('div', { class: 'large' }, pick('Où', target, [['all', 'Tout le packaging'], ...faces.map(f => [f.id, f.name])], v => { target = v; })),
      el('div', { class: 'large rangee', style: 'align-items:center;gap:8px' }, chip(proxy, 'Couleur du fond', a => openPicker(a, { list: () => [proxy], done: () => {} })), el('button', { type: 'button', class: 'btn', onclick: put }, 'Poser le fond'))),
    el('p', { class: 'vide' }, 'Le fond dépasse du bord de coupe de la valeur du fond perdu, sauf sur les plis.'));
}
function codesSec() {
  const sel = sels().find(n => n.code), ean = el('input', { class: 'pk-champ', inputmode: 'numeric', placeholder: '12 ou 13 chiffres', 'aria-label': 'Numéro EAN-13', value: sel?.code.type === 'ean13' ? sel.code.value : '' });
  const qr = el('input', { class: 'pk-champ', placeholder: 'Lien ou texte', 'aria-label': 'Contenu du QR code', value: sel?.code.type === 'qr' ? sel.code.value : '' });
  const msg = el('p', { class: 'vide pk-msg' });
  ean.addEventListener('input', () => { const v = ean.value.trim(); if (!v) { msg.textContent = ''; return; } const r = eanValid(v); msg.textContent = r.ok ? (v.replace(/\s/g, '').length === 12 ? `Chiffre de contrôle : ${r.code[12]} (code complet ${r.code})` : 'Chiffre de contrôle correct.') : r.msg; msg.classList.toggle('erreur', !r.ok); });
  return pkSec('Codes',
    el('label', { class: 'pk-l' }, 'Code-barres EAN-13'), el('div', { class: 'rangee' }, ean, el('button', { type: 'button', class: 'btn', onclick: () => { const r = eanValid(ean.value); if (!r.ok) { toast(r.msg); return; } sel?.code.type === 'ean13' ? packRecode(sel, r.code) : packAddCode('ean', r.code); } }, sel?.code.type === 'ean13' ? 'Modifier' : 'Ajouter')),
    msg,
    el('label', { class: 'pk-l' }, 'QR code'), el('div', { class: 'rangee' }, qr, el('button', { type: 'button', class: 'btn', onclick: () => { const v = qr.value.trim(); if (!v) { toast('Écris un lien ou un texte pour le QR code.'); return; } sel?.code.type === 'qr' ? packRecode(sel, v) : packAddCode('qr', v); } }, sel?.code.type === 'qr' ? 'Modifier' : 'Ajouter')),
    el('p', { class: 'vide' }, 'Vectoriels, avec leur marge blanche. Taille nominale du code-barres : 37,3 × 25,9 mm (au moins 80 %).'));
}
function checksSec() {
  const p = curPack(), list = PK.checks;
  const run = () => { PK.checks = packChecks(); packPanel(); };
  const go = c => { if (!c.node || !nodeOf(c.node.id)) return; S.sel = new Set([c.node.id]); const q = bounds(nodeOf(c.node.id)); if (q) fitBox({ x: q.x - q.w, y: q.y - q.h, w: q.w * 3, h: q.h * 3 }, 60); renderUI(); refresh(); };
  return pkSec('Contrôles',
    el('div', { class: 'rangee', style: 'align-items:center' }, el('button', { type: 'button', class: 'btn', onclick: run }, list ? 'Relancer les contrôles' : 'Lancer les contrôles'),
      num('Texte min.', p.minPt, v => { p.minPt = clamp(v, 3, 20); commit('Seuil du texte'); }, { min: 3, max: 20, unit: ' pt', key: 'pkpt', title: 'Taille de texte en dessous de laquelle une alerte s’affiche' })),
    list && (list.length ? el('ul', { class: 'pk-alertes' }, list.map(c => el('li', { class: c.level }, el('button', { type: 'button', onclick: () => go(c) }, el('b', {}, c.level === 'bloquant' ? 'Bloquant' : 'Alerte'), ' ', c.msg))))
      : el('p', { class: 'pk-ok' }, 'Aucun problème trouvé.')));
}
function exportSec(p) {
  let withDie = false;
  const gate = then => { const l = packChecks(); PK.checks = l; packPanel(); const blk = l.filter(c => c.level === 'bloquant');
    if (blk.length) { toast(`Export bloqué : ${blk[0].msg}`); return; }
    if (l.length && !confirm(`${l.length} alerte${l.length > 1 ? 's' : ''} avant l’impression (voir Contrôles). Exporter quand même ?`)) return; then(); };
  return pkSec('Exporter',
    el('label', { class: 'case' }, el('input', { type: 'checkbox', onchange: e => { withDie = e.target.checked; } }), 'Avec le gabarit (lignes de coupe et de pli)'),
    el('div', { class: 'pk-export' },
      el('button', { type: 'button', class: 'btn plein', onclick: () => gate(() => packPrint(withDie ? 'tout' : 'design')) }, 'PDF d’impression 1:1'),
      el('button', { type: 'button', class: 'btn', onclick: () => packDielineSvg() }, 'Gabarit seul (SVG)'),
      el('button', { type: 'button', class: 'btn', onclick: () => packPrint('gabarit') }, 'Gabarit seul (PDF)'),
      el('button', { type: 'button', class: 'btn', onclick: () => gate(() => packFlat('png')) }, 'PNG à plat (300 dpi)'),
      el('button', { type: 'button', class: 'btn', onclick: () => gate(() => packFlat('tiff')) }, 'TIFF CMJN à plat (300 dpi)'),
      el('button', { type: 'button', class: 'btn', onclick: () => pack3dPng() }, 'PNG de la vue 3D')),
    el('p', { class: 'vide' }, 'Le PDF sort de l’impression du navigateur (choisis « Enregistrer en PDF », échelle 100 %) : il est vectoriel et en RVB. Pour un PDF CMJN avec tons directs, ouvre le PDF et le SVG du gabarit dans Affinity ou Illustrator. Le TIFF, lui, est déjà en CMJN.'));
}

// ---------- Exports ----------
function packPrint(what) { // 'design' | 'tout' | 'gabarit'
  exitEdit?.(); const p = curPack(), b = { ...packBoard(p), ...packRect(p) }, g = gabOf(p), hidden = [];
  const hide = n => { if (!n.hidden) { n.hidden = true; hidden.push(n); } };
  doc.nodes.filter(n => isGabarit(n) && n !== g).forEach(hide);
  if (what === 'design' && g) hide(g); if (what === 'gabarit') designNodes().forEach(hide);
  if (g) g.children.filter(c => c.type === 'text').forEach(hide); // les noms de face ne s'impriment jamais
  let svg; try { svg = svgOf(b); } finally { hidden.forEach(n => { n.hidden = false; }); }
  const wmm = b.w / PMM, hmm = b.h / PMM, f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-same-origin allow-modals'); f.style.cssText = 'position:fixed;width:0;height:0;border:0';
  f.srcdoc = `<style>@page{size:${wmm}mm ${hmm}mm;margin:0}body{margin:0}svg{display:block;width:${wmm}mm;height:${hmm}mm}*{print-color-adjust:exact}</style>${svg}`;
  f.onload = () => { f.contentWindow.onafterprint = () => setTimeout(() => f.remove(), 500); f.contentWindow.focus(); f.contentWindow.print(); }; document.body.append(f);
  toast('Dans la fenêtre d’impression : « Enregistrer en PDF », marges aucune, échelle 100 %.');
}
function packDielineSvg() {
  const p = curPack(), L = packLayout(p), m = p.bleed + 6, W = L.w + 2 * m, H = L.h + 2 * m, f = v => round(v, 3);
  const pts = poly => poly.map(([x, y]) => `${f(x + m)},${f(y + m)}`).join(' ');
  const cut = boolSubs(L.faces.map(z => ({ subs: faceAll(z, { x: m * PMM, y: m * PMM }), rule: 'nonzero' })), 'union');
  const toMm = subs => mapSubs(subs, [1 / PMM, 0, 0, 1 / PMM, 0, 0]), d = toSvgD(toMm(cut), 3);
  const folds = L.faces.map(z => hingeOf(z, L.faces)).filter(Boolean).map(h => `<line x1="${f(h.a[0] + m)}" y1="${f(h.a[1] + m)}" x2="${f(h.b[0] + m)}" y2="${f(h.b[1] + m)}"/>`).join('')
    + (L.M.custom?.fold.length ? `<path d="${toSvgD(mapSubs(L.M.custom.fold, [1, 0, 0, 1, m, m]), 3)}"/>` : '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${f(W)}mm" height="${f(H)}mm" viewBox="0 0 ${f(W)} ${f(H)}">
<g id="Coupe" fill="none" stroke="${PK_COL.cut}" stroke-width=".25"><path d="${d}"/></g>
<g id="Pli" fill="none" stroke="${PK_COL.fold}" stroke-width=".25" stroke-dasharray="3 1.5">${folds}</g>
<g id="Colle" fill="${PK_COL.glue}" fill-opacity=".25" stroke="none">${L.faces.filter(z => z.glue).map(z => z.subs ? `<path d="${toSvgD(mapSubs(z.subs, [1, 0, 0, 1, m, m]), 3)}"/>` : `<polygon points="${pts(polyOf(z))}"/>`).join('')}</g>
</svg>`;
  download(new Blob([svg], { type: 'image/svg+xml' }), slug(L.M.name) + '-gabarit.svg'); toast('Gabarit exporté : calques Coupe, Pli et Colle, en mm.');
}
function packFlat(fmt) {
  const p = curPack(), b = { ...packBoard(p), ...packRect(p) }, k = 300 / 96, c = document.createElement('canvas'); c.width = Math.round(b.w * k); c.height = Math.round(b.h * k);
  const gs = doc.nodes.filter(n => isGabarit(n) && !n.hidden); gs.forEach(n => { n.hidden = true; });
  try { drawDoc(c.getContext('2d'), [k, 0, 0, k, -b.x * k, -b.y * k], { boards: [b], bg: true }); } finally { gs.forEach(n => { n.hidden = false; }); }
  const name = slug(packModel(curPack()).name);
  if (fmt === 'tiff') { download(tiffCmyk(c, 300), name + '-cmjn.tif'); toast('TIFF CMJN exporté à 300 dpi.'); }
  else c.toBlob(bl => { download(bl, name + '.png'); toast('PNG exporté à 300 dpi.'); }, 'image/png');
}
function pack3dPng() { const c = document.createElement('canvas'); c.width = c.height = 2000; render3D(c, { transparent: true }); c.toBlob(bl => { download(bl, slug(packModel(curPack()).name) + '-3d.png'); toast('Vue 3D exportée, fond transparent.'); }, 'image/png'); }

// ---------- Plusieurs packagings : la liste, le choix, le déplacement ----------
const packName = p => { const M = packModel(p), same = packs().filter(q => packModel(q).name === M.name); return same.length > 1 ? `${M.name} ${same.indexOf(p) + 1}` : M.name; };
function packUse(id, fit) { // travailler sur un autre packaging (ne compte pas dans l'historique)
  if (doc.packOn === id) return; doc.packOn = id; PK.tex = null; PK.checks = null; PK.docKey = ''; if (fit) fitBox(packRect(), 60); packPanel(); refresh();
}
function packDelete(p) {
  const ds = designNodes(p), keep = !ds.length || !confirm(`Supprimer « ${packName(p)} » ?\n\nOK : son gabarit et son dessin (${ds.length} objet${ds.length > 1 ? 's' : ''}).\nAnnuler : seulement le gabarit, le dessin reste.`);
  if (!keep) { const gone = new Set(ds.map(n => n.id)); doc.nodes = doc.nodes.filter(n => !gone.has(n.id)); }
  const g = gabOf(p), b = packBoard(p); doc.nodes = doc.nodes.filter(n => n !== g); doc.packs = packs().filter(q => q !== p); fitPackBoard(b);
  if (doc.packOn === p.id) doc.packOn = doc.packs[0]?.id || null; if (!doc.packs.length) delete doc.packs;
  S.sel = new Set(); PK.tex = null; PK.checks = null; commit('Supprimer le packaging'); packPanel();
}
function listSec(p) {
  const l = packs();
  return pkSec(l.length > 1 ? `Packagings du document (${l.length})` : 'Packaging du document',
    el('div', { class: 'pk-liste' }, l.map(q => { const L = packLayout(q);
      return el('div', { class: 'pk-item' + (q === p ? ' actif' : '') },
        el('button', { type: 'button', class: 'pk-nom', 'aria-pressed': String(q === p), title: 'Travailler sur ce packaging', onclick: () => { packUse(q.id, true); fitBox(packRect(q), 60); } },
          el('strong', {}, packName(q)), el('span', {}, `${fr(L.w)} × ${fr(L.h)} mm`)),
        ib('trash', `Supprimer « ${packName(q)} »`, () => packDelete(q))); })),
    el('div', { class: 'rangee' },
      el('button', { type: 'button', class: 'btn', title: 'Un nouveau packaging identique, avec une copie de son dessin, posé à côté', onclick: () => packDuplicate(p) }, 'Dupliquer'),
      l.length > 1 && el('button', { type: 'button', class: 'btn', title: 'Copier le dessin de ce packaging sur un autre', onclick: ev => { const a = ev.currentTarget, d = el('div', { class: 'pop menu', role: 'menu' },
        el('p', { class: 'vide', style: 'margin:4px 8px 6px' }, `Copier le dessin de « ${packName(p)} » vers :`),
        l.filter(q => q !== p).map(q => el('button', { type: 'button', role: 'menuitem', onclick: () => { closePops(); packCopyTo(p, q); } }, packName(q), el('kbd', {}, samePackShape(p, q) ? 'à l’identique' : 'autre taille : à replacer'))));
        closePops(); document.body.append(d); placePop(d, a.getBoundingClientRect()); d.querySelector('button').focus(); } }, 'Copier le design vers…')),
    el('p', { class: 'vide' }, 'Glisse l’étiquette au-dessus d’un gabarit pour le déplacer avec son dessin. Sélectionner un objet d’un packaging le rend actif.'));
}
// ---------- Copier un dessin d'un packaging à un autre ----------
// Même gabarit (modèle et cotes) : copie à l'identique. Sinon chaque objet va sur la face du même nom, à la même place relative, sans changer de taille : à replacer.
const samePackShape = (a, b) => JSON.stringify([a.model, a.d, a.custom?.id ?? null]) === JSON.stringify([b.model, b.d, b.custom?.id ?? null]);
function packCopyDesign(src, dst) {
  const exact = samePackShape(src, dst), Ls = packLayout(src), Ld = packLayout(dst), os = packOrigin(src), od = packOrigin(dst), fs = absFaces(Ls, os), fd = absFaces(Ld, od), jm = new Map(), out = [];
  for (const n of designNodes(src)) {
    const c = freshIds(clone(n), jm);
    if (exact) transform(c, mTrans(od.x - os.x, od.y - os.y));
    else if (c.packFond) { const sub = fondSubs(c.packFond, dst, Ld, od); if (!sub) continue; c.subs = sub; } // un fond se refait à la forme du nouveau gabarit
    else { const q = bounds(c), cx = q.x + q.w / 2, cy = q.y + q.h / 2, f = faceAt(fs, cx, cy), g = f && (fd.find(z => z.id === f.id) || fd.find(z => z.design));
      if (g) transform(c, mTrans(g.X + (cx - f.X) / f.Wd * g.Wd - cx, g.Y + (cy - f.Y) / f.Hd * g.Hd - cy)); else transform(c, mTrans(od.x - os.x, od.y - os.y)); }
    out.push(c);
  }
  const gi = doc.nodes.indexOf(gabOf(dst)); doc.nodes.splice(gi >= 0 ? gi : doc.nodes.length, 0, ...out); // sous les traits du gabarit
  PK.tex = null; return { out, exact };
}
function packCopyTo(src, dst) {
  if (!designNodes(src).length) { toast(`« ${packName(src)} » n’a pas encore de dessin à copier.`); return; }
  const had = designNodes(dst);
  if (had.length && confirm(`« ${packName(dst)} » a déjà un dessin (${had.length} objet${had.length > 1 ? 's' : ''}).\n\nOK : le remplacer.\nAnnuler : ajouter la copie par-dessus.`)) { const gone = new Set(had.map(n => n.id)); doc.nodes = doc.nodes.filter(n => !gone.has(n.id)); }
  const { out, exact } = packCopyDesign(src, dst); doc.packOn = dst.id; S.sel = new Set(out.map(n => n.id)); commit('Copier le design du packaging');
  fitBox(packRect(dst), 60); packPanel(); refresh({ ui: true });
  toast(exact ? `Dessin copié à l’identique sur « ${packName(dst)} ».` : `Dessin collé sur « ${packName(dst)} » : chaque objet est sur la même face, à la même place relative. Il est sélectionné, replace-le à ta convenance.`);
}
function packDuplicate(p) {
  const n = clone(p); delete n.id; delete n.x; delete n.y; n.board = p.board;
  if (!packApply(n, '', true)) return; const q = packs().find(z => z.id === doc.packOn);
  packCopyDesign(p, q); S.sel = new Set(); commit('Dupliquer le packaging'); fitBox(packRect(q), 60); packPanel(); refresh({ ui: true });
  toast(`« ${packName(q)} » créé à côté, avec une copie du dessin.`);
}
// Étiquettes au-dessus des gabarits (mode Packaging) : on les glisse pour déplacer un packaging entier
let pkTags = [], pkDrag = null;
function drawPackTags(ctx) {
  pkTags = []; if (!PK.on || !doc?.nodes) return; const cur = curPack();
  if (PK.hiFace && cur) { const L = packLayout(cur), o = packOrigin(cur), f = L?.faces.find(q => q.id === PK.hiFace);
    if (f) { ctx.save(); ctx.beginPath(); polyOf(f).forEach(([x, y], i) => { const q = toScr({ x: o.x + x * PMM, y: o.y + y * PMM }); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.closePath();
      ctx.fillStyle = 'rgba(58,87,200,.18)'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#3A57C8'; ctx.stroke(); ctx.restore(); } }
  ctx.save(); ctx.font = '600 12px "Plex Cond", sans-serif'; ctx.textBaseline = 'middle';
  for (const p of packs()) {
    const r = packRect(p), a = toScr(r), b = toScr({ x: r.x + r.w, y: r.y + r.h }), on = p === cur;
    ctx.setLineDash([5, 4]); ctx.lineWidth = 1; ctx.strokeStyle = on ? '#3A57C8' : 'rgba(90,107,120,.45)'; ctx.strokeRect(Math.round(a.x) + .5, Math.round(a.y) + .5, Math.round(b.x - a.x), Math.round(b.y - a.y)); ctx.setLineDash([]);
    const t = '⠿  ' + packName(p), w = ctx.measureText(t).width + 18, h = 22, x = Math.round(a.x), y = Math.round(a.y) - h - 24;
    ctx.fillStyle = on ? '#3A57C8' : '#FFFFFF'; ctx.strokeStyle = on ? '#3A57C8' : 'rgba(90,107,120,.6)'; ctx.beginPath(); ctx.roundRect(x + .5, y + .5, w, h, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = on ? '#FFFFFF' : '#33414C'; ctx.fillText(t, x + 9, y + h / 2 + 1);
    pkTags.push({ id: p.id, x, y, w, h });
  }
  ctx.restore();
}
// Cotes de l'objet tracé ou sélectionné, en mm réels : sa taille (et sa part de la face), et ses distances aux bords de la face.
// Une distance plus petite que la zone de sécurité passe en rouge.
function drawPackDims(ctx) {
  if (!PK.on || pkDrag || !doc?.nodes) return;
  const ns = selected().filter(n => !isGabarit(n)); if (!ns.length) return; const q = unionBox(ns.map(bounds).filter(Boolean)); if (!q || (q.w < .01 && q.h < .01)) return;
  const cx = q.x + q.w / 2, cy = q.y + q.h / 2, p = packs().find(z => { const r = packRect(z); return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h; }); // hors d'un packaging (ou sans packaging) : les cotes de taille quand même
  const f = p ? faceAt(absFaces(packLayout(p), packOrigin(p)), cx, cy) : null, safe = p ? p.safe * PMM : 0, BL = '#3A57C8', RED = '#D7263D';
  const mm = v => fr(v / PMM) + ' mm', a = toScr(q), b = toScr({ x: q.x + q.w, y: q.y + q.h });
  ctx.save(); ctx.font = '600 11px "Plex Cond", sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.lineWidth = 1;
  const tag = (t, x, y, c) => { const w = ctx.measureText(t).width + 10; ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = c; ctx.beginPath(); ctx.roundRect(Math.round(x - w / 2) + .5, Math.round(y - 9) + .5, w, 18, 4); ctx.fill(); ctx.stroke(); ctx.fillStyle = c; ctx.fillText(t, x, y + 1); };
  const cote = (x0, y0, x1, y1, t, c, dash) => { // ligne de cote avec ses deux traits d'arrêt
    ctx.strokeStyle = c; ctx.setLineDash(dash ? [3, 3] : []); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
    const vx = y1 - y0, vy = x0 - x1, k = 4 / (Math.hypot(vx, vy) || 1); ctx.beginPath(); for (const [x, y] of [[x0, y0], [x1, y1]]) { ctx.moveTo(x - vx * k, y - vy * k); ctx.lineTo(x + vx * k, y + vy * k); } ctx.stroke();
    tag(t, (x0 + x1) / 2, (y0 + y1) / 2, c); };
  // un trait droit (deux points) : sa longueur, le long du trait
  const ln = ns.length === 1 && ns[0].type === 'path' && ns[0].subs.length === 1 && ns[0].subs[0].pts.length === 2 && !ns[0].subs[0].closed && ns[0].subs[0].pts.every(z => !z.ix && !z.iy && !z.ox && !z.oy) ? ns[0].subs[0].pts : null;
  if (ln) { const A = toScr(ln[0]), B2 = toScr(ln[1]), L2 = Math.hypot(ln[1].x - ln[0].x, ln[1].y - ln[0].y), ang = Math.abs(Math.atan2(ln[1].y - ln[0].y, ln[1].x - ln[0].x) * 180 / Math.PI) % 180;
    const straight = Math.min(ang, 180 - ang) < .05 || Math.abs(ang - 90) < .05;
    tag(mm(L2) + (straight ? '' : ` · ${fr(Math.round(Math.min(ang, 180 - ang) * 10) / 10)}°`), (A.x + B2.x) / 2, (A.y + B2.y) / 2 - 16, BL); }
  // taille, avec la part de la face
  const pc = (v, w) => f ? ` · ${Math.round(v / w * 100)} %` : '';
  if (q.w > .01 && !(ln && q.h < .01)) cote(Math.round(a.x) + .5, Math.round(a.y) - 14.5, Math.round(b.x) + .5, Math.round(a.y) - 14.5, mm(q.w) + pc(q.w, f?.Wd), BL);
  if (q.h > .01 && !(ln && q.w < .01)) cote(Math.round(b.x) + 14.5, Math.round(a.y) + .5, Math.round(b.x) + 14.5, Math.round(b.y) + .5, mm(q.h) + pc(q.h, f?.Hd), BL);
  // distances aux bords de la face
  if (f) {
    const F0 = toScr({ x: f.X, y: f.Y }), F1 = toScr({ x: f.X + f.Wd, y: f.Y + f.Hd }), my = Math.round(a.y + Math.min(18, (b.y - a.y) / 4)) + .5, mx = Math.round(a.x + Math.min(18, (b.x - a.x) / 4)) + .5; // décalées vers le coin : pas sous les cotes de taille
    const gaps = [[q.x - f.X, () => [F0.x, my, a.x, my]], [f.X + f.Wd - (q.x + q.w), () => [b.x, my, F1.x, my]], [q.y - f.Y, () => [mx, F0.y, mx, a.y]], [f.Y + f.Hd - (q.y + q.h), () => [mx, b.y, mx, F1.y]]];
    for (const [d, seg] of gaps) { if (d <= .05) { if (d < -.05) { const [x0, y0, x1, y1] = seg(); tag('dépasse ' + mm(-d), (x0 + x1) / 2, (y0 + y1) / 2, RED); } continue; }
      const [x0, y0, x1, y1] = seg(); if (Math.hypot(x1 - x0, y1 - y0) < 12) continue; cote(x0, y0, x1, y1, mm(d), d < safe - .01 ? RED : BL, true); }
    ctx.textAlign = 'left'; ctx.fillStyle = BL; ctx.fillText(`${f.name} : ${fr(f.w)} × ${fr(f.h)} mm`, Math.round(F0.x) + 4, Math.round(F0.y) - 8);
  }
  ctx.restore();
}
dessus.addEventListener('pointerdown', e => {
  if (!PK.on || e.button !== 0) return; const s = localPt(e), t = pkTags.find(r => s.x >= r.x && s.x <= r.x + r.w && s.y >= r.y && s.y <= r.y + r.h); if (!t) return;
  e.stopImmediatePropagation(); e.preventDefault(); dessus.setPointerCapture(e.pointerId);
  const p = packs().find(q => q.id === t.id); if (!p) return; packUse(p.id);
  pkDrag = { p, ns: [gabOf(p), ...designNodes(p)].filter(Boolean), p0: toDoc(s), dx: 0, dy: 0 };
}, true);
dessus.addEventListener('pointermove', e => {
  if (!pkDrag) return; e.stopImmediatePropagation();
  const q = toDoc(localPt(e)); let dx = q.x - pkDrag.p0.x, dy = q.y - pkDrag.p0.y;
  if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } // Maj : en ligne droite
  dx = Math.round(dx / PMM) * PMM; dy = Math.round(dy / PMM) * PMM; // au millimètre près
  const ddx = dx - pkDrag.dx, ddy = dy - pkDrag.dy; if (!ddx && !ddy) return;
  pkDrag.ns.forEach(n => transform(n, mTrans(ddx, ddy))); pkDrag.dx = dx; pkDrag.dy = dy; hint(`${fr(dx / PMM)} × ${fr(dy / PMM)} mm`); refresh();
}, true);
const pkDrop = e => {
  if (!pkDrag) return; e.stopImmediatePropagation(); const d = pkDrag; pkDrag = null; hint();
  if (!d.dx && !d.dy) { refresh(); return; }
  d.p.x += d.dx; d.p.y += d.dy;
  // posé sur un autre plan de travail, il le rejoint ; sinon son plan s'agrandit pour le suivre
  const r = packRect(d.p), cx = r.x + r.w / 2, cy = r.y + r.h / 2, old = packBoard(d.p), on = doc.boards.find(b => b !== old && cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h);
  if (on) d.p.board = on.id;
  fitPackBoard(old); fitPackBoard(packBoard(d.p)); PK.tex = null; commit('Déplacer le packaging');
};
dessus.addEventListener('pointerup', pkDrop, true);
dessus.addEventListener('pointercancel', pkDrop, true);
{ // la grille d'un plan de packaging se cale sur chaque gabarit : appui au coin du gabarit, mise en page dans chaque face
  const gf0 = gridFramesOf;
  gridFramesOf = b => { const ps = b.pack && doc?.nodes ? packs().filter(p => p.board === b.id) : []; if (!ps.length) return gf0(b);
    return ps.map(p => { const L = packLayout(p), o = packOrigin(p); return { R: packRect(p, L), ax: o.x, ay: o.y, boxes: absFaces(L, o).filter(f => f.design).map(f => ({ x: f.X, y: f.Y, w: f.Wd, h: f.Hd })) }; }); };
  const dO = drawOverlay; drawOverlay = function (ctx) { dO.apply(this, arguments); drawPackTags(ctx); drawPackDims(ctx); };
}

// ---------- Branchement ----------
{
  const seg = document.querySelector('.bascule'), bP = el('button', { type: 'button', onclick: () => { if (document.body.classList.contains('mode-planche')) planche.setMode(false).then(() => packToggle(true)); else packToggle(true); } }, 'Packaging');
  seg?.append(bP); bP.setAttribute('aria-pressed', 'false');
  seg?.querySelectorAll('button').forEach((b, i) => { if (i < 2) b.addEventListener('click', () => { if (PK.on) packToggle(false); }, true); });
  const rUI = renderUI; renderUI = function () {
    if (PK.on && doc?.packs?.length > 1) { const n = selected?.()[0], q = n && bounds(n); // l'objet sélectionné dit sur quel packaging on travaille
      if (q && !pkDrag) { const cx = q.x + q.w / 2, cy = q.y + q.h / 2, p = packs().find(z => { const r = packRect(z); return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h; }); if (p && p.id !== doc.packOn) { doc.packOn = p.id; PK.tex = null; PK.checks = null; } } }
    rUI.apply(this, arguments); if (PK.on) packPanel(); };
  if (localStorage.getItem('tangente-mode') === 'packaging') { const wait = () => doc && hist?.nodes ? packToggle(true) : setTimeout(wait, 100); setTimeout(wait, 0); }
  CMD.push(C('packaging', 'Packaging', () => packToggle(!PK.on)));
}

// ---------- Animation de pliage : ordre et angle de chaque pan, réglables, à importer et exporter ----------
// Fichier .json : { format: 'tangente-pliage', version: 1, modele, duree (s), pans: [{ id, nom, etape (1 = en premier), angle (°) }] }
const foldFaces = L => L.faces.filter(f => f.parent && !f.follow);
function foldSteps(L) { // l'étape de chaque pan telle que jouée (0 = en premier)
  const faces = L.faces, depth = f => { let d = 0; for (let q = f; q?.parent; q = faces.find(z => z.id === q.parent)) d++; return d; };
  return new Map(foldFaces(L).map(f => [f.id, L.p?.seq?.[f.id] ?? L.M.seq?.[f.id] ?? depth(f) - 1]));
}
function foldSet(label, fn) { const p = curPack(); if (!p) return; fn(p); commit(label); pkRender(); packPanel(); }
function foldExport(p) {
  const L = packLayout(p), st = foldSteps(L);
  const data = { format: 'tangente-pliage', version: 1, modele: p.model === 'custom' ? p.custom.name : p.model, duree: p.foldDur || 3.2,
    pans: foldFaces(L).map(f => ({ id: f.id, nom: foldNames(L).get(f.id), etape: round(st.get(f.id) + 1, 2), angle: round(p.angles?.[f.id] ?? f.angle, 1) })) };
  download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), slug(packName(p)) + '-pliage.json'); toast('Animation de pliage exportée.');
}
function foldImport(txt, fileName) {
  let j; try { j = JSON.parse(txt); } catch { toast(`${fileName} n’est pas un fichier JSON lisible.`); return; }
  if (j?.format !== 'tangente-pliage' || !Array.isArray(j.pans)) { toast(`${fileName} n’est pas une animation de pliage Tangente (il manque « format: tangente-pliage » et la liste des pans).`); return; }
  const p = curPack(), L = p && packLayout(p); if (!L) return;
  const fs = foldFaces(L), nm = foldNames(L), used = new Set(), seq = {}, angles = {}; let n = 0;
  for (const e of j.pans) { // par identifiant, sinon par nom
    const f = fs.find(q => q.id === e.id && !used.has(q)) || fs.find(q => nm.get(q.id) === e.nom && !used.has(q)) || fs.find(q => q.name === e.nom && !used.has(q)); if (!f) continue; used.add(f); n++;
    if (Number.isFinite(+e.etape)) seq[f.id] = Math.max(0, +e.etape - 1);
    if (Number.isFinite(+e.angle)) angles[f.id] = clamp(+e.angle, -180, 180); }
  if (!n) { toast(`Aucun pan de ${fileName} ne correspond à ce packaging : l’animation a été faite pour un autre modèle.`); return; }
  foldSet('Importer une animation de pliage', q => { q.seq = { ...(q.seq || {}), ...seq }; q.angles = { ...(q.angles || {}), ...angles }; if (j.duree > 0) q.foldDur = clamp(+j.duree, .5, 30); });
  toast(`Animation de pliage importée : ${n} pan${n > 1 ? 's' : ''} sur ${fs.length}` + (n < fs.length ? ' (les autres gardent leur réglage)' : '') + '.');
  PK.open3d = true; PK.fold = 0; packPanel(); setTimeout(() => packPlay(1), 300);
}
// Deux pans du même nom : on précise où ils sont sur le gabarit
function foldNames(L) {
  const fs = foldFaces(L), mid = f => { const P = polyOf(f); return [P.reduce((a, q) => a + q[0], 0) / P.length, P.reduce((a, q) => a + q[1], 0) / P.length]; }, o = new Map();
  for (const f of fs) { const twins = fs.filter(q => q.name === f.name); if (twins.length < 2) { o.set(f.id, f.name); continue; }
    const [x, y] = mid(f), xs = twins.map(q => mid(q)[0]), ys = twins.map(q => mid(q)[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const v = Math.max(...ys) - Math.min(...ys) > 1 ? (y < cy ? 'haut' : 'bas') : '', h = Math.max(...xs) - Math.min(...xs) > 1 ? (x < cx ? 'gauche' : 'droite') : '';
    o.set(f.id, `${f.name} (${[v, h].filter(Boolean).join(', ')})`); }
  return o;
}
function foldSec(p) {
  const L = packLayout(p), st = foldSteps(L), fs = foldFaces(L).sort((a, b) => st.get(a.id) - st.get(b.id)), nm = foldNames(L);
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => { const f = e.target.files[0]; e.target.value = ''; if (f) foldImport(await f.text(), f.name); } });
  const row = f => { const r = el('div', { class: 'pk-pan' },
      el('span', { class: 'pk-pan-nom', title: nm.get(f.id) }, nm.get(f.id)),
      num('Étape', round(st.get(f.id) + 1, 2), v => foldSet('Ordre de pliage', q => { q.seq = { ...(q.seq || {}), [f.id]: Math.max(0, v - 1) }; }), { min: 1, max: 50, step: 1, key: 'pkst' + f.id, title: 'Les pans de la même étape se plient ensemble ; 1,5 commence à mi-chemin de l’étape 1' }),
      num('Angle', round(p.angles?.[f.id] ?? f.angle, 1), v => foldSet('Angle de pliage', q => { q.angles = { ...(q.angles || {}), [f.id]: clamp(v, -180, 180) }; }), { min: -180, max: 180, unit: '°', key: 'pkan' + f.id, title: 'Négatif : le pan se plie de l’autre côté' }));
    r.addEventListener('pointerenter', () => { PK.hiFace = f.id; refresh(); }); r.addEventListener('pointerleave', () => { if (PK.hiFace === f.id) { PK.hiFace = null; refresh(); } }); return r; };
  return pkSec('Pliage',
    el('p', { class: 'vide' }, 'L’ordre dans lequel les pans se plient quand la boîte se ferme. Survole un pan pour le voir sur le gabarit.'),
    el('div', { class: 'pk-pans' }, fs.map(row)),
    el('div', { class: 'grille' }, num('Durée', p.foldDur || 3.2, v => foldSet('Durée du pliage', q => { q.foldDur = clamp(v, .5, 30); }), { min: .5, max: 30, step: .1, unit: ' s', key: 'pkdur' })),
    el('div', { class: 'rangee' },
      el('button', { type: 'button', class: 'btn', onclick: () => { PK.open3d = true; PK.fold = 0; packPanel(); packPlay(1); } }, 'Jouer'),
      el('button', { type: 'button', class: 'btn', disabled: !p.seq && !p.angles && !p.foldDur, onclick: () => foldSet('Pliage par défaut', q => { delete q.seq; delete q.angles; delete q.foldDur; }) }, 'Par défaut')),
    el('div', { class: 'rangee' },
      el('button', { type: 'button', class: 'btn', onclick: () => file.click() }, 'Importer une animation de pliage…'), file,
      el('button', { type: 'button', class: 'btn', onclick: () => foldExport(p) }, 'Exporter')));
}
{ // Fichier › Importer reconnaît aussi une animation de pliage (.json)
  const imp0 = importFile;
  importFile = async function (file, mode) {
    if (/\.json$/i.test(file.name) || file.type === 'application/json') {
      let j = null, t = ''; try { t = await file.text(); j = JSON.parse(t); } catch { /* pas du JSON : laissé à l'import habituel */ }
      if (j?.format === 'tangente-pliage') { if (!curPack()) { toast('Crée d’abord un packaging (mode Packaging) pour lui appliquer cette animation de pliage.'); return; } foldImport(t, file.name); return; }
    }
    return imp0.apply(this, arguments);
  };
}
