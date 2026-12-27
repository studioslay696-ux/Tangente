// Inverser les couleurs : le blanc devient noir, le bleu devient orange…
// Sur les objets choisis ; sans sélection, sur la page sous les yeux (son fond et tout ce qui est dessus).
'use strict';

const invHex = h => rgbHex(hexRgb(col(h)).map(v => 255 - v));
// toutes les couleurs d'un objet (remplissages, contours, dégradés, ombres, couleurs de lettres…), sans toucher aux masques
function invertColors(o) {
  if (Array.isArray(o)) { o.forEach(invertColors); return; }
  if (!o || typeof o !== 'object') return;
  for (const [k, v] of Object.entries(o)) {
    if (k === 'mask' || k === 'map' || k === 'm') continue;
    if (typeof v === 'string' && (k === 'color' || k === 'c' || k === 'bg') && (/^#[0-9a-f]{6}$/i.test(v) || v[0] === '@')) o[k] = invHex(v);
    else if (k === 'children') v.forEach(invertNode);
    else if (typeof v === 'object') invertColors(v);
  }
}
function invertNode(n) {
  if (n.type === 'pixel' && canvasOf(n)) editSurface(n, (x, c) => { // les pixels : chaque couleur vers son opposée, la transparence ne bouge pas
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) { p[i] = 255 - p[i]; p[i + 1] = 255 - p[i + 1]; p[i + 2] = 255 - p[i + 2]; }
    x.putImageData(d, 0, 0);
  });
  if (n.type === 'adjust') return;
  invertColors(n); // ses couleurs, puis ce qu'il contient (children passe par invertNode)
}
// La page sous les yeux : celle qui contient le centre de la vue, sinon la plus proche
function pageInView() {
  if (!doc.boards?.length) return null;
  const r = scene.getBoundingClientRect(), c = toDoc({ x: r.width / 2, y: r.height / 2 });
  const d = b => Math.hypot(clamp(c.x, b.x, b.x + b.w) - c.x, clamp(c.y, b.y, b.y + b.h) - c.y);
  return [...doc.boards].sort((a, b) => d(a) - d(b))[0];
}
function invertPage() {
  const ns = sels().filter(n => !n.locked);
  if (ns.length) { ns.forEach(invertNode); commit('Inverser les couleurs'); return; }
  const b = pageInView(); if (!b) { toast('Aucune page à inverser'); return; }
  const inside = n => { const q = bounds(n); return q && q.x + q.w / 2 >= b.x && q.x + q.w / 2 <= b.x + b.w && q.y + q.h / 2 >= b.y && q.y + q.h / 2 <= b.y + b.h; };
  if (b.bg) b.bg = invHex(b.bg);
  doc.nodes.filter(n => !n.locked && inside(n)).forEach(invertNode);
  commit('Inverser les couleurs de la page'); toast(`Couleurs inversées : ${b.name}`);
}
CMD.push(C('invcol', 'Inverser les couleurs', invertPage, 'ctrl+alt+i'));
MENUS.Objet.splice(MENUS.Objet.indexOf('contrast') + 1, 0, 'invcol');
