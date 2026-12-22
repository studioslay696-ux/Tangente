// Import PSD / PSB, lu octet par octet, sans bibliothèque.
// Garde : calques pixel (position, opacité, opacité du fond, mode de fusion, visibilité, nom accentué),
// groupes, masques de calque. Compressions : brute, RLE (PackBits), ZIP avec ou sans prédiction.
// Modes : RVB, niveaux de gris, CMJN (conversion simple), 8 ou 16 bits.
// Les textes, effets et calques de réglage arrivent tels que Photoshop les a pixellisés dans le fichier.
'use strict';

const PSD_BLEND = { norm: 'normal', pass: 'normal', diss: 'normal', dark: 'darken', 'mul ': 'multiply', idiv: 'color-burn', lbrn: 'color-burn', dkCl: 'darken', lite: 'lighten', scrn: 'screen', 'div ': 'color-dodge', lddg: 'color-dodge', lgCl: 'lighten',
  over: 'overlay', sLit: 'soft-light', hLit: 'hard-light', vLit: 'hard-light', lLit: 'hard-light', pLit: 'hard-light', hMix: 'hard-light', diff: 'difference', smud: 'exclusion', fsub: 'difference', fdiv: 'color-dodge', 'hue ': 'hue', 'sat ': 'saturation', colr: 'color', 'lum ': 'luminosity' };

function psdReader(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf); let o = 0;
  const need = n => { if (o + n > buf.byteLength) throw new Error('Fichier PSD tronqué'); };
  const r = {
    get pos() { return o; }, set pos(x) { o = x; }, u8,
    u1: () => { need(1); return v.getUint8(o++); }, u2: () => { need(2); const x = v.getUint16(o); o += 2; return x; }, i2: () => { need(2); const x = v.getInt16(o); o += 2; return x; },
    u4: () => { need(4); const x = v.getUint32(o); o += 4; return x; }, i4: () => { need(4); const x = v.getInt32(o); o += 4; return x; },
    u8b: () => { need(8); const x = v.getUint32(o) * 2 ** 32 + v.getUint32(o + 4); o += 8; return x; },
    str: n => { need(n); let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(u8[o + i]); o += n; return s; },
    bytes: n => { need(n); const b = u8.subarray(o, o + n); o += n; return b; },
    skip: n => { need(n); o += n; },
  };
  return r;
}
function packBitsRow(src, at, len, dst, d0, width) { // décompresse une ligne
  let i = at, d = d0; const end = at + len, stop = d0 + width;
  while (i < end && d < stop) { let n = src[i++]; if (n < 128) { n++; for (let k = 0; k < n && d < stop; k++) dst[d++] = src[i++]; } else if (n > 128) { n = 257 - n; const b = src[i++]; for (let k = 0; k < n && d < stop; k++) dst[d++] = b; } }
}
async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')); return new Uint8Array(await new Response(s).arrayBuffer());
}
// Lit un canal (w × h) ; renvoie des valeurs 8 bits
async function psdChannel(r, w, h, depth, comp, len, psb) {
  const bpc = depth === 16 ? 2 : depth === 32 ? 4 : 1, rowB = depth === 1 ? Math.ceil(w / 8) : w * bpc, out = new Uint8Array(w * h);
  let raw;
  if (comp === 0) raw = r.bytes(Math.min(len, rowB * h));
  else if (comp === 1) {
    const counts = []; for (let y = 0; y < h; y++) counts.push(psb ? r.u4() : r.u2()); raw = new Uint8Array(rowB * h); let at = r.pos;
    for (let y = 0; y < h; y++) { packBitsRow(r.u8, at, counts[y], raw, y * rowB, rowB); at += counts[y]; } r.pos = at;
  } else if (comp === 2 || comp === 3) {
    raw = await inflate(r.bytes(len));
    if (comp === 3) { // prédiction : chaque valeur est l'écart avec la précédente sur la ligne
      if (bpc === 1) for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) raw[y * w + x] = (raw[y * w + x] + raw[y * w + x - 1]) & 255;
      else if (bpc === 2) for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) { const i = (y * w + x) * 2, p = (raw[i - 2] << 8 | raw[i - 1]) + (raw[i] << 8 | raw[i + 1]) & 65535; raw[i] = p >> 8; raw[i + 1] = p & 255; }
      else throw new Error('PSD 32 bits compressé avec prédiction : non pris en charge');
    }
  } else throw new Error('Compression PSD inconnue');
  if (depth === 8) out.set(raw.subarray(0, w * h));
  else if (depth === 16) for (let i = 0; i < w * h; i++) out[i] = raw[i * 2];
  else if (depth === 1) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = raw[y * rowB + (x >> 3)] & (128 >> (x & 7)) ? 0 : 255;
  else { const dv = new DataView(raw.buffer, raw.byteOffset); for (let i = 0; i < w * h; i++) out[i] = Math.round(clamp(dv.getFloat32(i * 4), 0, 1) ** (1 / 2.2) * 255); }
  return out;
}
// Canaux → canvas RVBA
function psdCanvas(w, h, mode, ch) {
  const c = newCanvas(w, h), x = c.getContext('2d'), im = x.createImageData(w, h), d = im.data, A = ch[-1], n = w * h;
  for (let i = 0; i < n; i++) {
    let R, G, B;
    if (mode === 4) { const C = ch[0]?.[i] ?? 255, M = ch[1]?.[i] ?? 255, Y = ch[2]?.[i] ?? 255, K = ch[3]?.[i] ?? 255; R = C * K / 255; G = M * K / 255; B = Y * K / 255; } // valeurs déjà inversées dans le fichier
    else if (mode === 1 || mode === 8 || mode === 0) R = G = B = ch[0]?.[i] ?? 0;
    else { R = ch[0]?.[i] ?? 0; G = ch[1]?.[i] ?? 0; B = ch[2]?.[i] ?? 0; }
    d[i * 4] = R; d[i * 4 + 1] = G; d[i * 4 + 2] = B; d[i * 4 + 3] = A ? A[i] : 255;
  }
  x.putImageData(im, 0, 0); return c;
}

async function parsePsd(buf) {
  const r = psdReader(buf);
  if (r.str(4) !== '8BPS') throw new Error('Ce n’est pas un fichier Photoshop');
  const ver = r.u2(), psb = ver === 2; if (ver !== 1 && ver !== 2) throw new Error('Version PSD inconnue');
  r.skip(6); const nch = r.u2(), H = r.u4(), W = r.u4(), depth = r.u2(), mode = r.u2();
  if (![0, 1, 3, 4, 8].includes(mode)) throw new Error(['Bitmap', 'Niveaux de gris', 'Couleurs indexées', 'RVB', 'CMJN', '', '', 'Multicanal', 'Bichromie', 'Lab'][mode] + ' : mode non pris en charge, repasse le fichier en RVB');
  r.skip(r.u4()); r.skip(r.u4()); // données de couleur, ressources
  const lmLen = psb ? r.u8b() : r.u4(), lmEnd = r.pos + lmLen, layers = [];
  let found = false;
  const readLayers = async (end, depthL) => {
    let n = r.i2(); n = Math.abs(n); const recs = [];
    for (let i = 0; i < n; i++) {
      const L = { top: r.i4(), left: r.i4(), bottom: r.i4(), right: r.i4(), ch: [] }; const nc = r.u2();
      for (let k = 0; k < nc; k++) L.ch.push({ id: r.i2(), len: psb ? r.u8b() : r.u4() });
      if (r.str(4) !== '8BIM') throw new Error('Calque illisible'); L.blend = r.str(4); L.opacity = r.u1() / 255; L.clip = r.u1(); const fl = r.u1(); L.hidden = !!(fl & 2); r.skip(1);
      const xl = r.u4(), xEnd = r.pos + xl;
      const ml = r.u4(); if (ml) { const m0 = r.pos; L.mask = { top: r.i4(), left: r.i4(), bottom: r.i4(), right: r.i4(), def: r.u1() }; const mf = r.u1(); L.mask.off = !!(mf & 2); r.pos = m0 + ml; }
      r.skip(r.u4()); const nl = r.u1(); L.name = r.str(nl); r.skip((4 - (nl + 1) % 4) % 4);
      try { L.name = decodeURIComponent(escape(L.name)); } catch { /* nom en Mac Roman : gardé tel quel */ }
      while (r.pos + 12 <= xEnd) {
        const sig = r.str(4); if (sig !== '8BIM' && sig !== '8B64') break; const key = r.str(4);
        const big = psb && ['LMsk', 'Lr16', 'Lr32', 'Layr', 'Mt16', 'Mt32', 'Mtrn', 'Alph', 'FMsk', 'lnk2', 'FEid', 'FXid', 'PxSD'].includes(key), len = big ? r.u8b() : r.u4(), at = r.pos;
        if (key === 'luni') { const c = r.u4(); let s = ''; for (let j = 0; j < c; j++) s += String.fromCharCode(r.u2()); L.name = s.replace(/\0+$/, ''); }
        else if (key === 'lsct' || key === 'lsdk') { L.section = r.u4(); if (len >= 12 && r.str(4) === '8BIM') L.blend = r.str(4); }
        else if (key === 'iOpa') L.fill = r.u1() / 255;
        else if (key === 'TySh') L.text = true;
        else if (['SoCo', 'GdFl', 'PtFl', 'levl', 'curv', 'brit', 'hue2', 'blnc', 'selc', 'mixr', 'grdm', 'phfl', 'expA', 'vibA', 'nvrt', 'post', 'thrs', 'clrL'].includes(key)) L.adjust = key;
        r.pos = at + len; if (r.pos > xEnd) break;
      }
      r.pos = xEnd; recs.push(L);
    }
    for (const L of recs) { // données d'image, dans l'ordre des enregistrements
      const w = L.right - L.left, h = L.bottom - L.top, chans = {};
      for (const c of L.ch) {
        const start = r.pos, end = start + c.len; if (c.len < 2) { r.pos = end; continue; }
        const comp = r.u2(), M = c.id === -2 && L.mask, cw = M ? M.right - M.left : w, chh = M ? M.bottom - M.top : h;
        if (c.id >= -2 && cw > 0 && chh > 0) { try { chans[c.id] = await psdChannel(r, cw, chh, depthL, comp, c.len - 2, psb); } catch (e) { if (/prédiction|inconnue/.test(e.message)) L.lost = true; else throw e; } }
        r.pos = end;
      }
      if (w > 0 && h > 0 && !L.lost) L.canvas = psdCanvas(w, h, mode, chans);
      if (L.mask && chans[-2]) L.maskData = chans[-2];
    }
    return recs;
  };
  if (lmLen) {
    const liLen = psb ? r.u8b() : r.u4(), liEnd = r.pos + liLen;
    if (liLen) { layers.push(...await readLayers(liEnd, depth)); found = true; }
    r.pos = liEnd; r.skip(r.u4()); // masque global
    while (!found && r.pos + 12 <= lmEnd) { // en 16 ou 32 bits, les calques sont dans un bloc à part
      const sig = r.str(4); if (sig !== '8BIM' && sig !== '8B64') break; const key = r.str(4), len = psb && ['Lr16', 'Lr32', 'Layr'].includes(key) ? r.u8b() : r.u4(), at = r.pos;
      if (key === 'Lr16' || key === 'Lr32' || key === 'Layr') { layers.push(...await readLayers(at + len, key === 'Lr16' ? 16 : key === 'Lr32' ? 32 : depth)); found = true; }
      r.pos = at + len + (len % 2);
    }
  }
  r.pos = lmEnd;
  let merged = null; // image aplatie, utile si le fichier n'a pas de calques
  if (!layers.length && r.pos + 2 <= buf.byteLength) {
    const comp = r.u2(), chans = {}, rowB = W * (depth === 16 ? 2 : depth === 32 ? 4 : 1);
    if (comp === 1) { // les compteurs de toutes les lignes de tous les canaux viennent d'abord
      const counts = []; for (let i = 0; i < nch * H; i++) counts.push(psb ? r.u4() : r.u2()); let at = r.pos;
      const nUse = mode === 4 ? 4 : mode === 3 ? 3 : 1, alpha = nch > nUse;
      for (let c = 0; c < Math.min(nch, nUse + 1); c++) { const raw = new Uint8Array(rowB * H); for (let y = 0; y < H; y++) { packBitsRow(r.u8, at, counts[c * H + y], raw, y * rowB, rowB); at += counts[c * H + y]; } const o8 = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) o8[i] = depth === 16 ? raw[i * 2] : raw[i]; chans[c === nUse && alpha ? -1 : c] = o8; }
    } else if (comp === 0) { const nUse = mode === 4 ? 4 : mode === 3 ? 3 : 1; for (let c = 0; c < nUse; c++) chans[c] = await psdChannel(r, W, H, depth, 0, rowB * H, psb); }
    else throw new Error('Image aplatie compressée en ZIP : non prise en charge');
    merged = psdCanvas(W, H, mode, chans);
  }
  return { W, H, depth, mode, layers, merged };
}

// Construit l'arbre Tangente : les enregistrements vont du bas vers le haut,
// une fin de groupe (section 3) ouvre un groupe que l'enregistrement 1 ou 2 ferme et nomme.
function psdNodes(P, note) {
  const root = [], stack = [root];
  for (const L of P.layers) {
    const top = stack.at(-1);
    if (L.section === 3) { stack.push([]); continue; }
    if (L.section === 1 || L.section === 2) { const kids = stack.length > 1 ? stack.pop() : []; const g = mkGroup(kids, L.name || 'Groupe'); g.opacity = L.opacity; g.blend = PSD_BLEND[L.blend] || 'normal'; if (L.hidden) g.hidden = true; stack.at(-1).push(g); continue; }
    if (!L.canvas) { if (L.adjust) note.adjust++; else if (L.lost) note.lost++; continue; }
    const n = mkPixel(addBitmap(L.canvas), L.canvas.width, L.canvas.height, mTrans(L.left, L.top), L.name || 'Calque');
    n.opacity = L.opacity * (L.fill ?? 1); n.blend = PSD_BLEND[L.blend] || 'normal'; if (!PSD_BLEND[L.blend]) note.blend++; if (L.hidden) n.hidden = true; if (L.clip) note.clip++; if (L.text) note.text++;
    if (L.maskData) { // masque Photoshop : 255 visible, 0 caché ; ici l'opacité du masque dit ce qui est caché
      const M = L.mask, c = newCanvas(L.canvas.width, L.canvas.height), x = c.getContext('2d'), im = x.createImageData(c.width, c.height), mw = M.right - M.left;
      for (let y = 0; y < c.height; y++) for (let X = 0; X < c.width; X++) { const mx = X + L.left - M.left, my = y + L.top - M.top, v = mx >= 0 && my >= 0 && mx < mw && my < M.bottom - M.top ? L.maskData[my * mw + mx] : M.def; im.data[(y * c.width + X) * 4 + 3] = 255 - v; }
      x.putImageData(im, 0, 0); n.mask = { bmp: addBitmap(c), w: n.w, h: n.h, m: [...n.m], on: !M.off, density: 1, feather: 0 };
    }
    top.push(n);
  }
  while (stack.length > 1) { const kids = stack.pop(); stack.at(-1).push(mkGroup(kids, 'Groupe')); }
  return root; // du bas vers le haut, comme doc.nodes
}

async function importPsd(file) {
  const P = await parsePsd(await file.arrayBuffer()), note = { adjust: 0, lost: 0, blend: 0, clip: 0, text: 0 }, name = file.name.replace(/\.ps[db]$/i, '');
  let kids = psdNodes(P, note); if (!kids.length && P.merged) kids = [mkPixel(addBitmap(P.merged), P.W, P.H, ID, name)]; if (!kids.length) throw new Error('Aucun calque lisible dans ce fichier');
  const empty = !doc.nodes.length && !doc.edit, b = doc.boards[0];
  if (empty) { b.w = P.W; b.h = P.H; }
  const g = mkGroup(kids, name); doc.nodes.push(g);
  const k = empty ? 1 : Math.min(1, b.w / P.W, b.h / P.H); transform(g, mul(mTrans(b.x + (b.w - P.W * k) / 2, b.y + (b.h - P.H * k) / 2), mScale(k, k)));
  S.sel = new Set([g.id]); setTool('select'); commit('Importer un PSD'); if (empty) fitAll();
  const left = [note.text && `${note.text} texte${note.text > 1 ? 's' : ''} importé${note.text > 1 ? 's' : ''} en pixels`, note.adjust && `${note.adjust} réglage${note.adjust > 1 ? 's' : ''} ignoré${note.adjust > 1 ? 's' : ''}`, note.clip && `${note.clip} masque${note.clip > 1 ? 's' : ''} d’écrêtage non repris`, note.lost && `${note.lost} calque${note.lost > 1 ? 's' : ''} illisible${note.lost > 1 ? 's' : ''}`].filter(Boolean);
  const nb = countLeaves(g); toast(`${name} : ${nb} calque${nb > 1 ? 's' : ''} importé${nb > 1 ? 's' : ''}${left.length ? '. ' + left.join(', ') : ''}.`);
}
const countLeaves = g => g.children.reduce((a, c) => a + (c.type === 'group' ? countLeaves(c) : 1), 0);
