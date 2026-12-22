// CMJN sans profil ICC : un modèle de presse offset sur papier couché, proche de FOGRA39.
// Mélange des encres : Neugebauer à 16 primaires (Demichel), avec l'effet Yule-Nielsen (n = 1,8)
// qui rend compte de la lumière diffusée dans le papier. Les primaires sont les couleurs Lab
// mesurées de la norme, arrondies. Intention de rendu : colorimétrie relative (le blanc du papier
// devient le blanc de l'écran). Noir : remplacement des gris moyen, encrage total limité à 300 %.
'use strict';

const CM_LAB = { // L, a, b sous D50
  w: [95, 0, -2], c: [55, -37, -50], m: [48, 74, -3], y: [89, -5, 93], my: [47, 68, 48], cy: [50, -65, 27], cm: [24, 22, -46], cmy: [23, 0, 0], k: [16, 0, 0],
};
const CM_N = 1.8, CM_TAC = 3, CM_OUT = 3; // Yule-Nielsen, encrage total, écart (ΔE) au-delà duquel une couleur est hors gamme
const cmF = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
const cmFi = t => t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27);
const labXyz = ([L, a, b], W = [.9642, 1, .8249]) => { const fy = (L + 16) / 116; return [W[0] * cmFi(fy + a / 500), W[1] * cmFi(fy), W[2] * cmFi(fy - b / 200)]; };
const xyzLab = ([X, Y, Z]) => { const fx = cmF(X), fy = cmF(Y), fz = cmF(Z); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]; }; // blanc relatif (1,1,1)
// Primaires relatives au papier, élevées à 1/n une fois pour toutes
const CM_P = (() => {
  const paper = labXyz(CM_LAB.w), rel = k => labXyz(CM_LAB[k]).map((v, i) => v / paper[i]), K = rel('k');
  const base = ['w', 'c', 'm', 'y', 'cm', 'cy', 'my', 'cmy'].map(rel), withK = base.map(p => p.map((v, i) => v * K[i] / 1)); // l'encre noire filtre ce qui est dessous
  return [...base, ...withK].map(p => p.map(v => v ** (1 / CM_N)));
})();
function cmykRel(c, m, y, k) { // CMJN (0…1) → XYZ relatif au papier
  const C = 1 - c, M = 1 - m, Y = 1 - y, w = [C * M * Y, c * M * Y, C * m * Y, C * M * y, c * m * Y, c * M * y, C * m * y, c * m * y], o = [0, 0, 0];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) o[j] += w[i] * ((1 - k) * CM_P[i][j] + k * CM_P[i + 8][j]);
  return o.map(v => v ** CM_N);
}
const cmykLab = (c, m, y, k) => xyzLab(cmykRel(c, m, y, k));
// Compensation du point noir : le noir de l'écran devient le noir le plus profond de la presse
const CM_BK = cmykRel(2 / 3, 2 / 3, 2 / 3, 1), toPress = x => x.map((v, i) => CM_BK[i] + v * (1 - CM_BK[i])), toScreen = x => x.map((v, i) => (v - CM_BK[i]) / (1 - CM_BK[i]));
// Écran sRGB ↔ XYZ relatif au blanc D65
const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, gam = v => 255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055);
const D65 = [.95047, 1, 1.08883];
function rgbRel([r, g, b]) { r = lin(r); g = lin(g); b = lin(b); return [(.4124 * r + .3576 * g + .1805 * b) / D65[0], .2126 * r + .7152 * g + .0722 * b, (.0193 * r + .1192 * g + .9505 * b) / D65[2]]; }
function relRgb([x, y, z]) { x *= D65[0]; z *= D65[2]; return [3.2406 * x - 1.5372 * y - .4986 * z, -.9689 * x + 1.8758 * y + .0415 * z, .0557 * x - .204 * y + 1.057 * z].map(v => clamp(gam(Math.max(0, v)), 0, 255)); }
const dE = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
// Cherche C, M, J pour un noir donné (Levenberg-Marquardt borné). L'écart est pondéré :
// la teinte compte plus que la saturation, et la saturation plus que la clarté, pour qu'une couleur
// hors gamme soit ramenée vers la même teinte, comme le ferait une intention perceptive.
function weigher(T) {
  const ch = Math.hypot(T[1], T[2]), u = ch > 4 ? [T[1] / ch, T[2] / ch] : null;
  return lab => { const r = [lab[0] - T[0], lab[1] - T[1], lab[2] - T[2]]; if (!u) return r; return [r[0] * .7, (r[1] * u[0] + r[2] * u[1]) * .6, (-r[1] * u[1] + r[2] * u[0]) * 1.6]; };
}
// Inconnues C, M, J, N. Écarts : couleur pondérée (3), noir tiré vers son idéal k0, encrage au-delà de 300 %.
// Le noir n'est donc jamais choisi par paliers : les dégradés restent continus, même hors gamme.
function solveCmyk(T, k0, s, wr = weigher(T)) {
  const res = x => { const l = wr(cmykLab(x[0], x[1], x[2], x[3])), t = x[0] + x[1] + x[2] + x[3] - CM_TAC; return [l[0], l[1], l[2], (x[3] - k0) * 6, t > 0 ? t * 60 : 0]; };
  const sq = r => r.reduce((a, v) => a + v * v, 0);
  let x = s.slice(), f = res(x), err = sq(f), lam = 1e-3;
  for (let it = 0; it < 40 && err > 1e-5; it++) {
    const J = [0, 1, 2, 3].map(j => { const h = x[j] > .5 ? -1e-3 : 1e-3, q = x.slice(); q[j] += h; const g = res(q); return g.map((v, i) => (v - f[i]) / h); });
    const N = J.map(a => J.map(b => a.reduce((z, v, i) => z + v * b[i], 0))), g = J.map(a => -a.reduce((z, v, i) => z + v * f[i], 0));
    let moved = false;
    for (let t = 0; t < 6 && !moved; t++) {
      const dl = gauss(N.map((row, a) => row.map((v, b) => v + (a === b ? lam * (v + 1e-6) : 0))), g); if (!dl) { lam *= 10; continue; }
      const y = x.map((v, a) => clamp(v + dl[a], 0, 1)), fy = res(y), ey = sq(fy);
      if (ey < err) { x = y; f = fy; err = ey; lam = Math.max(1e-7, lam / 5); moved = true; } else lam *= 8;
    }
    if (!moved) break;
  }
  return { x, err };
}
function gauss(A, b) { // petit système linéaire, pivot partiel
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-14) return null; [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } }
  const x = new Array(n).fill(0); for (let r = n - 1; r >= 0; r--) { let v = M[r][n]; for (let k = r + 1; k < n; k++) v -= M[r][k] * x[k]; x[r] = v / M[r][r]; } return x;
}
const m3det = a => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
// sRGB (0…255) → { cmyk, proof (sRGB après impression simulée), dE } ; hint : solution voisine pour partir de près
function toCmyk(rgb, hint) {
  const T = xyzLab(toPress(rgbRel(rgb))), wr = weigher(T), kn = 1 - Math.max(...rgb) / 255, k0 = clamp((kn - .2) / .8, 0, 1) ** 1.2 * .95;
  const naive = [...rgb.map(v => clamp((1 - v / 255 - k0) / (1 - k0 || 1), 0, 1)), k0];
  const starts = [...(hint ? [hint] : []), naive, [.5, .5, .5, k0], [1, 0, 0, k0], [0, 1, 0, k0], [0, 0, 1, k0], [1, 1, 0, k0], [0, 1, 1, k0], [1, 0, 1, k0]];
  let sol = null; for (const s of starts) { const o = solveCmyk(T, k0, s, wr); if (!sol || o.err < sol.err - 1e-6) sol = o; if (sol.err < .02) break; }
  let [c, m, y, k] = sol.x; const ink = c + m + y; if (ink + k > CM_TAC) { const f = (CM_TAC - k) / ink; c *= f; m *= f; y *= f; }
  return done({ c: [c, m, y, k], e: dE(cmykLab(c, m, y, k), T) });
}
function done(best) { const [c, m, y, k] = best.c; return { cmyk: best.c, proof: relRgb(toScreen(cmykRel(c, m, y, k))), dE: best.e }; }
const cmykToHex = (c, m, y, k) => rgbHex(relRgb(toScreen(cmykRel(c, m, y, k))));

// ---------- Table 17³ pour les images et l'écran ----------
let CM_LUT = null; const CM_G = 17;
function cmLut() {
  if (CM_LUT) return CM_LUT; const n = CM_G;
  if (typeof CM_LUT_B64 === 'string') { const b = Uint8Array.from(atob(CM_LUT_B64), q => q.charCodeAt(0)); if (b.length === n * n * n * 32) return CM_LUT = new Float32Array(b.buffer); } // table précalculée (js/cmyk-lut.js)
  const L = new Float32Array(n * n * n * 8);
  for (let r = 0; r < n; r++) for (let g = 0; g < n; g++) { let h = null; for (let b = 0; b < n; b++) { const o = toCmyk([r, g, b].map(v => v * 255 / (n - 1)), h), i = ((r * n + g) * n + b) * 8; h = o.cmyk; L.set([...o.cmyk, ...o.proof, o.dE], i); } }
  return CM_LUT = L;
}
// Interpolation trilinéaire : 8 valeurs (C, M, J, N, R, V, B épreuve, ΔE)
function cmLook(L, r, g, b, out) {
  const s = (CM_G - 1) / 255, fr = r * s, fg = g * s, fb = b * s, r0 = Math.min(fr | 0, CM_G - 2), g0 = Math.min(fg | 0, CM_G - 2), b0 = Math.min(fb | 0, CM_G - 2), dr = fr - r0, dg = fg - g0, db = fb - b0;
  for (let k = 0; k < 8; k++) out[k] = 0;
  for (let c = 0; c < 8; c++) { const ir = c >> 2 & 1, ig = c >> 1 & 1, ib = c & 1, w = (ir ? dr : 1 - dr) * (ig ? dg : 1 - dg) * (ib ? db : 1 - db); if (!w) continue; const i = (((r0 + ir) * CM_G + g0 + ig) * CM_G + b0 + ib) * 8; for (let k = 0; k < 8; k++) out[k] += w * L[i + k]; }
  return out;
}
// Épreuve écran et alerte de gamme sur un canvas déjà dessiné
S.proof = false; S.gamut = false;
function proofCanvas(cv, { proof = true, gamut = false } = {}) {
  const x = cv.getContext('2d', { willReadFrequently: true }), im = x.getImageData(0, 0, cv.width, cv.height), d = im.data, L = cmLut(), o = new Float32Array(8), W = cv.width;
  let last = -1, lr = 0, lg = 0, lb = 0, out = false;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue; const key = d[i] << 16 | d[i + 1] << 8 | d[i + 2];
    if (key !== last) { cmLook(L, d[i], d[i + 1], d[i + 2], o); last = key; lr = o[4]; lg = o[5]; lb = o[6]; out = o[7] > CM_OUT; }
    if (gamut && out) { const p = i / 4, h = ((p % W) + ((p / W) | 0)) >> 2 & 1; d[i] = d[i + 1] = d[i + 2] = h ? 128 : 160; continue; }
    if (proof) { d[i] = lr; d[i + 1] = lg; d[i + 2] = lb; }
  }
  x.putImageData(im, 0, 0);
}
// ---------- TIFF CMJN (non compressé, 8 bits par encre) ----------
function tiffCmyk(cv, dpi = 72) {
  const W = cv.width, H = cv.height, src = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data, L = cmLut(), o = new Float32Array(8), px = new Uint8Array(W * H * 4);
  let last = -1, q = [0, 0, 0, 0];
  for (let i = 0; i < W * H; i++) { const a = src[i * 4 + 3] / 255, r = 255 + (src[i * 4] - 255) * a, g = 255 + (src[i * 4 + 1] - 255) * a, b = 255 + (src[i * 4 + 2] - 255) * a, key = Math.round(r) << 16 | Math.round(g) << 8 | Math.round(b); // aplati sur le papier
    if (key !== last) { cmLook(L, r, g, b, o); q = [o[0], o[1], o[2], o[3]].map(v => Math.round(clamp(v, 0, 1) * 255)); last = key; } px.set(q, i * 4); }
  const tags = [[256, 4, 1, W], [257, 4, 1, H], [258, 3, 4, 'bps'], [259, 3, 1, 1], [262, 3, 1, 5], [273, 4, 1, 'data'], [277, 3, 1, 4], [278, 4, 1, H], [279, 4, 1, px.length], [282, 5, 1, 'res'], [283, 5, 1, 'res'], [284, 3, 1, 1], [296, 3, 1, 2], [332, 3, 1, 1]];
  const ifd = 8, extra = ifd + 2 + tags.length * 12 + 4, bpsAt = extra, resAt = extra + 8, dataAt = resAt + 8, buf = new ArrayBuffer(dataAt + px.length), v = new DataView(buf);
  v.setUint16(0, 0x4949); v.setUint16(2, 42, true); v.setUint32(4, ifd, true); v.setUint16(ifd, tags.length, true);
  tags.forEach(([t, type, n, val], i) => { const at = ifd + 2 + i * 12; v.setUint16(at, t, true); v.setUint16(at + 2, type, true); v.setUint32(at + 4, n, true);
    const x = val === 'bps' ? bpsAt : val === 'data' ? dataAt : val === 'res' ? resAt : val; if (type === 3 && n === 1) v.setUint16(at + 8, x, true); else v.setUint32(at + 8, x, true); });
  for (let i = 0; i < 4; i++) v.setUint16(bpsAt + i * 2, 8, true); v.setUint32(resAt, Math.round(dpi), true); v.setUint32(resAt + 4, 1, true);
  new Uint8Array(buf, dataAt).set(px); return new Blob([buf], { type: 'image/tiff' });
}

// ---------- Commandes ----------
CMD.push(C('proof', 'Épreuve écran CMJN (presse, papier couché)', () => { S.proof = !S.proof; toast(S.proof ? 'Épreuve CMJN : l’écran montre l’impression sur papier couché' : 'Épreuve CMJN désactivée'); refresh(); }, 'ctrl+alt+y'),
  C('gamut', 'Alerte de gamme CMJN', () => { S.gamut = !S.gamut; toast(S.gamut ? 'Les zones hachurées de gris sortent de la gamme d’impression' : 'Alerte de gamme désactivée'); refresh(); }, 'ctrl+shift+y'));

// ---------- Champs CMJN du sélecteur de couleur ----------
function cmykRow(hex, set) {
  const o = toCmyk(hexRgb(col(hex))), v = o.cmyk.map(q => Math.round(q * 100)), out = o.dE > CM_OUT;
  const f = (lab, i) => el('label', { class: 'champ cmjn' }, el('span', {}, lab), el('input', { inputmode: 'numeric', value: v[i], 'aria-label': `${['Cyan', 'Magenta', 'Jaune', 'Noir'][i]} en %`, onchange: e => { const n = clamp(+String(e.target.value).replace(',', '.') || 0, 0, 100); v[i] = n; set(cmykToHex(...v.map(q => q / 100))); } }));
  return el('div', { class: 'cmjn-bloc' }, el('div', { class: 'cmjn-champs' }, f('C', 0), f('M', 1), f('J', 2), f('N', 3)),
    el('p', { class: 'vide' + (out ? ' hors-gamme' : '') }, out ? `Hors gamme d’impression (écart ${String(Math.round(o.dE)).replace('.', ',')}). ` : `Imprimable, encrage ${v.reduce((a, b) => a + b, 0)} %.`,
      out ? el('button', { class: 'lien', type: 'button', onclick: () => set(rgbHex(o.proof)) }, 'Prendre la couleur imprimable') : null));
}
