// Masques de fusion, sélections pixel, niveaux et courbes.
// Une surface = { bmp, w, h, m } : une image posée dans le document par la matrice m.
//   masque (n.mask) : l'alpha indique ce qui est CACHÉ ; hors de la surface, tout reste visible
//   sélection (doc.sel) : l'alpha indique ce qui est sélectionné
'use strict';

const newCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const canvasOf = s => s && bitmaps.get(s.bmp)?.canvas;
const area = s => ({ x: s.m[4], y: s.m[5], w: s.w, h: s.h });
// Du document vers les pixels d'une surface
const toPx = (s, c) => mul(mScale(c.width / s.w, c.height / s.h), inv(s.m));
function drawSurface(ctx, s) { const c = canvasOf(s); if (!c) return; ctx.save(); ctx.transform(...s.m); ctx.drawImage(c, 0, 0, s.w, s.h); ctx.restore(); }
// Modifie une surface sur une copie, pour laisser l'historique intact
function editSurface(s, fn) {
  const old = canvasOf(s), c = newCanvas(old.width, old.height), x = c.getContext('2d'); x.drawImage(old, 0, 0);
  fn(x, c); s.bmp = addBitmap(c);
}
// La sélection vue dans les pixels d'une surface
// Masque de la sélection aux dimensions d'un calque. Une zone sans contour progressif a un bord net : sinon le pixel
// de bord, à moitié couvert, recevait à moitié la peinture puis à moitié la gomme, et un liseré restait après.
function selFor(s, c) {
  const o = newCanvas(c.width, c.height), x = o.getContext('2d', { willReadFrequently: !doc.sel.soft }); x.setTransform(...toPx(s, c)); drawSurface(x, doc.sel);
  if (!doc.sel.soft) { x.setTransform(1, 0, 0, 1, 0, 0); const im = x.getImageData(0, 0, c.width, c.height), d = im.data; for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 128 ? 255 : 0; x.putImageData(im, 0, 0); }
  return o;
}

// ---------- Masques ----------
S.maskEdit = null; S.maskAlone = false; S.quick = false; S.brush.reveal = false;
const maskNode = () => { const n = S.maskEdit && S.sel.has(S.maskEdit) && nodeOf(S.maskEdit); return n?.mask ? n : null; };
function giveMask(n) {
  let s;
  if (n.type === 'pixel') { const c = canvasOf(n); s = { bmp: addBitmap(newCanvas(c.width, c.height)), w: n.w, h: n.h, m: [...n.m] }; }
  else {
    const b = unionBox([...doc.boards, bounds(n)]), k = Math.min(1, 4096 / Math.max(b.w, b.h));
    s = { bmp: addBitmap(newCanvas(b.w * k, b.h * k)), w: b.w, h: b.h, m: mTrans(b.x, b.y) };
  }
  n.mask = { ...s, on: true, density: 1, feather: 0 };
  if (doc.sel) editSurface(n.mask, (x, c) => { x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-out'; x.drawImage(selFor(n.mask, c), 0, 0); });
}
function addMask() {
  const n = sels().at(-1); if (!n) return toast('Sélectionne un calque à masquer');
  if (n.mask) { S.maskEdit = n.id; setTool('brush'); return; }
  const from = !!doc.sel; giveMask(n); if (from) doc.sel = null;
  S.sel = new Set([n.id]); S.maskEdit = n.id; S.brush.reveal = false; if (!from) setTool('brush'); commit('Masque de fusion');
}
const withMask = fn => () => { const n = maskNode() || sels().find(q => q.mask); if (!n) return toast('Ce calque n’a pas de masque'); fn(n); };
const invertSurface = s => editSurface(s, (x, c) => { x.globalCompositeOperation = 'source-out'; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); });
const invertMask = withMask(n => { invertSurface(n.mask); commit('Inverser le masque'); });
const removeMask = withMask(n => { delete n.mask; S.maskEdit = null; S.maskAlone = false; commit('Supprimer le masque'); });
const applyMaskCmd = withMask(n => {
  if (n.type !== 'pixel') return toast('Seul un calque pixel peut absorber son masque. Pixellise d’abord l’objet.');
  if (n.mask.on !== false) editSurface(n, (x, c) => { x.setTransform(...toPx(n, c)); maskOut(x, n.mask, 1); });
  delete n.mask; S.maskEdit = null; S.maskAlone = false; commit('Appliquer le masque');
});
const maskToSel = withMask(n => { const s = { bmp: n.mask.bmp, w: n.mask.w, h: n.mask.h, m: [...n.mask.m], soft: true }; S.maskEdit = null; setSelection(Math.abs(s.m[1]) > 1e-6 ? { ...resample(s), soft: true } : s, true, 'Sélection depuis le masque'); });
function resample(s) { const b = mapBox({ x: 0, y: 0, w: s.w, h: s.h }, s.m), c = newCanvas(b.w, b.h), o = { bmp: null, w: b.w, h: b.h, m: mTrans(b.x, b.y) }, x = c.getContext('2d'); x.setTransform(...toPx(o, c)); drawSurface(x, s); o.bmp = addBitmap(c); return o; }

// ---------- Cible du pinceau : calque, masque ou masque rapide ----------
function paintTarget(kind, p) {
  if (S.quick) {
    if ((kind === 'clone' || kind === 'heal')) { toast('Cet outil ne peint pas dans une sélection'); return null; }
    if (!doc.sel) doc.sel = blankSel(p); doc.sel.soft = true; return { T: doc.sel, erase: kind === 'eraser', black: true }; // peinte au pinceau : bord progressif
  }
  const k = maskNode();
  if (k) {
    if ((kind === 'clone' || kind === 'heal')) { toast('Cet outil ne peint pas dans un masque'); return null; }
    if (k.locked || k.hidden) { toast('Ce calque est verrouillé ou caché'); return null; }
    return { T: k.mask, erase: kind === 'eraser' || S.brush.reveal, black: true };
  }
  let n = autoPixel(p);
  if (!n) {
    if (kind !== 'brush') { toast('Aucun calque pixel : peins d’abord avec le pinceau'); return null; }
    n = newPixelLayer(doc.boards.find(q => inBox(q, p)) || doc.boards[0]); S.sel = new Set([n.id]); S.pts.clear();
  }
  if (n.locked || n.hidden) { toast('Ce calque est verrouillé ou caché'); return null; }
  return { T: n, erase: kind === 'eraser' };
}

// ---------- Sélection pixel ----------
S.selMode = 'new'; S.selShape = 'rect'; S.selFeather = 0; S.wand = { tol: 32, contig: true, all: true, mode: 'add' }; // la baguette ajoute chaque zone cliquée à la sélection
// Calque pixel visé par les outils rouges sans avoir à le choisir : celui sélectionné, sinon le dernier utilisé
// s'il touche la zone, sinon le plus haut qui touche la zone (ou le point cliqué), sinon le dernier utilisé ou le plus haut.
// Il devient le calque sélectionné, pour qu'on voie lequel est touché.
S.lastPx = null;
// Cadre de ce qui est vraiment sélectionné (la surface de la sélection couvre souvent tout le plan)
function selBox() {
  const s = doc.sel, c = canvasOf(s); if (!c) return null;
  const f = Math.min(1, 256 / Math.max(c.width, c.height)), t = newCanvas(Math.max(1, Math.round(c.width * f)), Math.max(1, Math.round(c.height * f))), x = t.getContext('2d', { willReadFrequently: true });
  x.drawImage(c, 0, 0, t.width, t.height); const d = x.getImageData(0, 0, t.width, t.height).data; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let j = 0; j < t.height; j++) for (let i = 0; i < t.width; i++) if (d[(j * t.width + i) * 4 + 3]) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
  if (x1 < 0) return null; const kx = s.w / t.width, ky = s.h / t.height;
  return { x: s.m[4] + x0 * kx, y: s.m[5] + y0 * ky, w: (x1 - x0 + 1) * kx, h: (y1 - y0 + 1) * ky };
}
function autoPixel(p) {
  const ok = n => n?.type === 'pixel' && !n.hidden && !n.locked, cur = selected().find(ok);
  if (cur) { S.lastPx = cur.id; return cur; }
  if (selected().some(n => n.type === 'pixel')) return null; // calque choisi mais caché ou verrouillé : on ne touche pas aux autres
  const z = doc.sel ? selBox() : p ? { x: p.x, y: p.y, w: 0, h: 0 } : null;
  // « touche la zone » : des pixels sont peints dans la zone (les calques couvrent souvent tout le plan)
  const hit = n => {
    if (!z) return false; const c = canvasOf(n); if (!c) return false;
    const k = c.width / n.w, x0 = Math.floor((z.x - n.m[4]) * k), y0 = Math.floor((z.y - n.m[5]) * k), w = Math.max(1, Math.ceil(z.w * k)), h = Math.max(1, Math.ceil(z.h * k));
    const ax = Math.max(0, x0), ay = Math.max(0, y0), bx = Math.min(c.width, x0 + w), by = Math.min(c.height, y0 + h); if (bx <= ax || by <= ay) return false;
    const t = newCanvas(Math.min(64, bx - ax), Math.min(64, by - ay)), x = t.getContext('2d', { willReadFrequently: true });
    x.drawImage(c, ax, ay, bx - ax, by - ay, 0, 0, t.width, t.height); const d = x.getImageData(0, 0, t.width, t.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false;
  };
  const px = []; eachNode(n => { if (ok(n)) px.push(n); }); px.reverse();
  const last = px.find(n => n.id === S.lastPx), n = (last && hit(last) ? last : px.find(hit)) || last || px[0];
  if (n) { S.lastPx = n.id; S.sel = new Set([n.id]); S.pts?.clear(); }
  return n || null;
}
function selArea(p) {
  const px = selected().filter(n => n.type === 'pixel').map(bounds), b = (p && doc.boards.find(q => inBox(q, p))) || doc.boards[0];
  return unionBox([{ x: b.x, y: b.y, w: b.w, h: b.h }, ...px, doc.sel && area(doc.sel)]);
}
function blankSel(p) { // assez fine pour les photos plus denses que le document
  const b = selArea(p), n = selected().find(q => q.type === 'pixel'), c = canvasOf(n), k = Math.min(c ? clamp(c.width / n.w, 1, 3) : 1, 6000 / Math.max(b.w, b.h));
  return { bmp: addBitmap(newCanvas(b.w * k, b.h * k)), w: b.w, h: b.h, m: mTrans(b.x, b.y) };
}
const isEmpty = c => { const s = newCanvas(Math.min(c.width, 400), Math.min(c.height, 400)), x = s.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, s.width, s.height); const d = x.getImageData(0, 0, s.width, s.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return false; return true; };
function setSelection(s, invert, label) {
  if (invert) invertSurface(s);
  doc.sel = s && !isEmpty(canvasOf(s)) ? s : null; commit(label);
  if (s && !doc.sel) toast('Aucun pixel sélectionné');
}
// draw(ctx) remplit la nouvelle zone en coordonnées du document ; mode : new, add, sub, int
function combine(draw, mode, p, label, feather = S.selFeather) {
  const s = blankSel(p), c = canvasOf(s), x = c.getContext('2d'), M = toPx(s, c); let part = newCanvas(c.width, c.height), y = part.getContext('2d');
  y.setTransform(...M); y.fillStyle = '#000'; draw(y, part);
  if (feather > 0) { const f = newCanvas(c.width, c.height), z = f.getContext('2d'); z.filter = `blur(${feather * M[0]}px)`; z.drawImage(part, 0, 0); part = f; }
  if (doc.sel && mode !== 'new') { x.save(); x.setTransform(...M); drawSurface(x, doc.sel); x.restore(); x.globalCompositeOperation = { add: 'source-over', sub: 'destination-out', int: 'destination-in' }[mode]; }
  else if (mode === 'sub' || mode === 'int') { toast('Commence par créer une sélection'); return; }
  x.drawImage(part, 0, 0); s.soft = feather > 0 || (mode !== 'new' && !!doc.sel?.soft); setSelection(s, false, label);
}
const selMode = (e, def = S.selMode) => e.shiftKey && e.altKey ? 'int' : e.shiftKey ? 'add' : e.altKey ? 'sub' : def;
const deselect = () => { if (doc.sel) { doc.sel = null; S.quick = false; commit('Désélectionner'); } };
const hasSel = () => doc.sel || (toast('Fais d’abord une sélection avec les outils rouges'), null);

// o[key] : mode de la sélection (partagé par le rectangle et le lasso ; la baguette a le sien)
const selOpts = (o = S, key = 'selMode') => [
  el('div', { class: 'seg' }, [['new', 'Nouvelle'], ['add', 'Ajouter'], ['sub', 'Retirer'], ['int', 'Croiser']].map(([k, l]) => el('button', { type: 'button', style: 'padding:4px 9px', 'aria-pressed': String(o[key] === k), onclick: () => { o[key] = k; refresh(); } }, l))),
  num('Contour progressif', S.selFeather, v => { S.selFeather = v; refresh(); }, { min: 0, max: 500 }),
  ...clearBtns(),
  doc?.sel && el('button', { class: 'btn', title: 'Enlève la zone sélectionnée (Échap ou Ctrl+Maj+A)', onclick: deselect }, 'Désélectionner'),
].filter(Boolean);
// Supprimer dedans / dehors : sur les outils rouges (sauf le tampon), seulement quand une zone est sélectionnée
function clearBtns() {
  return doc?.sel ? [el('button', { class: 'btn', title: 'Efface les pixels dans la zone (Suppr)', onclick: () => clearCmd(false) }, 'Supprimer dedans'),
    el('button', { class: 'btn', title: 'Efface les pixels hors de la zone (Maj+Suppr)', onclick: () => clearCmd(true) }, 'Supprimer dehors')] : [];
}
tools.marquee = {
  name: 'Rectangle de sélection', key: 'u', cursor: 'crosshair', pix: true, help: 'Maj ajoute, Alt retire. Un clic simple désélectionne.',
  opts: () => [el('div', { class: 'seg' }, [['rect', 'Rectangle'], ['ellipse', 'Ellipse']].map(([k, l]) => el('button', { type: 'button', style: 'padding:4px 9px', 'aria-pressed': String(S.selShape === k), onclick: () => { S.selShape = k; refresh(); } }, l))), ...selOpts()],
  down(e, p) { D = { p0: p, b: null, mode: selMode(e), sq: !e.shiftKey, ce: !e.altKey }; },
  move(e, p) {
    if (!D) return; if (!e.shiftKey) D.sq = true; if (!e.altKey) D.ce = true; // Maj et Alt relâchées puis reprises : proportions et centre
    let w = p.x - D.p0.x, h = p.y - D.p0.y; if (D.sq && e.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(h)); w = m * (Math.sign(w) || 1); h = m * (Math.sign(h) || 1); }
    D.b = D.ce && e.altKey ? { x: D.p0.x - Math.abs(w), y: D.p0.y - Math.abs(h), w: 2 * Math.abs(w), h: 2 * Math.abs(h) } : boxOf([D.p0, { x: D.p0.x + w, y: D.p0.y + h }]);
    hint(`${Math.round(D.b.w)} × ${Math.round(D.b.h)}`); refresh({ ui: false });
  },
  up(e, p) {
    const d = D; D = null; hint(); if (!d) return; if (!d.b || (d.b.w * S.view.z < 3 && d.b.h * S.view.z < 3)) { d.mode === 'new' ? deselect() : refresh(); return; }
    const b = S.selShape === 'rect' ? { x: Math.round(d.b.x), y: Math.round(d.b.y), w: Math.max(1, Math.round(d.b.w)), h: Math.max(1, Math.round(d.b.h)) } : d.b;
    combine(x => x.fill(this.path(b)), d.mode, d.p0, 'Sélection');
  },
  path(b) { const q = new Path2D(); S.selShape === 'rect' ? q.rect(b.x, b.y, b.w, b.h) : q.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, 7); return q; },
  overlay(ctx) { if (D?.b) { const a = toScr(D.b); antStroke(ctx, this.path({ ...a, w: D.b.w * S.view.z, h: D.b.h * S.view.z })); } },
};
tools.lasso = {
  name: 'Lasso', key: 'q', cursor: 'crosshair', pix: true, help: 'Glisse pour tracer à main levée, ou clique point par point. Entrée ferme la zone.', opts: () => [...selOpts(), tools.lasso.pts && el('button', { class: 'btn', onclick: () => tools.lasso.finish() }, 'Fermer la zone')].filter(Boolean),
  pts: null, mode: 'new',
  down(e, p) {
    if (!this.pts) { this.pts = [p]; this.mode = selMode(e); }
    else { if (e.dbl || (this.pts.length > 2 && dist(toScr(this.pts[0]), toScr(p)) < 9)) { this.finish(); return; } this.pts.push(p); }
    D = { n: this.pts.length, p0: p };
  },
  move(e, p) { if (!D) return; if (dist(p, this.pts.at(-1)) * S.view.z > 2) this.pts.push(p); refresh({ ui: false }); },
  up() { const d = D; D = null; if (!d || !this.pts) return; if (this.pts.length - d.n > 6) this.finish(); else refresh(); },
  hover(p) { this.at = p; if (this.pts) refresh({ ui: false }); return 'crosshair'; },
  finish() { const q = this.pts; this.pts = null; D = null; if (!q || q.length < 3) { refresh(); return; } combine(x => { x.beginPath(); q.forEach((a, i) => i ? x.lineTo(a.x, a.y) : x.moveTo(a.x, a.y)); x.fill(); }, this.mode, q[0], 'Lasso'); },
  overlay(ctx) { if (!this.pts) return; const q = new Path2D(); [...this.pts, ...(D || !this.at ? [] : [this.at])].map(toScr).forEach((a, i) => i ? q.lineTo(a.x, a.y) : q.moveTo(a.x, a.y)); antStroke(ctx, q); if (!D) dot(ctx, toScr(this.pts[0]), 4, '#fff', ROUGE); },
  leave() { this.pts = null; },
};
tools.wand = {
  name: 'Baguette magique', key: 'f', cursor: 'crosshair', pix: true, help: 'Chaque clic ajoute la couleur cliquée à la sélection. Alt retire. Ctrl+Maj+A repart de zéro.',
  opts: () => [...selOpts(S.wand, 'mode'), num('Tolérance', S.wand.tol, v => { S.wand.tol = Math.round(v); refresh(); }, { min: 0, max: 255 }), ...[['contig', 'Pixels voisins'], ['all', 'Tous les calques']].map(([k, l]) => el('label', { class: 'case' }, el('input', { type: 'checkbox', checked: S.wand[k], onchange: e => { S.wand[k] = e.target.checked; refresh(); } }), l))],
  down(e, p) {
    const n = S.wand.all ? null : autoPixel(p); if (!S.wand.all && !n) return toast('Aucun calque pixel : coche « Tous les calques »');
    combine((x, part) => {
      const M = x.getTransform(), W = part.width, H = part.height, src = newCanvas(W, H), s = src.getContext('2d', { willReadFrequently: true }); drawDoc(s, [M.a, M.b, M.c, M.d, M.e, M.f], S.wand.all ? {} : { bg: false, nodes: [{ ...n, mask: null, opacity: 1, blend: 'normal', fx: [] }] });
      const q = app([M.a, M.b, M.c, M.d, M.e, M.f], p), hit = flood(s.getImageData(0, 0, W, H).data, W, H, Math.floor(q.x), Math.floor(q.y), S.wand.tol, S.wand.contig); if (!hit) return;
      const im = x.createImageData(W, H); for (let i = 0; i < hit.length; i++) if (hit[i]) im.data[i * 4 + 3] = 255; x.putImageData(im, 0, 0);
    }, selMode(e, S.wand.mode || 'add'), p, 'Baguette magique');
  },
};
function flood(d, W, H, x, y, tol, contig) {
  if (x < 0 || y < 0 || x >= W || y >= H) return null;
  const o = (y * W + x) * 4, r = d[o], g = d[o + 1], b = d[o + 2], a = d[o + 3], out = new Uint8Array(W * H);
  const ok = i => { const k = i * 4; if (a === 0 && d[k + 3] === 0) return true; return Math.abs(d[k] - r) <= tol && Math.abs(d[k + 1] - g) <= tol && Math.abs(d[k + 2] - b) <= tol && Math.abs(d[k + 3] - a) <= tol; };
  if (!contig) { for (let i = 0; i < out.length; i++) if (ok(i)) out[i] = 1; return out; }
  const st = [y * W + x];
  while (st.length) { // remplissage par lignes
    let i = st.pop(); if (out[i]) continue; const row = Math.floor(i / W) * W; let l = i, R = i; while (l > row && !out[l - 1] && ok(l - 1)) l--; while (R < row + W - 1 && !out[R + 1] && ok(R + 1)) R++;
    for (let k = l; k <= R; k++) out[k] = 1;
    for (const s of [-W, W]) { let run = false; for (let k = l + s; k <= R + s; k++) { if (k < 0 || k >= out.length) break; const h = !out[k] && ok(k); if (h && !run) st.push(k); run = h; } }
  }
  return out;
}

// Étendre, contracter, lisser
function growSel(r) {
  if (!hasSel() || !r) return; const s = { ...doc.sel }, k = canvasOf(s).width / s.w, R = Math.abs(r) * k; if (r < 0) invertSurface(s);
  editSurface(s, (x, c) => { const o = newCanvas(c.width, c.height); o.getContext('2d').drawImage(c, 0, 0); for (const f of [1, .5]) { const n = Math.max(12, Math.ceil(R * 5 * f)); for (let i = 0; i < Math.min(n, 180); i++) { const a = i / Math.min(n, 180) * 2 * Math.PI; x.drawImage(o, Math.cos(a) * R * f, Math.sin(a) * R * f); } } });
  if (r < 0) invertSurface(s); setSelection(s, false, r > 0 ? 'Étendre la sélection' : 'Contracter la sélection');
}
function blurSel(r, hard, label) {
  if (!hasSel() || !(r > 0)) return; const s = { ...doc.sel, soft: !hard }, k = canvasOf(s).width / s.w;
  editSurface(s, (x, c) => { const o = newCanvas(c.width, c.height); o.getContext('2d').drawImage(c, 0, 0); x.clearRect(0, 0, c.width, c.height); x.filter = `blur(${r * k}px)`; x.drawImage(o, 0, 0); if (hard) { const im = x.getImageData(0, 0, c.width, c.height), d = im.data; for (let i = 3; i < d.length; i += 4) d[i] = clamp((d[i] - 127) * 6 + 127, 0, 255); x.putImageData(im, 0, 0); } });
  setSelection(s, false, label);
}
function selFromLayer() {
  const ns = selected().filter(n => n.type !== 'adjust'); if (!ns.length) return toast('Sélectionne un calque');
  const b = unionBox([selArea(), ...ns.map(bounds)]), s = blankSel(), c = newCanvas(canvasOf(s).width / s.w * b.w, canvasOf(s).height / s.h * b.h), o = { w: b.w, h: b.h, m: mTrans(b.x, b.y) };
  drawDoc(c.getContext('2d'), toPx(o, c), { bg: false, nodes: ns }); o.bmp = addBitmap(c); o.soft = true; setSelection(o, false, 'Sélectionner le contenu');
}
// Contour vectoriel : suit le bord des pixels puis simplifie en Bézier
function selToPath() {
  if (!hasSel()) return; const s = doc.sel, c = canvasOf(s), subs = mapSubs(traceAlpha(c), mul(s.m, mScale(s.w / c.width, s.h / c.height)));
  if (!subs.length) return toast('Zone trop petite pour en faire un tracé');
  const n = addNode({ ...mkPath(subs, [newFill()], [], 'Tracé de la sélection'), rule: 'evenodd' }); doc.sel = null; S.sel = new Set([n.id]); setTool('select'); commit('Convertir la sélection en tracé');
}
// Suppr : vide la zone sélectionnée ; outside : vide tout ce qui est hors de la zone. Renvoie false si rien à faire
function clearPixels(outside = false, force = false) {
  if (!doc.sel) return false; const k = maskNode(); let ns = k ? [k.mask] : sels().filter(n => n.type === 'pixel');
  // aucun calque pixel choisi : on prend celui de la zone, sauf si Suppr vise des objets vectoriels sélectionnés
  if (!ns.length && (force || !S.sel.size || tools[S.tool]?.px || tools[S.tool]?.pix)) { const n = autoPixel(); if (n) ns = [n]; }
  if (!ns.length) return false;
  if (ns.some(n => n.locked)) { toast('Ce calque est verrouillé'); return true; }
  ns.forEach(s => editSurface(s, (x, c) => {
    let t = selFor(s, c);
    if (outside) { const y = t.getContext('2d'); y.setTransform(1, 0, 0, 1, 0, 0); y.globalCompositeOperation = 'source-out'; y.fillStyle = '#000'; y.fillRect(0, 0, c.width, c.height); }
    if (!k) x.globalCompositeOperation = 'destination-out'; x.drawImage(t, 0, 0);
  }));
  commit(outside ? (k ? 'Masquer hors de la sélection' : 'Effacer hors de la sélection') : (k ? 'Masquer la sélection' : 'Effacer la sélection')); return true;
}
// Boutons de menu et d'options : préviennent s'il manque la sélection ou le calque pixel
function clearCmd(outside) { if (hasSel() && !clearPixels(outside, true)) toast('Aucun calque pixel à effacer'); }
function fillPixels() {
  const k = maskNode(); let n = k ? null : autoPixel(); if (!k && !n) { n = newPixelLayer(); S.sel = new Set([n.id]); }
  const s = k ? k.mask : n; if (s.locked) return toast('Ce calque est verrouillé');
  editSurface(s, (x, c) => { const t = doc.sel ? selFor(s, c) : newCanvas(c.width, c.height), y = t.getContext('2d'); y.setTransform(1, 0, 0, 1, 0, 0); if (doc.sel) y.globalCompositeOperation = 'source-in'; y.fillStyle = k ? '#000' : col(S.brush.color); y.fillRect(0, 0, c.width, c.height); if (k && S.brush.reveal) x.globalCompositeOperation = 'destination-out'; x.drawImage(t, 0, 0); }); commit('Remplir');
}
function layerVia(cut) {
  if (!hasSel()) return; const n = autoPixel(); if (!n) return toast('Aucun calque pixel à copier');
  const o = freshIds(clone(n)); o.name = n.name + (cut ? ' (découpé)' : ' (copie)'); delete o.mask;
  editSurface(o, (x, c) => { x.globalCompositeOperation = 'destination-in'; x.drawImage(selFor(o, c), 0, 0); }); if (isEmpty(canvasOf(o))) return toast('Ce calque est vide dans la sélection');
  if (cut) { if (n.locked) return toast('Ce calque est verrouillé'); editSurface(n, (x, c) => { x.globalCompositeOperation = 'destination-out'; x.drawImage(selFor(n, c), 0, 0); }); }
  const q = locate(n.id); q.list.splice(q.i + 1, 0, o); doc.sel = null; S.sel = new Set([o.id]); commit(cut ? 'Calque par découpe' : 'Calque par copie');
}
function toggleQuick() { S.quick = !S.quick; if (S.quick) { S.maskEdit = null; if (!tools[S.tool].px) setTool('brush'); toast('Masque rapide : le pinceau sélectionne, la gomme retire'); } else if (doc.sel && isEmpty(canvasOf(doc.sel))) doc.sel = null; refresh(); }

CMD.push(
  C('pall', 'Sélectionner tout le plan', () => { const b = doc.boards[0]; combine(x => x.fillRect(b.x, b.y, b.w, b.h), 'new', b, 'Tout sélectionner', 0); }),
  C('pnone', 'Désélectionner', deselect, 'ctrl+shift+a'), C('pinv', 'Intervertir la sélection', () => { if (hasSel()) setSelection({ ...doc.sel }, true, 'Intervertir'); }, 'ctrl+i'),
  C('pgrow', 'Étendre la sélection…', () => hasSel() && ask('Étendre de (px)', 4, v => growSel(Math.abs(v)))), C('pshrink', 'Contracter la sélection…', () => hasSel() && ask('Contracter de (px)', 4, v => growSel(-Math.abs(v)))),
  C('pfeather', 'Adoucir le bord…', () => hasSel() && ask('Rayon d’adoucissement (px)', 8, v => blurSel(v, false, 'Adoucir le bord'))), C('psmooth', 'Lisser la sélection…', () => hasSel() && ask('Rayon de lissage (px)', 4, v => blurSel(v, true, 'Lisser la sélection'))),
  C('player', 'Sélectionner le contenu du calque', selFromLayer), C('pquick', 'Masque rapide', toggleQuick), C('ppath', 'Convertir en tracé vectoriel', selToPath),
  C('pclear', 'Supprimer dans la sélection', () => clearCmd(false)), C('pclearout', 'Supprimer hors de la sélection', () => S.tool === 'direct' && S.pts.size ? deleteSegments() : clearCmd(true), 'shift+delete'), // Maj+Suppr avec des points choisis : supprime le segment
  C('pfill', 'Remplir avec la couleur du pinceau', fillPixels), C('pcopy', 'Nouveau calque par copie', () => layerVia(false)), C('pcut', 'Nouveau calque par découpe', () => layerVia(true)),
  C('mask', 'Ajouter un masque de fusion', addMask), C('maskinv', 'Inverser le masque', invertMask), C('masksel', 'Sélection depuis le masque', maskToSel), C('maskapply', 'Appliquer le masque', applyMaskCmd), C('maskdel', 'Supprimer le masque', removeMask),
);
addEventListener('keydown', e => {
  if (typing(e) || document.querySelector('dialog[open], .pop')) return; const L = tools.lasso, stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (L.pts && e.key === 'Enter') { stop(); L.finish(); } else if (L.pts && e.key === 'Escape') { stop(); L.pts = null; D = null; refresh(); } else if (L.pts && e.key === 'Backspace') { stop(); L.pts.pop(); if (!L.pts.length) L.pts = null; refresh(); }
  else if (e.key === 'Escape' && !D && doc?.sel && !S.quick && !S.maskEdit && (tools[S.tool]?.pix || tools[S.tool]?.px)) { stop(); deselect(); } // Échap enlève la zone sélectionnée
  else if (e.key === 'Escape' && !D && (S.maskEdit || S.quick)) { stop(); if (S.quick) toggleQuick(); S.maskEdit = null; S.maskAlone = false; refresh(); }
  else if (e.key.toLowerCase() === 'x' && !e.ctrlKey && !e.metaKey && !e.altKey && maskNode()) { stop(); S.brush.reveal = !S.brush.reveal; refresh(); }
}, true);

// ---------- Affichage : bord animé, voile rouge ----------
let antPhase = 0, antPat = null; const antCache = { bmp: null, path: null, n: 0 };
function antStroke(ctx, path) { // rayures en diagonale : l'animation ne dépend pas du sens des segments
  if (!antPat) { const c = newCanvas(8, 8), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 8, 8); x.fillStyle = '#000'; for (let y = 0; y < 8; y++) for (let i = 0; i < 4; i++) x.fillRect((i + y) % 8, y, 1, 1); antPat = ctx.createPattern(c, 'repeat'); }
  antPat.setTransform(new DOMMatrix([1, 0, 0, 1, antPhase, 0])); ctx.save(); ctx.strokeStyle = antPat; ctx.lineWidth = 1.25; ctx.setLineDash([]); ctx.stroke(path); ctx.restore();
}
function antPath() {
  const s = doc.sel, c = canvasOf(s); if (!c) return null; if (antCache.bmp === s.bmp) return antCache;
  const W = c.width, H = c.height, d = c.getContext('2d').getImageData(0, 0, W, H).data, on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3] > 127, p = new Path2D(); let n = 0;
  for (let y = 0; y <= H; y++) for (let x = 0, s0 = -1; x <= W; x++) { const e = x < W && on(x, y) !== on(x, y - 1); if (e && s0 < 0) s0 = x; if (!e && s0 >= 0) { p.moveTo(s0, y); p.lineTo(x, y); s0 = -1; n++; } }
  for (let x = 0; x <= W; x++) for (let y = 0, s0 = -1; y <= H; y++) { const e = y < H && on(x, y) !== on(x - 1, y); if (e && s0 < 0) s0 = y; if (!e && s0 >= 0) { p.moveTo(x, s0); p.lineTo(x, y); s0 = -1; n++; } }
  Object.assign(antCache, { bmp: s.bmp, path: p, n }); return antCache;
}
function veil(ctx, s, invert) { // voile rouge sur les zones cachées ou non sélectionnées
  const t = newCanvas(ctx.canvas.width, ctx.canvas.height), x = t.getContext('2d'), V = ctx.getTransform(), k = V.a, { z, x: vx, y: vy } = S.view;
  x.setTransform(z * k, 0, 0, z * k, vx * k, vy * k); drawSurface(x, s);
  x.globalCompositeOperation = invert ? 'source-out' : 'source-in'; x.fillStyle = ROUGE;
  if (invert) { const b = area(s); x.fillRect(b.x, b.y, b.w, b.h); } else { x.setTransform(1, 0, 0, 1, 0, 0); x.fillRect(0, 0, t.width, t.height); }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = .45; ctx.drawImage(t, 0, 0); ctx.restore();
}
function pixelOverlay(ctx) {
  const n = maskNode();
  if (n && S.maskAlone) { const { z, x, y } = S.view; ctx.save(); ctx.transform(z, 0, 0, z, x, y); ctx.save(); ctx.transform(...n.mask.m); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, n.mask.w, n.mask.h); ctx.restore(); drawSurface(ctx, n.mask); ctx.restore(); }
  else if (n) veil(ctx, n.mask, false);
  if (!doc.sel) return;
  if (S.quick) { veil(ctx, doc.sel, true); return; }
  const a = antPath(); if (!a) return; const c = canvasOf(doc.sel), z = S.view.z, o = toScr(area(doc.sel)), q = new Path2D();
  q.addPath(a.path, new DOMMatrix([doc.sel.w / c.width * z, 0, 0, doc.sel.h / c.height * z, o.x, o.y])); antStroke(ctx, q);
}
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setInterval(() => {
  if (!doc || document.hidden || !(tools.lasso.pts || (tools.marquee === tools[S.tool] && D?.b) || (doc.sel && !S.quick && antCache.n < 6000))) return;
  antPhase = (antPhase + 1) % 8; if (!raf) paintOverlay();
}, 90);

// ---------- Niveaux et courbes : une table de 256 tons par couche ----------
const LV0 = { lo: 0, gam: 1, hi: 255, olo: 0, ohi: 255 };
function curveFn(pts) { // cubique monotone : pas de rebond entre deux points
  const p = [...pts].sort((a, b) => a[0] - b[0]), n = p.length; if (n === 1) return () => p[0][1];
  const s = [], m = []; for (let i = 0; i < n - 1; i++) s.push((p[i + 1][1] - p[i][1]) / Math.max(1e-6, p[i + 1][0] - p[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? s[0] : i === n - 1 ? s[n - 2] : s[i - 1] * s[i] <= 0 ? 0 : (s[i - 1] + s[i]) / 2);
  s.forEach((v, i) => { if (!v) { m[i] = m[i + 1] = 0; return; } const a = m[i] / v, b = m[i + 1] / v, r = a * a + b * b; if (r > 9) { const t = 3 / Math.sqrt(r); m[i] = t * a * v; m[i + 1] = t * b * v; } });
  return x => { if (x <= p[0][0]) return p[0][1]; if (x >= p[n - 1][0]) return p[n - 1][1]; let i = 0; while (x > p[i + 1][0]) i++; const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, u = 1 - t; return clamp((1 + 2 * t) * u * u * p[i][1] + t * u * u * h * m[i] + t * t * (3 - 2 * t) * p[i + 1][1] - t * t * u * h * m[i + 1], 0, 1); };
}
const flatCurve = c => !c || (c.length === 2 && c.every(p => Math.abs(p[0] - p[1]) < 1e-4) && c.some(p => p[0] === 0) && c.some(p => p[0] === 1));
const luts = new Map(); let lutHost = null;
// Renvoie « url(#…) » vers un filtre SVG, utilisable par le canevas comme par l'export
function lutCss(a) {
  const L = { ...LV0, ...a?.levels }, c = a?.curves || {}, plain = Object.keys(LV0).every(k => L[k] === LV0[k]) && ['rgb', 'r', 'g', 'b'].every(k => flatCurve(c[k])); if (plain) return '';
  const key = JSON.stringify([L, c]); let id = luts.get(key);
  if (!id) {
    if (!lutHost) { lutHost = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); lutHost.setAttribute('style', 'position:absolute;width:0;height:0'); lutHost.setAttribute('aria-hidden', 'true'); document.body.append(lutHost); }
    id = 'lut' + uid(); const all = flatCurve(c.rgb) ? null : curveFn(c.rgb);
    const table = k => { const f = flatCurve(c[k]) ? null : curveFn(c[k]); return Array.from({ length: 256 }, (_, i) => { let v = clamp((i - L.lo) / Math.max(1, L.hi - L.lo), 0, 1) ** (1 / L.gam); v = (L.olo + v * (L.ohi - L.olo)) / 255; if (all) v = all(v); if (f) v = f(v); return +clamp(v, 0, 1).toFixed(4); }).join(' '); };
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'filter'); t.id = id; for (const [k, v] of Object.entries({ x: '0', y: '0', width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' })) t.setAttribute(k, v);
    const ct = document.createElementNS('http://www.w3.org/2000/svg', 'feComponentTransfer'); for (const k of ['r', 'g', 'b']) { const f = document.createElementNS('http://www.w3.org/2000/svg', 'feFunc' + k.toUpperCase()); f.setAttribute('type', 'table'); f.setAttribute('tableValues', table(k)); ct.append(f); }
    t.append(ct); lutHost.append(t); luts.set(key, id); if (luts.size > 80) { const [k0, i0] = luts.entries().next().value; luts.delete(k0); document.getElementById(i0)?.remove(); }
  } else { luts.delete(key); luts.set(key, id); }
  return `url(#${id})`;
}
const lutDefs = body => [...new Set([...body.matchAll(/url\(#(lut\w+)\)/g)].map(m => m[1]))].map(i => { const f = document.getElementById(i); return f ? new XMLSerializer().serializeToString(f) : ''; }).join('');

const histo = { key: null, d: null };
function histogram(n) { // tons d'entrée du réglage, par couche
  const key = n.type === 'pixel' ? n.bmp : hist.cur + n.id; if (histo.key === key) return histo.d;
  const c = newCanvas(200, 200), x = c.getContext('2d', { willReadFrequently: true });
  if (n.type === 'pixel') x.drawImage(canvasOf(n), 0, 0, 200, 200); else { let t = n; for (let p = locate(n.id)?.parent; p; p = locate(p.id)?.parent) t = p; const b = doc.boards[0]; drawDoc(x, [200 / b.w, 0, 0, 200 / b.h, -b.x * 200 / b.w, -b.y * 200 / b.h], { boards: [b], nodes: doc.nodes.slice(0, doc.nodes.findIndex(q => q.id === t.id)) }); }
  const p = x.getImageData(0, 0, 200, 200).data, h = { r: new Float32Array(256), g: new Float32Array(256), b: new Float32Array(256), rgb: new Float32Array(256) };
  for (let i = 0; i < p.length; i += 4) { if (p[i + 3] < 8) continue; h.r[p[i]]++; h.g[p[i + 1]]++; h.b[p[i + 2]]++; h.rgb[Math.round(p[i] * .299 + p[i + 1] * .587 + p[i + 2] * .114)]++; }
  histo.key = key; histo.d = h; return h;
}
let curveCh = 'rgb';
const CH = [['rgb', 'RVB', 'var(--encre)'], ['r', 'Rouge', '#D8402F'], ['g', 'Vert', '#2E9B4F'], ['b', 'Bleu', '#3D74E0']];
const histoSvg = (h, H) => { const m = [...h].sort((a, b) => b - a)[4] || 1; return `<path class="histo" d="M0 ${H}${[...h].map((v, i) => `L${i} ${round(H - Math.min(1, Math.sqrt(v / m)) * H, 1)}`).join('')}L255 ${H}Z"/>`; };
const drag = (fn, end) => { holdUI(); addEventListener('pointermove', fn); addEventListener('pointerup', () => { removeEventListener('pointermove', fn); end?.(); }, { once: true }); };
function tonePanels(n) {
  const set = (k, v) => edit(k === 'levels' ? 'Niveaux' : 'Courbes', q => { q.adj = { ...ADJ0, ...q.adj, [k]: v }; }, isPixel), H = histogram(n);
  // Niveaux
  const L = { ...LV0, ...n.adj.levels }, g = el('div', { class: 'graphe' }), track = el('div', { class: 'butees' }); g.innerHTML = `<svg viewBox="0 0 255 70" preserveAspectRatio="none" aria-hidden="true">${histoSvg(H.rgb, 70)}</svg>`;
  const place = () => { const mid0 = L.lo + (L.hi - L.lo) * .5 ** L.gam; [L.lo, mid0, L.hi].forEach((v, i) => { track.children[i].style.left = v / 255 * 100 + '%'; }); };
  const step = (k, v) => { if (k === 'lo') L.lo = clamp(Math.round(v), 0, L.hi - 2); else if (k === 'hi') L.hi = clamp(Math.round(v), L.lo + 2, 255); else { const t = clamp((v - L.lo) / (L.hi - L.lo), .001, .999); L.gam = clamp(round(Math.log(t) / Math.log(.5), 2), .1, 9.99); } place(); set('levels', { ...L }); };
  [['lo', 'Noir', '#000'], ['gam', 'Gris moyen', '#888'], ['hi', 'Blanc', '#fff']].forEach(([k, l, c]) => { const b = el('button', { type: 'button', 'aria-label': `Butée ${l}`, title: l, 'data-k': 'bt' + k }); b.style.background = c; const pos = () => parseFloat(b.style.left) * 2.55;
    b.addEventListener('pointerdown', () => drag(q => { const r = track.getBoundingClientRect(); step(k, (q.clientX - r.left) / r.width * 255); })); b.addEventListener('keydown', e => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { e.preventDefault(); e.stopPropagation(); step(k, pos() + s * (e.shiftKey ? 10 : 1)); } }); track.append(b); }); place();
  const lv = (k, l, o) => num(l, L[k], v => { L[k] = v; if (L.hi < L.lo + 2) L.hi = Math.min(255, L.lo + 2); if (L.lo > L.hi - 2) L.lo = L.hi - 2; set('levels', { ...L }); }, { min: 0, max: 255, key: 'lv' + k, ...o });
  const auto = () => { const t = H.rgb.reduce((a, b) => a + b, 0) * .005; let a = 0, lo = 0, hi = 255; while (lo < 250 && (a += H.rgb[lo]) < t) lo++; a = 0; while (hi > lo + 4 && (a += H.rgb[hi]) < t) hi--; set('levels', { ...LV0, lo, hi }); };
  const levels = bloc('Niveaux', el('div', { class: 'rangee' }, el('button', { class: 'btn', onclick: auto }, 'Auto'), ib('undo', 'Remettre les niveaux à zéro', () => set('levels', null))), g, track, el('div', { class: 'grille' }, lv('lo', 'Noir'), lv('hi', 'Blanc'), lv('gam', 'Gamma', { min: .1, max: 9.99, step: .05 }), el('span'), lv('olo', 'Sortie noir'), lv('ohi', 'Sortie blanc')));
  // Courbes
  const color = CH.find(c => c[0] === curveCh)[2], pts = (n.adj.curves?.[curveCh] || [[0, 0], [1, 1]]).map(p => [...p]), box = el('div', { class: 'graphe courbe' }); let sel = -1;
  const save = () => set('curves', { ...n.adj.curves, [curveCh]: [...pts].sort((a, b) => a[0] - b[0]).map(p => p.map(v => round(v, 4))) });
  const at = e => { const r = box.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp(1 - (e.clientY - r.top) / r.height, 0, 1)]; };
  const drawC = () => {
    const f = curveFn(pts), y = v => round(255 - v * 255, 1); box.innerHTML = `<svg viewBox="0 0 255 255" preserveAspectRatio="none" aria-hidden="true">${histoSvg(H[curveCh], 255)}<path class="guide" d="M64 0V255M128 0V255M191 0V255M0 64H255M0 128H255M0 191H255M0 255L255 0"/><path class="trace" style="stroke:${color}" d="${Array.from({ length: 86 }, (_, i) => `${i ? 'L' : 'M'}${i * 3} ${y(f(i / 85))}`).join('')}"/></svg>`;
    pts.forEach((p, i) => { const b = el('button', { type: 'button', 'aria-label': `Point : entrée ${Math.round(p[0] * 255)}, sortie ${Math.round(p[1] * 255)}`, 'aria-pressed': String(i === sel), 'data-k': 'cp' + i }); b.style.left = p[0] * 100 + '%'; b.style.top = (1 - p[1]) * 100 + '%';
      b.addEventListener('pointerdown', e => { e.stopPropagation(); grab(i); }); b.addEventListener('dblclick', e => { e.stopPropagation(); cut(i); });
      b.addEventListener('keydown', e => { const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 1], ArrowDown: [1, -1] }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); p[d[0]] = clamp(p[d[0]] + d[1] / 255 * (e.shiftKey ? 10 : 1), 0, 1); hold = true; save(); drawC(); box.querySelectorAll('button')[i].focus(); hold = false; } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); cut(i); } }); box.append(b); });
  };
  const cut = i => { if (pts.length > 2) { pts.splice(i, 1); sel = -1; drawC(); save(); } };
  const grab = i => { sel = i; const p = pts[i]; let out = false; drawC(); drag(e => { const r = box.getBoundingClientRect(), q = at(e), o = pts.filter(z => z !== p), a = Math.max(-.004, ...o.filter(z => z[0] < p[0]).map(z => z[0])), b = Math.min(1.004, ...o.filter(z => z[0] > p[0]).map(z => z[0]));
    out = pts.length > 2 && (e.clientY < r.top - 30 || e.clientY > r.bottom + 30); p[0] = clamp(q[0], a + .004, b - .004); p[1] = q[1]; drawC(); save(); }, () => { if (out) cut(pts.indexOf(p)); }); };
  box.addEventListener('pointerdown', e => { if (e.target.tagName === 'BUTTON') return; const q = at(e); if (pts.some(p => Math.abs(p[0] - q[0]) < .02)) return; pts.push(q); pts.sort((a, b) => a[0] - b[0]); grab(pts.indexOf(q)); save(); });
  drawC();
  const curves = bloc('Courbes', ib('undo', 'Remettre les courbes à zéro', () => set('curves', null)), el('div', { class: 'seg', style: 'margin-bottom:8px' }, CH.map(([k, l]) => el('button', { type: 'button', 'aria-pressed': String(k === curveCh), onclick: () => { curveCh = k; refresh(); } }, l, !flatCurve(n.adj.curves?.[k]) && k !== curveCh ? ' •' : ''))), box, el('p', { class: 'vide', style: 'margin-top:6px' }, 'Clique pour ajouter un point. Double-clic pour le retirer.'));
  return [levels, curves];
}
function maskPanel(n) {
  const e = (k, l) => v => edit(l, q => { if (q.mask) q.mask[k] = v; }, q => q.id === n.id), on = maskNode()?.id === n.id, m = n.mask;
  return bloc('Masque de fusion', el('div', { class: 'rangee' }, ib(m.on === false ? 'eyeoff' : 'eye', m.on === false ? 'Activer le masque' : 'Désactiver le masque', () => e('on', 'Masque actif ou non')(m.on === false)), ib('trash', 'Supprimer le masque', () => removeMask())),
    el('div', { class: 'grille' }, el('button', { class: 'btn large' + (on ? ' plein' : ''), 'aria-pressed': String(on), onclick: () => { S.maskEdit = on ? null : n.id; S.maskAlone = false; if (!on) { S.quick = false; setTool('brush'); } refresh(); } }, on ? 'Terminer le masque' : 'Peindre le masque'),
      slider('Densité', Math.round(m.density * 100), v => e('density', 'Densité du masque')(v / 100), { unit: ' %' }), num('Adoucir', m.feather, e('feather', 'Adoucir le masque'), { min: 0, max: 500, key: 'mf' }), el('button', { class: 'btn', onclick: () => invertMask() }, 'Inverser')));
}
// Pastille du masque dans la liste des calques
function maskChip(n) {
  const on = maskNode()?.id === n.id, c = canvasOf(n.mask), b = el('button', { class: 'masque' + (n.mask.on === false ? ' coupe' : ''), type: 'button', 'aria-pressed': String(on), 'aria-label': 'Masque de ' + n.name, title: 'Peindre le masque. Maj + clic : désactiver. Alt + clic : l’afficher seul.' });
  if (c) { const t = newCanvas(40, 32), x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 40, 32); x.drawImage(c, 0, 0, 40, 32); b.append(t); }
  b.addEventListener('click', e => {
    if (e.shiftKey) { n.mask.on = n.mask.on === false; commit('Masque actif ou non'); return; }
    if (!S.sel.has(n.id)) S.sel = new Set([n.id]); S.quick = false;
    if (e.altKey) { S.maskAlone = !(on && S.maskAlone); S.maskEdit = n.id; refresh(); return; }
    S.maskEdit = on ? null : n.id; S.maskAlone = false; if (!on) setTool('brush'); refresh();
  });
  return b;
}
const paintOptions = () => S.quick ? [el('span', { class: 'vide' }, 'Masque rapide'), el('button', { class: 'btn', onclick: toggleQuick }, 'Terminer')]
  : [el('div', { class: 'seg' }, [[false, 'Cacher'], [true, 'Révéler']].map(([v, l]) => el('button', { type: 'button', style: 'padding:4px 10px', title: 'Touche X pour alterner', 'aria-pressed': String(S.brush.reveal === v), onclick: () => { S.brush.reveal = v; refresh(); } }, l))), el('button', { class: 'btn', onclick: () => { S.maskEdit = null; S.maskAlone = false; refresh(); } }, 'Terminer le masque')];
