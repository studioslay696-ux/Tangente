// Transformations au clavier, comme dans Blender : G déplace, R fait pivoter, S met à l'échelle la sélection.
// L'objet suit la souris ; X ou Y bloque un axe (une 2e fois : on le libère) ; on peut taper une valeur
// (« 10 », « -45 », « 10,20 » ou 10 Tab 20 pour un déplacement en X et Y) ; Ctrl : par paliers.
// Entrée, Espace ou clic valident ; Échap ou clic droit annulent.
// Ctrl+B arrondit les coins (comme le biseau de Blender) : la souris règle le rayon, sur tous les coins des objets
// choisis, ou seulement sur les points choisis en Sélection directe.
'use strict';

let MT = null; // transformation en cours
let lastMouse = null; // dernière position de la souris sur le dessin (coordonnées document)
const MT_NAMES = { move: 'Déplacer', rotate: 'Pivoter', scale: 'Mettre à l’échelle', round: 'Arrondir' };

window.addEventListener('pointermove', e => {
  const r = dessus.getBoundingClientRect(); if (!r.width) return;
  lastMouse = toDoc(localPt(e)); if (MT) { MT.cur = lastMouse; MT.ctrl = e.ctrlKey || e.metaKey; mtApply(); }
}, true);

// Points choisis en Sélection directe : [{ id du tracé, sous-tracé, index }]
function mtPoints() {
  if (S.tool !== 'direct' || !S.pts.size) return null; const o = [];
  for (const n of editable()) n.subs.forEach((s, si) => s.pts.forEach((_, i) => { if (S.pts.has(pid(n, si, i))) o.push({ id: n.id, si, i }); }));
  return o.length ? o : null;
}
// Pose la transformation T sur l'état de départ : objets entiers, ou seulement les points choisis (et leurs poignées)
function mtPut(t, T) {
  if (t.mode === 'round') return rbPut(t, T === ID ? null : t.r);
  if (!t.pts) { applyT(t.orig, T); return; }
  const lin = (x, y) => ({ x: T[0] * x + T[2] * y, y: T[1] * x + T[3] * y });
  for (const o of t.orig) { const n = nodeOf(o.id); if (n) n.subs = clone(o.subs); }
  const touched = new Set();
  for (const q of t.pts) {
    const n = nodeOf(q.id), s = n?.subs[q.si], p = s?.pts[q.i]; if (!p) continue;
    const a = app(T, p), hi = lin(p.ix, p.iy), ho = lin(p.ox, p.oy);
    Object.assign(p, { x: a.x, y: a.y, ix: hi.x, iy: hi.y, ox: ho.x, oy: ho.y }); touched.add(s);
  }
  touched.forEach(s => autoSmooth(s)); // les points automatiques voisins suivent
}
function mtStart(mode) {
  const pts = mtPoints();
  const sel = pts ? editable() : selected().filter(n => !n.locked && n.type !== 'adjust'); if (!sel.length) return false;
  const b = pts ? boxOf(pts.map(q => nodeOf(q.id).subs[q.si].pts[q.i])) : unionBox(sel.map(bounds).filter(Boolean)); if (!b) return false;
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }, rect = dessus.getBoundingClientRect();
  let m0 = lastMouse || toDoc({ x: rect.width / 2, y: rect.height / 2 });
  if (mode !== 'move' && Math.hypot(m0.x - c.x, m0.y - c.y) * S.view.z < 20) m0 = { x: c.x + 60 / S.view.z, y: c.y }; // souris sur le centre : un bras de levier quand même
  MT = { mode, pts, orig: sel.map(clone), c, m0, cur: m0, axis: null, num: ['', ''], k: 0, typed: false, ctrl: false };
  snapLines = []; mtApply(); return true;
}

// ---------- Arrondir les coins (Ctrl+B) ----------
// Les coins touchés : points d'angle d'un tracé, rayon d'une forme (rectangle, polygone, étoile) ; dans un groupe, tout ce qu'il contient.
function rbEach(t, f) {
  if (t.pts) { for (const q of t.pts) { const p = nodeOf(q.id)?.subs[q.si]?.pts[q.i]; if (p?.k === 'c') f(p, 'r'); } return; }
  const walk = n => {
    if (!n || n.locked || n.code) return; // pas dans un code-barres ou un QR code
    if (n.type === 'path') n.subs.forEach(sb => sb.pts.forEach(p => { if (p.k === 'c') f(p, 'r'); }));
    else if (n.type === 'shape' && n.kind !== 'ellipse') f(n, 'r');
    else if (n.children) n.children.forEach(walk);
  };
  t.orig.forEach(o => walk(nodeOf(o.id)));
}
function rbPut(t, r) {
  for (const o of t.orig) { const n = nodeOf(o.id); if (n) Object.assign(n, clone(o)); }
  if (r !== null) rbEach(t, (o, k) => { o[k] = r; });
}
function rbStart() {
  const pts = mtPoints(), sel = pts ? editable() : selected().filter(n => !n.locked && n.type !== 'adjust'); if (!sel.length) return false;
  const t = { mode: 'round', pts, orig: sel.map(clone), num: ['', ''], k: 0, typed: false, ctrl: false, axis: null };
  let count = 0, base = 0; rbEach(t, o => { count++; base = Math.max(base, o.r || 0); });
  if (!count) { toast(pts ? 'Ces points sont lisses : passe-les en « Angle » pour pouvoir les arrondir.' : 'Rien à arrondir dans la sélection (pas de coin d’angle).'); return false; }
  const b = pts ? boxOf(pts.map(q => nodeOf(q.id).subs[q.si].pts[q.i])) : unionBox(sel.map(bounds).filter(Boolean)); if (!b) return false;
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }, rect = dessus.getBoundingClientRect();
  let m0 = lastMouse || toDoc({ x: rect.width / 2, y: rect.height / 2 });
  if (Math.hypot(m0.x - c.x, m0.y - c.y) * S.view.z < 20) m0 = { x: c.x + 60 / S.view.z, y: c.y };
  Object.assign(t, { c, m0, cur: m0, base, count }); MT = t; snapLines = []; mtApply(); return true;
}
const mtVal = s => { const v = parseFloat(s); return Number.isFinite(v) ? v : null; };
function mtApply() {
  const t = MT; if (!t) return;
  const { c, m0, cur, axis } = t, typed = t.typed, v0 = mtVal(t.num[0]), v1 = mtVal(t.num[1]);
  let T = ID, label = '';
  if (t.mode === 'round') { // rayon : celui de départ, plus ce dont la souris s'est éloignée du centre
    let r = t.base + Math.hypot(cur.x - c.x, cur.y - c.y) - Math.hypot(m0.x - c.x, m0.y - c.y);
    if (typed) r = v0 ?? 0; else r = t.ctrl ? Math.round(r / 5) * 5 : round(r, 1);
    t.r = Math.max(0, r); t.T = [1, 0, 0, 1, 0, 0]; rbPut(t, t.r);
    hint(`Arrondir ${t.count > 1 ? t.count + ' coins' : 'le coin'}  rayon ${String(round(t.r, 1)).replace('.', ',')}${typed ? `   valeur : ${t.num[0] || '…'}` : ''}   — tape une valeur, Ctrl : paliers de 5, Entrée ou clic : valider, Échap : annuler`);
    refresh(); return;
  }
  if (t.mode === 'move') {
    let dx = cur.x - m0.x, dy = cur.y - m0.y;
    if (typed) { dx = axis === 'y' ? 0 : v0 ?? 0; dy = axis === 'y' ? v0 ?? 0 : axis === 'x' ? 0 : v1 ?? 0; }
    else { if (t.ctrl) { const s = 10; dx = Math.round(dx / s) * s; dy = Math.round(dy / s) * s; } if (axis === 'x') dy = 0; if (axis === 'y') dx = 0; }
    T = mTrans(dx, dy); label = `Déplacer  X ${round(dx, 1)}  Y ${round(dy, 1)}`;
  } else if (t.mode === 'rotate') {
    let a = (Math.atan2(cur.y - c.y, cur.x - c.x) - Math.atan2(m0.y - c.y, m0.x - c.x)) * 180 / Math.PI;
    a = ((a + 540) % 360) - 180;
    if (typed) a = -(v0 ?? 0); // valeur tapée : sens inverse des aiguilles d'une montre, comme dans Blender
    else if (t.ctrl) a = Math.round(a / 5) * 5;
    T = mRot(a, c); label = `Pivoter  ${round(-a, 1)}°`;
  } else {
    const d0 = Math.hypot(m0.x - c.x, m0.y - c.y) || 1; let f = Math.hypot(cur.x - c.x, cur.y - c.y) / d0;
    if (typed) f = v0 ?? 1; else if (t.ctrl) f = Math.round(f * 10) / 10;
    if (Math.abs(f) < 1e-4) f = 1e-4;
    T = mScale(axis === 'y' ? 1 : f, axis === 'x' ? 1 : f, c); label = `Échelle  ${round(f, 3)}${axis ? ' (' + axis.toUpperCase() + ')' : ''}`;
  }
  t.T = T; mtPut(t, T);
  const typing = typed ? `   valeur : ${t.num[0] || '…'}${t.mode === 'move' && !axis ? ` , ${t.num[1] || (t.k ? '…' : '')}` : ''}` : '';
  hint(`${label}${axis ? `   axe ${axis.toUpperCase()}` : ''}${typing}   — tape une valeur, X / Y : axe, Ctrl : paliers, Entrée ou clic : valider, Échap : annuler`);
  refresh();
}
function mtEnd(ok) {
  const t = MT; if (!t) return; MT = null; mtEndAt = performance.now();
  if (ok && t.mode === 'round') { mtPut(t, t.T || ID); commit(t.count > 1 ? 'Arrondir les coins' : 'Arrondir le coin'); }
  else if (ok) { mtPut(t, t.T || ID); commit(MT_NAMES[t.mode] + (t.pts ? (t.pts.length > 1 ? ' les points' : ' le point') : '')); } else { mtPut(t, ID); refresh(); }
  hint(); renderUI();
}

// Clavier : en phase de capture, pour passer avant les raccourcis habituels
window.addEventListener('keydown', e => {
  if (MT) {
    e.preventDefault(); e.stopImmediatePropagation();
    const k = e.key, t = MT;
    if (k === 'Escape') return mtEnd(false);
    if (k === 'Enter' || k === ' ') return mtEnd(true);
    const lk = k.toLowerCase();
    if (t.mode === 'round' && /^[xygrs]$/.test(lk) || t.mode === 'round' && (k === 'Tab' || k === ',' || k === ';')) return;
    if (lk === 'x' || lk === 'y') { t.axis = t.axis === lk ? null : lk; if (t.axis) t.k = 0; return mtApply(); }
    if (lk === 'g' || lk === 'r' || lk === 's') { const mode = { g: 'move', r: 'rotate', s: 'scale' }[lk]; if (mode !== t.mode) { mtPut(t, ID); t.mode = mode; t.num = ['', '']; t.k = 0; t.typed = false; t.axis = null; } return mtApply(); } // changer de transformation en cours de route
    if (k === 'Tab' || k === ',' || k === ';') { if (t.mode === 'move' && !t.axis) { t.k = t.k ? 0 : 1; t.typed = true; } return mtApply(); }
    if (k === 'Backspace') { if (t.num[t.k]) t.num[t.k] = t.num[t.k].slice(0, -1); else if (t.k) t.k = 0; t.typed = !!(t.num[0] || t.num[1]); return mtApply(); }
    if (/^[0-9]$/.test(k) || k === '.') { t.num[t.k] += k; t.typed = true; return mtApply(); }
    if (k === '-') { const s = t.num[t.k]; t.num[t.k] = s.startsWith('-') ? s.slice(1) : '-' + s; t.typed = true; return mtApply(); }
    if (k === 'Control' || k === 'Meta') { t.ctrl = true; return mtApply(); }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !e.repeat && e.key.toLowerCase() === 'b') { // Ctrl+B : arrondir les coins
    if (typing(e) || document.querySelector('dialog[open]') || document.body.classList.contains('mode-planche') || D || S.editing || !S.sel.size) return;
    e.preventDefault(); e.stopImmediatePropagation(); closePops(); rbStart(); return;
  }
  if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.repeat && !typing(e) && !document.querySelector('dialog[open]') && !document.body.classList.contains('mode-planche') && !D && !S.editing
    && (S.tool === 'direct' || (S.tool === 'select' && selected().some(n => ['path', 'shape', 'bool'].includes(n.type))))) { // Tab, comme le mode Édition de Blender : objets ⇄ points
    e.preventDefault(); e.stopImmediatePropagation(); closePops(); setTool(S.tool === 'direct' ? 'select' : 'direct'); renderUI(); return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat) return;
  const lk = e.key.toLowerCase(); if (lk !== 'g' && lk !== 'r' && lk !== 's') return;
  if (typing(e) || document.querySelector('dialog[open]') || document.body.classList.contains('mode-planche') || D || S.editing || doc.sel?.bmp && tools[S.tool].px) return;
  if (!['select', 'direct'].includes(S.tool) && lk !== 'g') return; // G sur un autre outil avec une sélection : déplacer aussi
  if (!S.sel.size) return; // rien de sélectionné : la touche garde son rôle (G = outil Dégradé)
  closePops(); if (mtStart({ g: 'move', r: 'rotate', s: 'scale' }[lk])) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
window.addEventListener('keyup', e => { if (MT && (e.key === 'Control' || e.key === 'Meta')) { MT.ctrl = false; mtApply(); } }, true);
// Souris : clic gauche valide, clic droit annule
window.addEventListener('pointerdown', e => { if (!MT) return; e.preventDefault(); e.stopImmediatePropagation(); mtEnd(e.button === 0); }, true);
let mtEndAt = 0;
window.addEventListener('contextmenu', e => { if (MT || performance.now() - mtEndAt < 400) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

// Axe bloqué : une ligne de couleur à travers le centre, comme dans Blender (X rouge, Y vert)
function modalOverlay(ctx, W, H) {
  if (MT?.mode === 'round') { const a = toScr(MT.c), b = toScr(MT.cur); ctx.save(); ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.strokeStyle = '#555'; line(ctx, a, b); ctx.restore(); return; } // trait pointillé du centre à la souris, comme dans Blender
  if (!MT?.axis || MT.mode === 'rotate') return;
  const c = toScr(app(MT.T || ID, MT.c)); ctx.save(); ctx.lineWidth = 1.5; ctx.strokeStyle = MT.axis === 'x' ? '#E5484D' : '#46A758';
  MT.axis === 'x' ? line(ctx, { x: 0, y: c.y }, { x: W, y: c.y }) : line(ctx, { x: c.x, y: 0 }, { x: c.x, y: H }); ctx.restore();
}
