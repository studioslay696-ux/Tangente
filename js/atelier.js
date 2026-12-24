// Atelier : capture depuis une photo (palette, motif sans raccord, vectorisation), contraste et palettes,
// matériau depuis une photo (relief, normales, rugosité), signature d'auteur dans les PNG. Tout se calcule ici, sans serveur.
'use strict';

// ---------- Boîte de dialogue commune ----------
const bt = (label, fn, cls = 'btn', extra = {}) => el('button', { type: 'button', class: cls, onclick: fn, ...extra }, label);
function atelier(title, ...body) {
  const d = el('dialog', { class: 'atelier', 'aria-label': title }, el('form', { method: 'dialog' },
    el('div', { class: 'tete-dlg' }, el('h2', {}, title), el('button', { class: 'ico', value: 'fermer', 'aria-label': 'Fermer', title: 'Fermer' }, icon('close'))), ...body));
  document.body.append(d); d.addEventListener('close', () => { d.onbye?.(); d.remove(); }); d.showModal(); return d;
}
// Réduit une image ; sans copy, peut renvoyer l'original : ne jamais dessiner sur le résultat dans ce cas
const fitCanvas = (c, max, copy = false) => { const k = Math.min(1, max / Math.max(c.width, c.height)); if (k === 1 && !copy) return c; const o = newCanvas(c.width * k, c.height * k), x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, o.width, o.height); return o; };
const pixels = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);

// ---------- Source : calque pixel sélectionné, photo importée ou caméra ----------
const layerSource = () => { const n = selected().find(q => q.type === 'pixel'); return n ? canvasOf(n) : null; };
const fileSource = () => new Promise(res => {
  const i = el('input', { type: 'file', accept: 'image/*' });
  i.addEventListener('change', async () => { const f = i.files[0]; if (!f) return res(null); try { const b = await createImageBitmap(f), c = newCanvas(b.width, b.height); c.getContext('2d').drawImage(b, 0, 0); b.close(); res(c); } catch { toast('Cette image ne s’ouvre pas'); res(null); } });
  i.click();
});
// Barre de choix de la source ; la caméra s'affiche dans la boîte et donne une image au déclic
function sourceRow(d, got) {
  const cam = el('div', { class: 'camera', hidden: true }), video = el('video', { autoplay: true, playsinline: true, muted: true });
  let stream = null; const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; cam.hidden = true; };
  d.onbye = stop;
  cam.append(video, el('div', { class: 'rangee' }, bt('Prendre la photo', () => { const c = newCanvas(video.videoWidth, video.videoHeight); c.getContext('2d').drawImage(video, 0, 0); stop(); got(c); }, 'btn plein'), bt('Annuler', stop)));
  const row = el('div', { class: 'rangee source' }, el('span', { class: 'vide' }, 'Image :'),
    bt('Calque sélectionné', () => { const c = layerSource(); if (c) got(c); else toast('Sélectionne d’abord un calque pixel'); }),
    bt('Importer une photo', async () => { const c = await fileSource(); if (c) got(c); }),
    navigator.mediaDevices?.getUserMedia && bt('Caméra', async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1600 } } }); video.srcObject = stream; cam.hidden = false; }
      catch { toast('Caméra indisponible ou refusée'); }
    }));
  return [row, cam];
}

// ---------- Couleurs dominantes : k-means dans OKLab ----------
const okFromRgb = (r, g, b) => {
  r = toLin(r); g = toLin(g); b = toLin(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const okD = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
// Renvoie les couleurs triées de la plus présente à la moins présente : [{ ok, hex, n }]
function dominant(cv, k) {
  const s = fitCanvas(cv, 140), d = pixels(s).data, P = []; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) P.push(okFromRgb(d[i], d[i + 1], d[i + 2]));
  if (!P.length) return []; k = Math.min(k, P.length); let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const C = [P[Math.floor(rnd() * P.length)]], D = P.map(p => okD(p, C[0]));
  while (C.length < k) { const tot = D.reduce((a, v) => a + v, 0); let r = rnd() * tot, i = 0; while (r > D[i] && i < P.length - 1) r -= D[i++]; C.push(P[i]); P.forEach((p, j) => { D[j] = Math.min(D[j], okD(p, P[i])); }); }
  const lab = new Int32Array(P.length);
  for (let it = 0; it < 14; it++) {
    P.forEach((p, j) => { let b = 0, bd = Infinity; C.forEach((c, i) => { const v = okD(p, c); if (v < bd) { bd = v; b = i; } }); lab[j] = b; });
    const sum = C.map(() => [0, 0, 0, 0]); P.forEach((p, j) => { const q = sum[lab[j]]; q[0] += p[0]; q[1] += p[1]; q[2] += p[2]; q[3]++; });
    sum.forEach((q, i) => { if (q[3]) C[i] = [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; });
  }
  const n = C.map(() => 0); lab.forEach(i => n[i]++);
  return C.map((ok, i) => ({ ok, hex: fromOk(ok), n: n[i] })).filter(c => c.n).sort((a, b) => b.n - a.n);
}

// ---------- Motif sans raccord ----------
// Décalage d'une demi-tuile puis fondu, d'abord en largeur, puis en hauteur : la couture décalée tombe là où l'original est intact.
function seamlessTile(src, cx, cy, frac, N = 256) {
  const side = Math.min(src.width, src.height) * frac, t = newCanvas(N, N), x = t.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(src, clamp(cx - side / 2, 0, src.width - side), clamp(cy - side / 2, 0, src.height - side), side, side, 0, 0, N, N);
  const im = x.getImageData(0, 0, N, N); let A = im.data;
  const w = i => { const u = 1 - Math.abs(2 * (i + .5) / N - 1); return u * u * (3 - 2 * u); };
  for (const axis of [0, 1]) {
    const B = new Uint8ClampedArray(A.length);
    for (let y = 0; y < N; y++) for (let xx = 0; xx < N; xx++) {
      const sx = axis ? xx : (xx + N / 2) % N, sy = axis ? (y + N / 2) % N : y, o = (y * N + xx) * 4, q = (sy * N + sx) * 4, k = w(axis ? y : xx);
      for (let c = 0; c < 4; c++) B[o + c] = A[o + c] * k + A[q + c] * (1 - k);
    }
    A = B;
  }
  im.data.set(A); x.putImageData(im, 0, 0); return t;
}

// ---------- Vectorisation par couleurs ----------
// fond : la couleur principale devient un rectangle de fond (photo) ; sans fond, elle est tracée comme les autres (calque détouré)
// soft : chaque couleur est adoucie d'un léger flou avant le tracé, pour que le contour suive le bord à moins d'un pixel près
// au lieu de l'escalier des pixels (qui donnait des bosses)
function vectorize(cv, k, max = 420, fond = true, soft = 0) {
  const s = fitCanvas(cv, max), W = s.width, H = s.height, d = pixels(s).data, pal = dominant(s, k); if (!pal.length) return null;
  let lab = new Int16Array(W * H).fill(-1);
  for (let i = 0; i < W * H; i++) { if (d[i * 4 + 3] < 128) continue; const p = okFromRgb(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); let b = 0, bd = Infinity; pal.forEach((c, j) => { const v = okD(p, c.ok); if (v < bd) { bd = v; b = j; } }); lab[i] = b; }
  // filtre de majorité 3 × 3 : retire les pixels isolés qui feraient des centaines de petits tracés
  const L2 = new Int16Array(lab), cnt = new Int32Array(pal.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (lab[y * W + x] < 0) continue; cnt.fill(0); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = lab[clamp(y + dy, 0, H - 1) * W + clamp(x + dx, 0, W - 1)]; if (v >= 0) cnt[v]++; } let b = lab[y * W + x]; cnt.forEach((v, j) => { if (v > cnt[b]) b = j; }); L2[y * W + x] = b; }
  lab = L2;
  const layers = pal.map((c, j) => {
    if (j === 0 && fond) return { hex: c.hex, subs: [{ closed: true, pts: [P(0, 0), P(W, 0), P(W, H), P(0, H)] }] }; // la couleur principale sert de fond : pas de jour entre les zones
    let m = newCanvas(W, H); const x = m.getContext('2d'), im = x.createImageData(W, H); for (let i = 0; i < W * H; i++) if (lab[i] === j) im.data[i * 4 + 3] = 255; x.putImageData(im, 0, 0);
    if (soft) { const b = newCanvas(W, H), y = b.getContext('2d'); y.filter = `blur(${soft}px)`; y.drawImage(m, 0, 0); m = b; }
    return { hex: c.hex, subs: traceAlpha(m, soft ? 1.1 : .7) };
  }).filter(l => l.subs.length);
  return { W, H, layers };
}

function captureDialog() {
  let src = layerSource(), mode = 'palette', k = 6, kv = 5, frac = .5, cx = null, cy = null, pal = [];
  const pv = el('div', { class: 'cap-apercu' }), out = el('div', { class: 'cap-res' }), d = atelier('Capturer depuis une photo');
  const show = () => {
    if (!src) { pv.replaceChildren(el('p', { class: 'vide' }, 'Choisis un calque pixel, une photo ou la caméra.')); out.replaceChildren(); return; }
    const v = fitCanvas(src, 520, true); v.className = 'cap-img'; pv.replaceChildren(v); cx ??= src.width / 2; cy ??= src.height / 2;
    if (mode === 'motif') { // carré de prélèvement, cliquable pour le déplacer
      const vx = v.getContext('2d'), sc = v.width / src.width, side = Math.min(src.width, src.height) * frac * sc;
      vx.strokeStyle = '#fff'; vx.lineWidth = 3; vx.strokeRect(clamp(cx * sc - side / 2, 0, v.width - side), clamp(cy * sc - side / 2, 0, v.height - side), side, side); vx.strokeStyle = BLEU; vx.lineWidth = 1.5; vx.strokeRect(clamp(cx * sc - side / 2, 0, v.width - side), clamp(cy * sc - side / 2, 0, v.height - side), side, side);
      v.style.cursor = 'crosshair'; v.title = 'Clique pour choisir la zone du motif';
      v.addEventListener('click', e => { const r = v.getBoundingClientRect(); cx = (e.clientX - r.left) / r.width * src.width; cy = (e.clientY - r.top) / r.height * src.height; show(); });
    }
    run();
  };
  const run = () => {
    if (mode === 'palette') {
      pal = dominant(src, k);
      out.replaceChildren(num('Couleurs', k, v => { k = Math.round(v); run(); }, { min: 2, max: 12 }),
        el('div', { class: 'cap-pal' }, pal.map(c => el('div', { class: 'cap-sw' }, el('i', { style: `background:${c.hex}` }), el('span', {}, c.hex), el('small', {}, Math.round(c.n / pal.reduce((a, q) => a + q.n, 0) * 100) + ' %')))),
        bt('Ajouter aux nuances globales', () => { pal.forEach((c, i) => doc.swatches.push({ id: uid(), name: `Capture ${i + 1}`, c: c.hex })); commit('Palette capturée'); toast(`${pal.length} nuances ajoutées`); }, 'btn plein'));
    } else if (mode === 'motif') {
      const t = seamlessTile(src, cx, cy, frac), rep = newCanvas(256, 256), rx = rep.getContext('2d'); rx.fillStyle = rx.createPattern(t, 'repeat'); rx.scale(.5, .5); rx.fillRect(0, 0, 512, 512); rep.className = 'cap-tuile';
      out.replaceChildren(slider('Taille de la zone', Math.round(frac * 100), v => { frac = v / 100; show(); }, { min: 5, max: 100, unit: ' %' }), rep, el('p', { class: 'note' }, 'Aperçu répété en 2 × 2 : les bords se raccordent.'),
        bt('Ajouter comme motif', () => { const list = doc.patterns ||= [], px = mkPixel(addBitmap(t), 128, 128, mTrans(0, 0), 'Tuile capturée'), def = { id: uid(), name: nextName(list, 'Motif'), x: 0, y: 0, w: 128, h: 128, layout: 'grid', gx: 0, gy: 0, nodes: [px] }; list.push(def); S.fill = { type: 'pattern', ref: def.id, color: dominant(t, 1)[0]?.hex || '#888888', opacity: 1, on: true }; commit('Motif capturé'); toast('Motif ajouté : il sert aux prochaines formes et au panneau Motifs'); }, 'btn plein'));
    } else {
      out.replaceChildren(num('Couleurs', kv, v => { kv = Math.round(v); }, { min: 2, max: 10 }), el('p', { class: 'note' }, 'Une forme vectorielle par couleur, posée au centre du plan de travail.'),
        bt('Vectoriser', () => {
          const r = vectorize(src, kv); if (!r) return toast('Image vide'); const b = doc.boards[0], sc = Math.min(b.w * .8 / r.W, b.h * .8 / r.H), M = mul(mTrans(b.x + (b.w - r.W * sc) / 2, b.y + (b.h - r.H * sc) / 2), mScale(sc, sc));
          const kids = r.layers.map((l, i) => ({ ...mkPath(mapSubs(l.subs, M), [{ type: 'solid', color: l.hex, opacity: 1, on: true }], [], i ? `Couleur ${i + 1}` : 'Fond'), rule: 'evenodd' }));
          const g = mkGroup(kids, 'Image vectorisée'); doc.nodes.push(g); S.sel = new Set([g.id]); commit('Vectoriser une image'); toast(`${kids.length} formes créées`); d.close();
        }, 'btn plein'));
    }
  };
  const tabs = el('div', { class: 'seg' }, [['palette', 'Palette'], ['motif', 'Motif sans raccord'], ['vecteur', 'Vectoriser']].map(([m, l]) => { const b = bt(l, () => { mode = m; tabs.querySelectorAll('button').forEach(q => q.setAttribute('aria-pressed', String(q === b))); show(); }, '', { 'aria-pressed': String(m === mode) }); return b; }));
  const [row, cam] = sourceRow(d, c => { src = c; cx = cy = null; show(); });
  d.querySelector('form').append(row, cam, el('div', { class: 'cap-corps' }, pv, el('div', { class: 'cap-cote' }, tabs, out)));
  show();
}

// ---------- Contraste (WCAG 2 et APCA) et palettes ----------
const relLum = h => { const [r, g, b] = hexRgb(col(h)).map(toLin); return .2126 * r + .7152 * g + .0722 * b; };
const wcagRatio = (a, b) => { const x = relLum(a), y = relLum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
function apcaLc(txt, bg) { // APCA 0.0.98G : Lc ≈ 75 pour un texte courant, 60 au minimum
  const Y = h => { const [r, g, b] = hexRgb(col(h)).map(v => (v / 255) ** 2.4); const y = .2126729 * r + .7151522 * g + .072175 * b; return y > .022 ? y : y + (.022 - y) ** 1.414; };
  const yt = Y(txt), yb = Y(bg);
  if (yb > yt) { const s = (yb ** .56 - yt ** .57) * 1.14; return s < .1 ? 0 : (s - .027) * 100; }
  const s = (yb ** .65 - yt ** .62) * 1.14; return s > -.1 ? 0 : (s + .027) * 100;
}
// La plus petite retouche de clarté (OKLCH, teinte gardée) qui atteint le ratio voulu
function fixContrast(fg, bg, target) {
  const [L, C, H] = okLch(fg); let best = null;
  for (const dir of [1, -1]) for (let l = L; l >= 0 && l <= 1; l += dir * .004) { const h = fromLch([l, C, H]); if (wcagRatio(h, bg) >= target) { if (!best || Math.abs(l - L) < best.d) best = { h, d: Math.abs(l - L) }; break; } }
  return best?.h || null;
}
const HARMONIES = {
  analogue: ['Analogue', ([L, C, H]) => [[L, C, H - 30], [L, C, H - 15], [L, C, H], [L, C, H + 15], [L, C, H + 30]]],
  complementaire: ['Complémentaire', ([L, C, H]) => [[L - .18, C, H], [L, C, H], [L + .18, C * .6, H], [L, C, H + 180], [L + .15, C * .7, H + 180]]],
  divisee: ['Complémentaires voisines', ([L, C, H]) => [[L - .15, C, H], [L, C, H], [L, C, H + 150], [L, C, H + 210], [L + .2, C * .5, H]]],
  triade: ['Triade', ([L, C, H]) => [[L, C, H], [L, C, H + 120], [L, C, H + 240], [L + .2, C * .5, H], [L - .2, C, H]]],
  tetrade: ['Tétrade', ([L, C, H]) => [[L, C, H], [L, C, H + 90], [L, C, H + 180], [L, C, H + 270], [L + .22, C * .4, H]]],
  mono: ['Monochrome', ([, C, H]) => [.28, .42, .56, .7, .84].map((l, i) => [l, C * (1 - Math.abs(i - 2) * .18), H])],
};
const harmony = (base, rule) => HARMONIES[rule][1](okLch(base)).map(([l, c, h]) => fromLch([clamp(l, .05, .98), Math.max(0, c), (h % 360 + 360) % 360]));

function contrastDialog() {
  const sel = selected().find(n => n.fills?.some(f => f.type === 'solid' && isOn(f)));
  let fg = sel ? col(sel.fills.find(f => f.type === 'solid' && isOn(f)).color) : '#17242E', bg = col(doc.boards[0].bg || '#FFFFFF'), base = '#2B5FB3', rule = 'analogue';
  const d = atelier('Contraste et palettes'), res = el('div', { class: 'ct-res' }), palBox = el('div'), form = d.querySelector('form');
  const colorField = (label, get, set) => {
    const c = el('input', { type: 'color', value: get().toLowerCase(), 'aria-label': label }), h = el('input', { value: get(), 'aria-label': label + ', code', spellcheck: 'false' });
    c.addEventListener('input', () => { set(c.value.toUpperCase()); h.value = get(); draw(); });
    h.addEventListener('change', () => { let v = h.value.trim().replace(/^#?/, '#'); if (/^#[0-9a-f]{3}$/i.test(v)) v = '#' + [...v.slice(1)].map(q => q + q).join(''); if (/^#[0-9a-f]{6}$/i.test(v)) { set(v.toUpperCase()); c.value = v.toLowerCase(); } h.value = get(); draw(); });
    const f = el('label', { class: 'ct-champ' }, el('span', {}, label), c, h); f.sync = () => { c.value = get().toLowerCase(); h.value = get(); }; return f;
  };
  const F = colorField('Texte', () => fg, v => { fg = v; }), B = colorField('Fond', () => bg, v => { bg = v; }), Bs = colorField('Couleur de départ', () => base, v => { base = v; });
  const draw = () => {
    const r = wcagRatio(fg, bg), lc = apcaLc(fg, bg), badge = (l, okk) => el('span', { class: 'ct-badge' + (okk ? ' ok' : '') }, (okk ? '✓ ' : '✗ ') + l);
    res.replaceChildren(
      el('div', { class: 'ct-demo', style: `color:${fg};background:${bg}` }, el('strong', {}, 'Titre lisible'), el('span', {}, 'Le texte courant doit rester confortable à lire, même en petit.')),
      el('div', { class: 'ct-score' }, el('b', {}, r.toFixed(2).replace('.', ',') + ' : 1'), el('span', { class: 'vide' }, `APCA Lc ${Math.round(Math.abs(lc))}`)),
      el('div', { class: 'rangee' }, badge('AA texte', r >= 4.5), badge('AA grand texte', r >= 3), badge('AAA texte', r >= 7), badge('AAA grand texte', r >= 4.5)),
      el('div', { class: 'rangee' }, ...[[4.5, 'Corriger pour AA'], [7, 'Corriger pour AAA']].map(([t, l]) => bt(l, () => { const h = fixContrast(fg, bg, t) || fixContrast(bg, fg, t); if (!h) return toast('Impossible avec cette teinte'); if (fixContrast(fg, bg, t)) fg = h; else bg = h; F.sync(); B.sync(); draw(); }, 'btn', { disabled: r >= t })),
        bt('Inverser', () => { [fg, bg] = [bg, fg]; F.sync(); B.sync(); draw(); }),
        bt('Appliquer au texte sélectionné', () => { const ns = selected().filter(n => n.fills); if (!ns.length) return toast('Sélectionne l’objet ou le texte à recolorer'); ns.forEach(n => { const f = n.fills.find(q => q.type === 'solid' && isOn(q)); if (f) f.color = fg; else n.fills.push({ type: 'solid', color: fg, opacity: 1, on: true }); }); commit('Couleur lisible'); toast('Couleur appliquée'); }, 'btn plein')));
    const cols = harmony(base, rule);
    palBox.replaceChildren(
      el('div', { class: 'rangee' }, Bs, pick('Harmonie', rule, Object.entries(HARMONIES).map(([k, [l]]) => [k, l]), v => { rule = v; draw(); })),
      el('div', { class: 'ct-pal' }, cols.map(h => el('button', { type: 'button', class: 'ct-sw', title: `${h} : clic pour le prendre comme texte, Maj + clic comme fond`, style: `background:${h};color:${wcagRatio(h, '#FFFFFF') >= wcagRatio(h, '#111111') ? '#fff' : '#111'}`, onclick: e => { if (e.shiftKey) bg = h; else fg = h; F.sync(); B.sync(); draw(); } }, el('span', {}, h), el('small', {}, `${wcagRatio(h, '#FFFFFF').toFixed(1).replace('.', ',')} sur blanc`)))),
      bt('Ajouter la palette aux nuances', () => { cols.forEach((h, i) => doc.swatches.push({ id: uid(), name: `${HARMONIES[rule][0]} ${i + 1}`, c: h })); commit('Palette générée'); toast('5 nuances ajoutées'); }));
  };
  form.append(el('div', { class: 'ct-corps' }, el('section', {}, el('h3', {}, 'Contraste'), el('div', { class: 'rangee' }, F, B), res), el('section', {}, el('h3', {}, 'Palette'), palBox)));
  draw();
}

// ---------- Matériau depuis une photo ----------
function boxBlur(a, W, H, r) { // flou séparable par sommes glissantes, bords prolongés
  r = Math.max(0, Math.round(r)); if (!r) return Float32Array.from(a); const t = new Float32Array(a.length), o = new Float32Array(a.length), n = 2 * r + 1;
  for (let y = 0; y < H; y++) { let s = 0; for (let k = -r; k <= r; k++) s += a[y * W + clamp(k, 0, W - 1)]; for (let x = 0; x < W; x++) { t[y * W + x] = s / n; s += a[y * W + Math.min(W - 1, x + r + 1)] - a[y * W + Math.max(0, x - r)]; } }
  for (let x = 0; x < W; x++) { let s = 0; for (let k = -r; k <= r; k++) s += t[clamp(k, 0, H - 1) * W + x]; for (let y = 0; y < H; y++) { o[y * W + x] = s / n; s += t[Math.min(H - 1, y + r + 1) * W + x] - t[Math.max(0, y - r) * W + x]; } }
  return o;
}
function matMaps(cv, o, max) {
  const s = fitCanvas(cv, max, true), W = s.width, H = s.height, d = pixels(s).data, N = W * H, lum = new Float32Array(N);
  for (let i = 0; i < N; i++) lum[i] = (.2126 * toLin(d[i * 4]) + .7152 * toLin(d[i * 4 + 1]) + .0722 * toLin(d[i * 4 + 2])) ** (1 / 2.2);
  const k = W / 512, fine = boxBlur(lum, W, H, o.detail * k), wide = boxBlur(lum, W, H, Math.max(W, H) / 6), h = new Float32Array(N);
  for (let i = 0; i < N; i++) h[i] = fine[i] - wide[i] * o.delight;
  let lo = Infinity, hi = -Infinity; h.forEach(v => { lo = Math.min(lo, v); hi = Math.max(hi, v); });
  for (let i = 0; i < N; i++) h[i] = clamp(((h[i] - lo) / ((hi - lo) || 1) - .5) * o.depth + .5, 0, 1);
  const nrm = new Float32Array(N * 3), rough = new Float32Array(N), g = (x, y) => h[clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)], st = o.strength * 6 / k;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (g(x + 1, y - 1) + 2 * g(x + 1, y) + g(x + 1, y + 1) - g(x - 1, y - 1) - 2 * g(x - 1, y) - g(x - 1, y + 1)) * st, dy = (g(x - 1, y + 1) + 2 * g(x, y + 1) + g(x + 1, y + 1) - g(x - 1, y - 1) - 2 * g(x, y - 1) - g(x + 1, y - 1)) * st;
    const l = Math.hypot(dx, dy, 1), i = y * W + x; nrm[i * 3] = -dx / l; nrm[i * 3 + 1] = dy / l; nrm[i * 3 + 2] = 1 / l; // normales façon OpenGL : y vers le haut
    rough[i] = clamp(o.rough + (.5 - lum[i]) * .5 + (1 - h[i]) * .15, 0, 1);
  }
  const map = f => { const c = newCanvas(W, H), x = c.getContext('2d'), im = x.createImageData(W, H); for (let i = 0; i < N; i++) { const v = f(i); im.data[i * 4] = v[0]; im.data[i * 4 + 1] = v[1]; im.data[i * 4 + 2] = v[2]; im.data[i * 4 + 3] = 255; } x.putImageData(im, 0, 0); return c; };
  return {
    W, H, d, h, nrm, rough,
    maps: () => ({ Couleur: s, Hauteur: map(i => [h[i] * 255, h[i] * 255, h[i] * 255]), Normales: map(i => [(nrm[i * 3] * .5 + .5) * 255, (nrm[i * 3 + 1] * .5 + .5) * 255, (nrm[i * 3 + 2] * .5 + .5) * 255]), Rugosité: map(i => [rough[i] * 255, rough[i] * 255, rough[i] * 255]) }),
  };
}
// Aperçu éclairé : diffus + reflet de Blinn-Phong dont la netteté dépend de la rugosité ; la lumière suit le pointeur
function relight(m, c, lx, ly) {
  const x = c.getContext('2d'), im = x.createImageData(m.W, m.H), D = im.data, l = Math.hypot(lx, ly, .7), L = [lx / l, -ly / l, .7 / l], hl = Math.hypot(L[0], L[1], L[2] + 1), Hh = [L[0] / hl, L[1] / hl, (L[2] + 1) / hl];
  for (let i = 0; i < m.W * m.H; i++) {
    const n0 = m.nrm[i * 3], n1 = m.nrm[i * 3 + 1], n2 = m.nrm[i * 3 + 2], df = Math.max(0, n0 * L[0] + n1 * L[1] + n2 * L[2]), r = m.rough[i], sp = (1 - r) ** 2 * Math.max(0, n0 * Hh[0] + n1 * Hh[1] + n2 * Hh[2]) ** (6 + (1 - r) * 140) * 1.4;
    for (let k = 0; k < 3; k++) D[i * 4 + k] = m.d[i * 4 + k] * (.18 + .95 * df) + 255 * sp; D[i * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0);
}
function materialDialog() {
  let src = layerSource(); const o = { detail: 2, delight: .7, depth: 1, strength: 1, rough: .55 }, d = atelier('Matériau depuis une photo'), form = d.querySelector('form');
  const pv = newCanvas(256, 256), thumbs = el('div', { class: 'mat-cartes' }), side = el('div', { class: 'mat-reglages' }); pv.className = 'mat-apercu'; let m = null, light = [-.5, -.5];
  const run = () => { if (!src) { thumbs.replaceChildren(el('p', { class: 'vide' }, 'Choisis un calque pixel, une photo ou la caméra.')); return; } m = matMaps(src, o, 256); pv.width = m.W; pv.height = m.H; relight(m, pv, ...light); thumbs.replaceChildren(...Object.entries(m.maps()).map(([k, c]) => { c.className = 'mat-vignette'; return el('figure', {}, c, el('figcaption', {}, k)); })); };
  pv.addEventListener('pointermove', e => { if (!m) return; const r = pv.getBoundingClientRect(); light = [((e.clientX - r.left) / r.width - .5) * 2, ((e.clientY - r.top) / r.height - .5) * 2]; relight(m, pv, ...light); });
  const sl = (k, l, min, max, f = 100) => slider(l, Math.round(o[k] * f), v => { o[k] = v / f; run(); }, { min, max });
  const full = () => { if (!src) { toast('Choisis d’abord une image'); return null; } return matMaps(src, o, 1024).maps(); };
  side.append(sl('detail', 'Finesse du relief', 0, 12, 1), sl('delight', 'Retirer l’éclairage', 0, 100), sl('depth', 'Profondeur', 20, 300), sl('strength', 'Force du relief', 10, 400), sl('rough', 'Rugosité', 0, 100),
    el('p', { class: 'note' }, 'Passe la souris sur l’aperçu pour déplacer la lumière.'),
    el('div', { class: 'rangee' }, bt('Ajouter en calques', () => {
      const mp = full(); if (!mp) return; const b = doc.boards[0], c0 = mp.Couleur, sc = Math.min(1, b.w / c0.width, b.h / c0.height), w = c0.width * sc, h = c0.height * sc;
      const g = mkGroup(Object.entries(mp).reverse().map(([k, c]) => { const n = mkPixel(addBitmap(c), w, h, mTrans(b.x, b.y), `Carte ${k.toLowerCase()}`); if (k !== 'Couleur') n.hidden = true; return n; }), 'Matériau'); doc.nodes.push(g); S.sel = new Set([g.id]); commit('Matériau depuis une photo'); toast('Quatre cartes ajoutées (les trois techniques sont masquées)'); d.close();
    }, 'btn plein'), bt('Télécharger les cartes', async () => {
      const mp = full(); if (!mp) return; for (const [k, c] of Object.entries(mp)) { const b = await new Promise(r => c.toBlob(r, 'image/png')); download(b, `materiau-${slug(k)}.png`); await new Promise(r => setTimeout(r, 350)); }
    })));
  const [row, cam] = sourceRow(d, c => { src = c; run(); });
  form.append(row, cam, el('div', { class: 'mat-corps' }, el('div', {}, pv, thumbs), side)); run();
}

// ---------- Signature d'auteur dans les PNG ----------
// Bloc iTXt « tangente-provenance » : manifeste (auteur, date, document, étapes de l'historique, empreinte SHA-256 de l'image sans ce bloc)
// signé en ECDSA P-256. La clé privée reste dans ce navigateur. Ce n'est pas un certificat C2PA : la signature prouve que
// l'image n'a pas changé depuis, et qu'elle vient de la même clé que les autres images signées ici.
const SIG_KEY = 'tangente-provenance';
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function pngChunks(u) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10]; if (u.length < 8 || sig.some((v, i) => u[i] !== v)) return null; const v = new DataView(u.buffer, u.byteOffset, u.byteLength), out = []; let p = 8;
  while (p + 12 <= u.length) { const len = v.getUint32(p), type = String.fromCharCode(...u.subarray(p + 4, p + 8)); out.push({ type, start: p, end: p + 12 + len, data: u.subarray(p + 8, p + 8 + len) }); p += 12 + len; if (type === 'IEND') break; }
  return out;
}
const isOurs = c => c.type === 'iTXt' && new TextDecoder().decode(c.data.subarray(0, SIG_KEY.length + 1)) === SIG_KEY + '\0';
function pngWithout(u, cs) { const keep = cs.filter(c => !isOurs(c)), out = new Uint8Array(8 + keep.reduce((a, c) => a + c.end - c.start, 0)); out.set(u.subarray(0, 8)); let p = 8; keep.forEach(c => { out.set(u.subarray(c.start, c.end), p); p += c.end - c.start; }); return out; }
function pngChunk(type, data) { const u = new Uint8Array(12 + data.length), v = new DataView(u.buffer); v.setUint32(0, data.length); u.set(new TextEncoder().encode(type), 4); u.set(data, 8); v.setUint32(8 + data.length, crc32(u.subarray(4, 8 + data.length))); return u; }
const hexOf = b => [...new Uint8Array(b)].map(v => v.toString(16).padStart(2, '0')).join('');
const toB64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function sigKeys() {
  let k = await kvGet('cle-signature').catch(() => null); if (k?.priv && k?.pub) return k;
  const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']), j = await crypto.subtle.exportKey('jwk', p.publicKey);
  k = { priv: p.privateKey, pub: { kty: j.kty, crv: j.crv, x: j.x, y: j.y } }; await kvSet('cle-signature', k); return k;
}
const keyPrint = async j => hexOf(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(j.x + '.' + j.y))).slice(0, 16).replace(/(.{4})(?!$)/g, '$1 ').toUpperCase();
async function signPng(blob, author) {
  const u = new Uint8Array(await blob.arrayBuffer()), cs = pngChunks(u); if (!cs) return blob;
  const base = pngWithout(u, cs), steps = []; for (let n = hist.nodes[hist.cur]; n && steps.length < 24; n = hist.nodes[n.parent]) steps.unshift(n.name || n.label);
  const manifest = { v: 1, app: 'Tangente', author: author || 'Anonyme', created: new Date().toISOString(), document: doc.name, steps, sha256: hexOf(await crypto.subtle.digest('SHA-256', base)) };
  const k = await sigKeys(), sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.priv, new TextEncoder().encode(JSON.stringify(manifest)));
  const text = new TextEncoder().encode(JSON.stringify({ manifest, signature: toB64(sig), key: k.pub })), head = new TextEncoder().encode(SIG_KEY + '\0\0\0\0\0'), data = new Uint8Array(head.length + text.length); data.set(head); data.set(text, head.length);
  const iend = pngChunks(base).at(-1), ch = pngChunk('iTXt', data), out = new Uint8Array(base.length + ch.length); out.set(base.subarray(0, iend.start)); out.set(ch, iend.start); out.set(base.subarray(iend.start), iend.start + ch.length);
  return new Blob([out], { type: 'image/png' });
}
async function verifyPng(file) {
  const u = new Uint8Array(await file.arrayBuffer()), cs = pngChunks(u); if (!cs) return { err: 'Ce fichier n’est pas un PNG.' };
  const c = cs.find(isOurs); if (!c) return { err: 'Aucune signature Tangente dans cette image.' };
  let p; try { const raw = new TextDecoder().decode(c.data), i = raw.indexOf('{'); p = JSON.parse(raw.slice(i)); } catch { return { err: 'Signature illisible.' }; }
  const key = await crypto.subtle.importKey('jwk', { ...p.key, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']).catch(() => null); if (!key) return { err: 'Clé publique illisible.' };
  const sigOk = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(p.signature), new TextEncoder().encode(JSON.stringify(p.manifest))).catch(() => false);
  const same = hexOf(await crypto.subtle.digest('SHA-256', pngWithout(u, cs))) === p.manifest.sha256, mine = await kvGet('cle-signature').catch(() => null);
  return { sigOk, same, m: p.manifest, print: await keyPrint(p.key), mine: !!mine?.pub && mine.pub.x === p.key.x && mine.pub.y === p.key.y };
}
function verifyDialog() {
  const i = el('input', { type: 'file', accept: 'image/png' });
  i.addEventListener('change', async () => {
    const f = i.files[0]; if (!f) return; const r = await verifyPng(f), d = atelier('Vérifier une signature'), form = d.querySelector('form');
    if (r.err) { form.append(el('p', {}, r.err)); return; }
    const ok = r.sigOk && r.same, date = new Date(r.m.created).toLocaleString('fr', { dateStyle: 'long', timeStyle: 'short' });
    form.append(el('p', { class: 'sig-etat' + (ok ? ' ok' : '') }, ok ? 'Signature valide : l’image n’a pas changé depuis.' : !r.sigOk ? 'Signature invalide : le manifeste a été modifié.' : 'L’image a été modifiée après la signature.'),
      el('dl', { class: 'sig-infos' }, el('dt', {}, 'Auteur'), el('dd', {}, r.m.author), el('dt', {}, 'Signée le'), el('dd', {}, date), el('dt', {}, 'Document'), el('dd', {}, r.m.document || '—'),
        el('dt', {}, 'Clé'), el('dd', {}, r.print + (r.mine ? ' (ta clé, celle de ce navigateur)' : '')), el('dt', {}, 'Historique'), el('dd', {}, el('ol', {}, (r.m.steps || []).map(s => el('li', {}, s))))),
      el('p', { class: 'note' }, 'La signature prouve que l’image vient de cette clé et n’a pas bougé depuis. Pour prouver ton identité, donne l’empreinte de ta clé à l’avance (sur ton site, par exemple).'));
  });
  i.click();
}

// Calque › Vectoriser le calque : une forme par couleur, posée exactement sur le dessin ; le calque pixel est masqué, pas supprimé
function vectorizeLayer(k) {
  const n = autoPixel(); if (!n) return toast('Aucun calque pixel à vectoriser');
  const c = canvasOf(n), f = Math.min(1, 512 / Math.max(c.width, c.height)), t = newCanvas(Math.max(1, Math.round(c.width * f)), Math.max(1, Math.round(c.height * f))), tx = t.getContext('2d', { willReadFrequently: true });
  tx.drawImage(c, 0, 0, t.width, t.height); const d = tx.getImageData(0, 0, t.width, t.height).data; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, see = false;
  for (let j = 0; j < t.height; j++) for (let i = 0; i < t.width; i++) { const a = d[(j * t.width + i) * 4 + 3]; if (a) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); } if (a < 250) see = true; }
  if (x1 < 0) return toast('Ce calque est vide');
  // on recadre sur le dessin (pixels du calque, avec une petite marge) pour garder toute la finesse disponible
  const q = 1 / f, cx = Math.max(0, Math.floor((x0 - 1) * q)), cy = Math.max(0, Math.floor((y0 - 1) * q)), cw = Math.min(c.width, Math.ceil((x1 + 2) * q)) - cx, ch = Math.min(c.height, Math.ceil((y1 + 2) * q)) - cy;
  const crop = newCanvas(cw, ch); crop.getContext('2d').drawImage(c, -cx, -cy);
  const r = vectorize(crop, k, 1600, !see, 1.6); if (!r) return toast('Ce calque est vide');
  const sx = n.w / c.width, sy = n.h / c.height, M = mul(n.m, mul(mTrans(cx * sx, cy * sy), mScale(cw / r.W * sx, ch / r.H * sy)));
  const kids = r.layers.map((l, i) => ({ ...mkPath(mapSubs(l.subs, M), [{ type: 'solid', color: l.hex, opacity: 1, on: true }], [], `Couleur ${i + 1}`), rule: 'evenodd' }));
  if (!kids.length) return toast('Rien à vectoriser');
  const g = mkGroup(kids, n.name + ' (vecteur)'), at = locate(n.id); at.list.splice(at.i + 1, 0, g); n.hidden = true;
  S.sel = new Set([g.id]); setTool('select'); commit('Vectoriser le calque'); toast(`${kids.length} formes créées ; le calque pixel est masqué`);
}
CMD.push(C('vlayer', 'Vectoriser le calque…', () => { if (autoPixel()) ask('Nombre de couleurs (2 à 12)', 6, v => vectorizeLayer(clamp(Math.round(v), 2, 12))); else toast('Aucun calque pixel à vectoriser'); }));
CMD.push(C('capture', 'Capturer depuis une photo…', () => captureDialog()), C('material', 'Matériau depuis une photo…', () => materialDialog()),
  C('contrast', 'Contraste et palettes…', () => contrastDialog()), C('verify', 'Vérifier une signature…', () => verifyDialog()));
