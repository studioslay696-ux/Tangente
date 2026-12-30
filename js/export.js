// Export SVG / image / PDF, fichier natif, import, et document de démonstration.
'use strict';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'dessin';
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

function svgOf(b, bg = true) {
  const defs = [], usedFonts = new Set(); let c = 0; const f = v => round(v, 3), nid = p => p + ++c;
  const mat = M => `matrix(${M.map(v => round(v, 5)).join(' ')})`;
  const paint = (p, n, back = ID) => {
    if (p.type === 'solid') return [col(p.color), p.opacity ?? 1];
    if (p.type === 'pattern') {
      const d = patDef(p.ref); if (!d) return ['none', 1]; const id = nid('t'), q = cellOf(patLive(d)), at = copiesOf(patLive(d), patNodes(p.ref));
      const inner = inside(() => { const s = list(patNodes(p.ref)); if (at.length === 1) return `<g transform="translate(${at[0].map(f).join(' ')})">${s}</g>`; defs.push(`<g id="${id}m">${s}</g>`); return at.map(([x, y]) => `<use href="#${id}m" x="${f(x)}" y="${f(y)}"/>`).join(''); }, '');
      defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" width="${round(q.w, 5)}" height="${round(q.h, 5)}" patternTransform="${mat(mul(back, patMat(p, n)))}">${inner}</pattern>`); return [`url(#${id})`, p.opacity ?? 1];
    }
    if (p.type === 'mesh') { // pas de filet en SVG : image du filet, placée dans la boîte de l'objet
      const { box, M } = gradPts(p, n), W = clamp(Math.round(box.w * 2), 8, 2048), H = clamp(Math.round(box.h * 2), 8, 2048), id = nid('f');
      defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" width="${f(box.w)}" height="${f(box.h)}" patternTransform="${mat(mul(back, mul(M, mTrans(box.x, box.y))))}"><image width="${f(box.w)}" height="${f(box.h)}" preserveAspectRatio="none" href="${meshCanvas(p, W, H).toDataURL()}"/></pattern>`); return [`url(#${id})`, 1];
    }
    const q = gradPts(p, n), a = app(back, q.a), z = app(back, q.b), id = nid('d'), st = gradStops(p).map(([o, h, al]) => `<stop offset="${f(o)}" stop-color="${h}"${al < 1 ? ` stop-opacity="${f(al)}"` : ''}/>`).join('');
    // SVG n'a pas de dégradé conique : il devient linéaire
    defs.push(p.type === 'radial' ? `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${f(a.x)}" cy="${f(a.y)}" r="${f(dist(a, z))}">${st}</radialGradient>` : `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(z.x)}" y2="${f(z.y)}">${st}</linearGradient>`);
    return [`url(#${id})`, p.opacity ?? 1];
  };
  const fillA = (p, n, back) => { const [v, o] = paint(p, n, back); return `fill="${v}"${o < 1 ? ` fill-opacity="${o}"` : ''}`; };
  const strokeA = (s, n, k = 1, back) => { const [v, o] = paint(s, n, back); return `fill="none" stroke="${v}"${o < 1 ? ` stroke-opacity="${o}"` : ''} stroke-width="${f(s.width * k)}" stroke-linecap="${s.cap}" stroke-linejoin="${s.join}"${s.dash?.some(x => x > 0) ? ` stroke-dasharray="${s.dash.join(' ')}"` : ''}`; };
  const attrs = n => {
    const st = []; if (n.blend !== 'normal') st.push(`mix-blend-mode:${n.blend}`); const fx = [fxCss(n.fx, 1), n.type === 'pixel' ? adjCss(n.adj) : ''].filter(Boolean).join(' '); if (fx) st.push(`filter:${fx}`);
    return `${n.opacity < 1 ? ` opacity="${n.opacity}"` : ''}${st.length ? ` style="${st.join(';')}"` : ''}`;
  };
  const maskRef = n => { // blanc = visible, noir = caché
    const m = n.mask, cv = m && m.on !== false && canvasOf(m); if (!cv) return '';
    const id = nid('k'), q = unionBox([b, mapBox({ x: 0, y: 0, w: m.w, h: m.h }, m.m), bounds(n)]), p = 2000, R = `x="${f(q.x - p)}" y="${f(q.y - p)}" width="${f(q.w + 2 * p)}" height="${f(q.h + 2 * p)}"`;
    defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" ${R}><rect ${R} fill="#fff"/><g opacity="${m.density}"${m.feather ? ` style="filter:blur(${m.feather}px)"` : ''}><image width="${f(m.w)}" height="${f(m.h)}" preserveAspectRatio="none" transform="${mat(m.m)}" href="${cv.toDataURL()}"/></g></mask>`);
    return ` mask="url(#${id})"`;
  };
  const adjusted = (n, acc) => { // opacité ou masque : la version réglée se pose sur l'originale
    const g = `<g style="filter:${adjCss(n.adj)}">${acc}</g>`, k = maskRef(n);
    return k || n.opacity < 1 ? `${acc}<g opacity="${n.opacity}"${k}>${g}</g>` : g;
  };
  const wrap = (n, s) => { const k = maskRef(n); if (k) s = `<g${k}>${s}</g>`; const a = attrs(n); return a ? `<g${a}>${s}</g>` : s; };
  const list = ns => ns.reduce((acc, n) => n.hidden ? acc : n.type === 'adjust' ? (adjCss(n.adj) ? adjusted(n, acc) : acc) : acc + node(n), '');
  const masters = new Map(); // un symbole sans changement local n'est écrit qu'une fois
  function node(n) {
    if (n.type === 'symbol') return inside(() => {
      const T = `transform="${mat(n.m)}"`, ns = expand(n), mk = n.ref + '|' + (n.var || ''); if (ns !== symNodes(n.ref, n.var)) return wrap(n, `<g ${T}>${list(ns)}</g>`);
      if (!masters.has(mk)) { const s = list(ns), id = nid('s'); defs.push(`<g id="${id}">${s}</g>`); masters.set(mk, id); } return wrap(n, `<use href="#${masters.get(mk)}" ${T}/>`);
    }, '');
    if (n.type === 'group') {
      let inner;
      if (n.clip) { const top = n.children.at(-1), id = nid('m'); defs.push(`<clipPath id="${id}"><path d="${toSvgD(geom(top))}" clip-rule="${top.rule || 'nonzero'}"/></clipPath>`); inner = `<g clip-path="url(#${id})">${list(n.children.slice(0, -1))}</g>`; } else inner = list(n.children);
      return wrap(n, repMats(n).map(M => M === ID ? inner : `<g transform="${mat(M)}">${inner}</g>`).join('') || inner);
    }
    if (n.type === 'pixel') { const cv = bitmaps.get(n.bmp)?.canvas; return cv ? wrap(n, `<image width="${f(n.w)}" height="${f(n.h)}" preserveAspectRatio="none" transform="${mat(n.m)}" href="${cv.toDataURL()}"/>`) : ''; }
    if (n.type === 'text') {
      usedFonts.add(n.font); (n.spans || []).forEach(q => q.font && usedFonts.add(q.font));
      const spanA = (st, fill) => st ? `${st.track !== undefined ? ` letter-spacing="${f(st.track / 1000 * (st.size || n.size))}"` : ''}${st.ws ? ` word-spacing="${f(st.ws / 1000 * (st.size || n.size))}"` : ''}${st.font ? ` font-family="${esc(st.font)}"` : ''}${st.size ? ` font-size="${f(st.size)}"` : ''}${st.weight ? ` font-weight="${st.weight}"` : ''}${st.italic !== undefined ? ` font-style="${st.italic ? 'italic' : 'normal'}"` : ''}${fill && st.color ? ` fill="${st.color}"` : ''}` : '';
      const lineSvg = (l, fill) => l.just ? l.segs.map(g => `<tspan x="${f(lineX(n, l) + g.x)}"${spanA(g.st, fill)}>${esc(g.t)}</tspan>`).join('') : l.segs.length === 1 && !l.segs[0].st ? esc(l.t) : l.segs.map(g => g.st ? `<tspan${spanA(g.st, fill)}>${esc(g.t)}</tspan>` : esc(g.t)).join('');
      const T = `font-family="${esc(n.font)}" font-size="${f(n.size)}" font-weight="${n.weight}"${n.italic ? ' font-style="italic"' : ''}${n.track ? ` letter-spacing="${f(n.track / 1000 * n.size)}"` : ''}`, g = n.onPath && glyphsOnPath(n);
      const lg = !g && letterFx(n) && letterGlyphs(n);
      const body = (P2, fill) => lg ? lg.map(q => { const M = mul(n.m, q.M); return `<text ${T}${spanA(q.sg, fill)} transform="${mat(M)}" x="${f(-q.adv / 2)}" ${P2(inv(M))}>${esc(q.c)}</text>`; }).join('') : g ? g.map(q => `<text ${T} text-anchor="middle" transform="${mat(q.m)}" ${P2(inv(q.m))}>${esc(q.c)}</text>`).join('')
        : `<text ${T} transform="${mat(n.m)}" xml:space="preserve" ${P2(inv(n.m))}>${textLines(n).map(l => `<tspan x="${f(lineX(n, l))}" y="${f(l.y)}">${lineSvg(l, fill)}</tspan>`).join('')}</text>`;
      return wrap(n, n.fills.filter(isOn).map(p => body(k => fillA(p, n, k), true)).join('') + n.strokes.filter(s => isOn(s) && s.width).map(s => body(k => strokeA(s, n, 1, k), false)).join(''));
    }
    const subs = geom(n), d = toSvgD(subs), rule = n.rule === 'evenodd' ? ' fill-rule="evenodd"' : '', closed = subs.every(s => s.closed);
    let o = n.fills.filter(isOn).map(p => `<path d="${d}"${rule} ${fillA(p, n)}/>`).join('');
    for (const s of n.strokes.filter(q => isOn(q) && q.width > 0)) {
      const br = brushOf(s); if (br && br.kind !== 'calli') { o += brushSvg(n, subs, s, br); continue; }
      const body2 = (k, x = '') => banded(s) ? `<path d="${toSvgD(bandSubs(subs, s, k, true), 3)}" ${fillA(s, n)}${x}/>` : `<path d="${d}" ${strokeA(s, n, k)}${x}/>`;
      if (!closed || s.align === 'center') { const hs = arrowSubs(subs, s); o += body2(1) + (hs.length ? `<path d="${toSvgD(hs)}" ${fillA(s, n)}/>` : ''); continue; }
      const id = nid('c');
      if (s.align === 'inner') { defs.push(`<clipPath id="${id}"><path d="${d}" clip-rule="${n.rule || 'nonzero'}"/></clipPath>`); o += body2(2, ` clip-path="url(#${id})"`); }
      else { const q = subsBounds(subs), m = strokeMax(s) * 12; defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="${f(q.x - m)}" y="${f(q.y - m)}" width="${f(q.w + 2 * m)}" height="${f(q.h + 2 * m)}"><rect x="${f(q.x - m)}" y="${f(q.y - m)}" width="${f(q.w + 2 * m)}" height="${f(q.h + 2 * m)}" fill="#fff"/><path d="${d}"${rule} fill="#000"/></mask>`); o += body2(2, ` mask="url(#${id})"`); }
    }
    return wrap(n, o);
  }
  function brushSvg(n, subs, s, b) { // mêmes morceaux qu'à l'écran
    const parts = brushParts(n, subs, s, b), { width, align, cap, join, dash, wp, brush, ...pt } = s; let r = '';
    for (const q of parts) { const d = toSvgD(q.subs), rule = q.rule === 'evenodd' ? ' fill-rule="evenodd"' : ''; if (b.tint) { if (q.fills.some(isOn)) r += `<path d="${d}"${rule} ${fillA(pt, n)}/>`; q.strokes.filter(z => isOn(z) && z.width > 0).forEach(z => { r += `<path d="${d}" ${strokeA({ ...pt, width: z.width, cap: z.cap || 'butt', join: z.join || 'miter', dash: z.dash }, n)}/>`; }); } else r += node({ ...mkPath(q.subs, q.fills, q.strokes), rule: q.rule || 'nonzero' }); }
    return !b.tint && (s.opacity ?? 1) < 1 ? `<g opacity="${s.opacity}">${r}</g>` : r;
  }
  const body = list(bg && b.bg ? [{ ...mkShape('rect', b.x, b.y, b.w, b.h), fills: [{ type: 'solid', color: b.bg }] }, ...doc.nodes] : doc.nodes);
  const lut = lutDefs(defs.join('') + body); if (lut) defs.push(lut);
  const css = usedFonts.size && globalThis.fontCss?.(usedFonts); if (css) defs.unshift(`<style>${css}</style>`); // polices importées intégrées
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${b.w}" height="${b.h}" viewBox="${b.x} ${b.y} ${b.w} ${b.h}"><title>${esc(b.name)}</title>${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${body}</svg>`;
}

// ---------- Fenêtre d'export ----------
const EXP = { fmt: 'png', scale: 2, q: 90, bg: true };
let expBlob = null, expRun = 0;
async function buildExport() {
  const d = $('#export'), b = doc.boards.find(q => q.id === d.querySelector('[name=plan]').value) || doc.boards[0], run = ++expRun;
  EXP.fmt = d.querySelector('[name=fmt]:checked').value; EXP.scale = +d.querySelector('[name=scale]').value; EXP.q = +d.querySelector('[name=q]').value; EXP.bg = d.querySelector('[name=bg]').checked; EXP.sign = d.querySelector('[name=sign]').checked; const au = d.querySelector('[name=auteur]'); if (document.activeElement === au) localStorage.setItem('tangente-auteur', au.value.trim()); else au.value = localStorage.getItem('tangente-auteur') || '';
  const svg = EXP.fmt === 'svg', lossy = ['jpeg', 'webp', 'avif'].includes(EXP.fmt);
  d.querySelector('.f-scale').hidden = svg; d.querySelector('.f-q').hidden = !lossy; d.querySelector('.f-sign').hidden = EXP.fmt !== 'png'; d.querySelector('.f-auteur').hidden = EXP.fmt !== 'png' || !EXP.sign; d.querySelector('.f-q output').textContent = EXP.q;
  const big = Math.max(b.w, b.h) * EXP.scale > 12000 || b.w * b.h * EXP.scale ** 2 > 1.2e8, info = d.querySelector('.poids'), go = d.querySelector('[value=ok]');
  if (!svg && big) { expBlob = null; go.disabled = true; info.textContent = 'Trop grand pour le navigateur. Choisis une échelle plus petite.'; return; }
  const pv = d.querySelector('.apercu'), s = Math.min(280 / b.w, 280 / b.h, 1), t = renderBoard(b, s * devicePixelRatio, EXP.bg || EXP.fmt === 'jpeg' || EXP.fmt === 'tiff'); if (EXP.fmt === 'tiff') proofCanvas(t); t.style.width = b.w * s + 'px'; pv.replaceChildren(t);
  expBlob = null; go.disabled = true; info.textContent = 'Calcul du poids…';
  await new Promise(r => setTimeout(r, 60)); if (run !== expRun) return; // laisse les réglages se stabiliser
  const cv = svg ? null : renderBoard(b, EXP.scale, EXP.bg || EXP.fmt === 'jpeg' || EXP.fmt === 'tiff');
  if (EXP.fmt === 'jpeg' && !b.bg) { const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); }
  let blob = svg ? new Blob([svgOf(b, EXP.bg)], { type: 'image/svg+xml' }) : EXP.fmt === 'tiff' ? tiffCmyk(cv, 72 * EXP.scale) : EXP.fmt === 'avif' ? await encodeAvif(cv, EXP.q).catch(() => null) : await new Promise(r => cv.toBlob(r, 'image/' + EXP.fmt, EXP.q / 100));
  if (run !== expRun) return;
  const signed = blob && EXP.fmt === 'png' && EXP.sign; if (signed) { blob = await signPng(blob, localStorage.getItem('tangente-auteur') || '').catch(() => blob); if (run !== expRun) return; }
  expBlob = blob; go.disabled = !blob;
  if (!blob) { info.textContent = EXP.fmt === 'avif' ? 'Ce navigateur ne peut pas créer cet AVIF. Essaie une échelle plus petite, ou WebP.' : 'Export impossible à cette taille.'; return; }
  const kb = blob.size / 1024; info.textContent = `${svg ? `${b.w} × ${b.h}` : `${cv.width} × ${cv.height} px`}, ${kb < 1000 ? `${Math.max(1, Math.round(kb))} Ko` : `${(kb / 1024).toFixed(1).replace('.', ',')} Mo`}${signed ? ', signé' : ''}`;
  d.dataset.nom = `${slug(doc.name)}${doc.boards.length > 1 ? '-' + slug(b.name) : ''}${!svg && EXP.scale !== 1 ? `@${EXP.scale}x` : ''}.${EXP.fmt === 'jpeg' ? 'jpg' : EXP.fmt === 'tiff' ? 'tif' : EXP.fmt}`;
}
function openExport() { endEdit?.(); exitEdit(); const d = $('#export'); d.querySelector('[name=plan]').replaceChildren(...doc.boards.map(b => new Option(b.name, b.id))); d.showModal(); buildExport(); }
$('#export').addEventListener('input', buildExport);
$('#export').addEventListener('close', e => { if (e.target.returnValue === 'ok' && expBlob) { download(expBlob, e.target.dataset.nom); toast(`${e.target.dataset.nom} exporté`); } e.target.returnValue = ''; });
function printPdf() { exitEdit(); // l'impression du navigateur garde les tracés vectoriels
  const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-same-origin allow-modals'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; const b0 = doc.boards[0];
  f.srcdoc = `<style>@page{size:${b0.w}px ${b0.h}px;margin:0}body{margin:0}svg{display:block;break-after:page}*{print-color-adjust:exact}</style>${doc.boards.map(b => svgOf(b)).join('')}`;
  f.onload = () => { f.contentWindow.onafterprint = () => setTimeout(() => f.remove(), 500); f.contentWindow.focus(); f.contentWindow.print(); }; document.body.append(f);
}

// ---------- Fichier natif : JSON lisible, historique compris ----------
const b64 = blob => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
async function saveFile() {
  endEdit?.(); const bm = await packBitmaps(), out = {}; for (const [id, b] of bm) out[id] = await b64(b);
  download(new Blob([JSON.stringify({ format: 'tangente', version: 1, history: histData(), bitmaps: out, fonts: packFonts() })], { type: 'application/json' }), slug(doc.name) + '.tangente'); toast('Fichier enregistré avec tout son historique');
}
const validDoc = d => d && Array.isArray(d.boards) && d.boards.length && Array.isArray(d.nodes) && Array.isArray(d.swatches) && Array.isArray(d.guides);
// mode 'open' : Fichier › Ouvrir (un document Tangente remplace l'actuel) ; 'import' : Fichier › Importer (ajoute au document) ;
// sans mode (glisser-déposer, coller) : on devine d'après le fichier
async function importFile(file, mode) {
  const ext = file.name.split('.').pop().toLowerCase(), isDoc = ext === 'tangente' || ext === 'json';
  if (mode === 'open' && !isDoc) { toast(`${file.name} n’est pas un document Tangente. Pour l’ajouter au dessin, utilise Fichier › Importer (Ctrl+Maj+I).`); return; }
  try {
    if (isDoc) {
      const j = JSON.parse(await file.text()); if (j.format !== 'tangente' || !validDoc(j.history?.nodes?.[j.history.cur]?.doc)) throw 0;
      const bm = await Promise.all(Object.entries(j.bitmaps || {}).filter(([, u]) => /^data:image\/png;base64,/.test(u)).map(async ([id, u]) => [id, new Blob([Uint8Array.from(atob(u.split(',')[1]), c => c.charCodeAt(0))], { type: 'image/png' })]));
      if (mode === 'import') { await unpackFonts(j.fonts); await mergeTangente(j.history.nodes[j.history.cur].doc, bm, file.name.replace(/\.\w+$/, '')); return; }
      await unpackFonts(j.fonts); await backup(); await openData(j.history, bm); saveSoon(); fitAll(); toast(`${doc.name} ouvert`); return;
    }
    if (FONT_EXT.includes(ext)) { await importFontFile(file); return; }
    if (ext === 'psd' || ext === 'psb') { try { await importPsd(file); } catch (e) { toast(`Impossible d’ouvrir ${file.name} : ${e.message || 'fichier illisible'}.`); } return; }
    if (ext === 'svg' || file.type === 'image/svg+xml') { importSvg(await file.text(), file.name.replace(/\.svg$/i, '')); return; }
    const c = await blobCanvas(file), b = doc.boards[0], k = Math.min(1, b.w / c.width, b.h / c.height), w = c.width * k, h = c.height * k;
    const n = addNode(mkPixel(addBitmap(c), w, h, mTrans(b.x + (b.w - w) / 2, b.y + (b.h - h) / 2), file.name.replace(/\.\w+$/, '') || 'Image')); S.sel = new Set([n.id]); setTool('select'); commit('Importer une image');
  } catch { toast(isDoc ? `Impossible d’ouvrir ${file.name} : ce n’est pas un document Tangente valide.` : `Impossible d’importer ${file.name}. Formats acceptés : PSD, SVG, PNG, JPEG, WebP, animations de pliage (JSON), et les polices TTF, OTF, WOFF, WOFF2.`); }
}
// Importer un document Tangente dans le document ouvert : ses dessins arrivent groupés sur le plan de travail actuel,
// avec ses symboles, motifs, formes de pinceau, nuances et images. Tous les identifiants sont renouvelés,
// pour qu'importer deux fois le même fichier ne mélange rien.
async function mergeTangente(src, bms, name) {
  let d = clone(src);
  if (d.edit) { // enregistré pendant l'édition d'un symbole ou d'un motif : on remet le maître à sa place
    const e = d.edit, def = (e.kind === 'symbol' ? d.symbols : d.patterns)?.find(q => q.id === e.id), t = e.vid ? def?.variants?.find(v => v.id === e.vid) : def;
    if (t) t.nodes = d.nodes; d.nodes = e.nodes; d.boards = e.boards; d.guides = e.guides; delete d.edit;
  }
  if (!d.nodes?.length && !d.symbols?.length && !d.patterns?.length) { toast(`${name} est vide.`); return; }
  const ids = new Set(bms.map(([id]) => id)), walk = v => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (typeof v.id === 'string') ids.add(v.id); Object.values(v).forEach(walk); } };
  walk([d.nodes, d.symbols, d.patterns, d.brushes]);
  const map = new Map([...ids].map(id => [id, uid()])), re = v => Array.isArray(v) ? v.map(re) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, re(x)])) : typeof v === 'string' && map.has(v) ? map.get(v) : v;
  d = { ...d, nodes: re(d.nodes || []), symbols: re(d.symbols || []), patterns: re(d.patterns || []), brushes: re(d.brushes || []) };
  if (doc.edit) exitEdit();
  bms.forEach(([id, blob]) => bitmaps.set(map.get(id), { blob, canvas: null, used: 0 }));
  for (const k of ['symbols', 'patterns', 'brushes']) if (d[k].length) doc[k] = [...(doc[k] || []), ...d[k]];
  const have = new Set(doc.swatches.map(s => s.c)); (d.swatches || []).forEach(s => { if (!have.has(s.c)) { doc.swatches.push(s); have.add(s.c); } });
  await loadBitmaps(doc);
  if (!d.nodes.length) { commit('Importer un document'); toast(`${name} : symboles et motifs ajoutés`); return; }
  const n = d.nodes.length > 1 ? mkGroup(d.nodes, name) : d.nodes[0], from = d.boards?.[0], to = doc.boards[0];
  if (from && to) transform(n, mTrans(to.x - from.x, to.y - from.y));
  addNode(n); S.sel = new Set([n.id]); S.scope = null; setTool('select'); commit('Importer un document'); toast(`${name} importé dans ce document`);
}
function importSvg(txt, name) {
  const root = paper.project.importSVG(txt, { insert: false, expandShapes: true, applyMatrix: true }); if (!root) throw 0;
  const hex = c => rgbHex([c.red * 255, c.green * 255, c.blue * 255]);
  const pt = (c, b) => {
    if (c.type !== 'gradient') { const r = c.convert('rgb'); return { type: 'solid', color: hex(r), opacity: r.alpha, on: true }; }
    const r = q => ({ x: (q.x - b.x) / (b.width || 1), y: (q.y - b.y) / (b.height || 1) }), o = r(c.origin), d = r(c.destination);
    return { type: c.gradient.radial ? 'radial' : 'linear', opacity: 1, on: true, stops: c.gradient.stops.map((s, i, a) => ({ o: s.offset ?? i / (a.length - 1), c: hex(s.color.convert('rgb')), a: s.color.alpha })), g: { x0: o.x, y0: o.y, x1: d.x, y1: d.y } };
  };
  const go = it => {
    if (it.clipMask && !it.segments && !it.children) return null;
    if (it instanceof paper.Path || it instanceof paper.CompoundPath) {
      const subs = fromPaper(it); if (!subs.length) return null;
      const n = mkPath(subs, it.fillColor ? [pt(it.fillColor, it.bounds)] : [], it.strokeColor && it.strokeWidth ? [{ ...pt(it.strokeColor, it.bounds), width: it.strokeWidth, align: 'center', cap: it.strokeCap, join: it.strokeJoin, dash: it.dashArray || [] }] : [], it.name || 'Tracé'); n.rule = it.fillRule || 'nonzero'; n.opacity = it.opacity; return n;
    }
    if (it instanceof paper.PointText) return mkText(it.point.x, it.point.y, it.content, { size: it.fontSize || 16, font: String(it.fontFamily || 'Arial').split(',')[0].replace(/["']/g, ''), fills: it.fillColor ? [pt(it.fillColor, it.bounds)] : [] });
    if (it.children) {
      const mask = it.clipped && it.children.find(c => c.clipMask), ch = it.children.filter(c => c !== mask).map(go).filter(Boolean), m = mask && go(mask);
      if (m) ch.push(m); if (!ch.length) return null; if (ch.length === 1 && it.opacity === 1) return ch[0];
      const g = mkGroup(ch, it.name || 'Groupe'); g.opacity = it.opacity; if (m && VEC(m)) g.clip = true; return g;
    }
    return null;
  };
  const n = go(root); if (!n) throw 0; n.name = name || n.name; const b = bounds(n), a = doc.boards[0]; if (!hitsBox(b, a)) transform(n, mTrans(a.x - b.x, a.y - b.y));
  addNode(n); S.sel = new Set([n.id]); setTool('select'); commit('Importer un SVG');
}
$('#fichier').addEventListener('change', e => { const f = e.target.files[0]; if (f) importFile(f, 'open'); e.target.value = ''; });
$('#importer').addEventListener('change', e => { [...e.target.files].forEach(f => importFile(f, 'import')); e.target.value = ''; });
scene.addEventListener('dragover', e => e.preventDefault());
scene.addEventListener('drop', e => { e.preventDefault(); [...e.dataTransfer.files].forEach(importFile); });

// ---------- Document de démonstration ----------
// Une affiche construite uniquement avec les fonctions du studio.
function demo() {
  doc = newDoc(900, 1120, 'Affiche tangente');
  const sw = (id, name, c) => { doc.swatches.push({ id, name, c }); return '@' + id; };
  const nuit = sw('nuit', 'Bleu crayon', '#1C3F8F'), rouge = sw('rouge', 'Rouge crayon', '#DB3A2B'), ciel = sw('ciel', 'Ciel', '#A9C8EE'), rose = sw('rose', 'Rose', '#F4B7BE'), jaune = sw('jaune', 'Bois', '#F2C14E'), papier = sw('papier', 'Papier', '#F5F7FA');
  const fill = (color, o = 1) => ({ type: 'solid', color, opacity: o, on: true }), stroke = (color, width, x = {}) => ({ ...fill(color), width, align: 'center', cap: 'round', join: 'round', dash: [], ...x });
  doc.boards[0].name = 'Affiche'; doc.boards[0].bg = papier;
  const cir = (x, y, r, fills, strokes = [], name = 'Ellipse') => mkShape('ellipse', x - r, y - r, 2 * r, 2 * r, { fills, strokes, name });
  // trois cercles tangents : rayons 230, 150 et 90
  const A = { x: 330, y: 400, r: 230 }, B = { r: 150 }, K = { r: 90 };
  const place = (c, r, a) => ({ x: c.x + (c.r + r) * Math.cos(a), y: c.y + (c.r + r) * Math.sin(a) });
  Object.assign(B, place(A, B.r, .62));
  const d = A.r + K.r, e = B.r + K.r, L = dist(A, B), al = Math.acos((d * d + L * L - e * e) / (2 * d * L)); Object.assign(K, place(A, K.r, .62 - al));
  const grand = cir(A.x, A.y, A.r, [{ type: 'linear', opacity: 1, on: true, stops: [{ o: 0, c: nuit, a: 1 }, { o: 1, c: ciel, a: 1 }], g: { x0: .15, y0: .1, x1: .9, y1: .95 } }], [], 'Grand cercle');
  const petale = mkPath([{ closed: true, pts: [P(A.x, A.y - 30, 'c', -46, -44, 46, -44), P(A.x, A.y - 200, 'c', 40, 46, -40, 46)] }], [fill(papier)], [], 'Pétale');
  const rosace = mkGroup([petale], 'Rosace'); rosace.rep = { mode: 'radial', n: 12, cx: A.x, cy: A.y }; rosace.blend = 'soft-light';
  const lune = { ...base('bool', 'Croissant'), op: 'subtract', rule: 'nonzero', fills: [fill(rouge)], strokes: [], children: [cir(B.x, B.y, B.r, [fill(rouge)]), cir(B.x + 52, B.y - 44, 104, [fill(rouge)])] };
  const petit = cir(K.x, K.y, K.r, [fill(jaune)], [], 'Petit cercle');
  const coeur = cir(K.x, K.y, 34, [fill(rose)], [stroke(nuit, 10, { align: 'outer' })], 'Cœur');
  const onde = mkPath([{ closed: false, pts: [P(-40, 905, 'c', 0, 0, 120, -150), P(330, 850, 's', -120, 30, 120, -30), P(650, 830, 's', -90, -70, 90, 70), P(940, 760, 'c', -90, 100)] }], [], [stroke(rouge, 26)], 'Onde');
  const ligne = clone(onde); freshIds(ligne); transform(ligne, mTrans(0, 44)); ligne.strokes = [stroke(nuit, 26)]; ligne.name = 'Onde basse';
  const rail = cir(A.x, A.y, A.r + 16, [], [], 'Guide du texte');
  const tour = mkText(0, 0, 'deux cercles tangents ne se touchent qu’en un point', { name: 'Texte courbe', size: 24, weight: 400, font: 'Bricolage Grotesque', onPath: rail.id, po: 57, fills: [fill(nuit)] });
  const titre = mkText(56, 1052, 'Tangente', { name: 'Titre', size: 128, weight: 800, track: -30, fills: [fill(nuit)] });
  doc.nodes = [grand, rosace, rail, tour, lune, petit, coeur, onde, ligne, titre];
  // un vrai calque pixel : craie sur le croissant
  const px = newPixelLayer(doc.boards[0]); px.name = 'Craie (pixel)'; px.blend = 'multiply';
  const x = bitmaps.get(px.bmp).canvas.getContext('2d'); let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  x.fillStyle = '#7A1420';
  for (let i = 0; i < 9000; i++) { const a = 2.35 + (rnd() + rnd() + rnd() - 1.5) * 1.15, r = B.r - 3 - Math.abs(rnd() + rnd() - 1) * 78, q = rnd() * 1.5 + .3; x.globalAlpha = .12 + rnd() * .4; x.beginPath(); x.arc(B.x + Math.cos(a) * r, B.y + Math.sin(a) * r, q, 0, 7); x.fill(); }
  S.sel.clear(); S.scope = null; initHist('Affiche de départ');
}
