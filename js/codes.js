// Codes-barres EAN-13 et QR codes : vectoriels, avec leur marge blanche protégée.
'use strict';

// ---------- EAN-13 ----------
const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_R = EAN_L.map(s => [...s].map(c => c === '1' ? '0' : '1').join(''));
const EAN_G = EAN_R.map(s => [...s].reverse().join(''));
const EAN_PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const eanCheck = d12 => { let s = 0; for (let i = 0; i < 12; i++) s += +d12[i] * (i % 2 ? 3 : 1); return (10 - s % 10) % 10; };
// 12 chiffres : on calcule le 13e ; 13 chiffres : on vérifie le dernier
function eanValid(v) {
  const s = String(v).replace(/\s/g, '');
  if (!/^\d{12,13}$/.test(s)) return { ok: false, msg: 'Un code EAN-13 a 12 ou 13 chiffres.' };
  const c = eanCheck(s.slice(0, 12));
  if (s.length === 13 && +s[12] !== c) return { ok: false, msg: `Chiffre de contrôle faux : le dernier chiffre devrait être ${c}.` };
  return { ok: true, code: s.slice(0, 12) + c };
}
function eanBits(code) {
  const p = EAN_PAR[+code[0]]; let b = '101';
  for (let i = 1; i <= 6; i++) b += (p[i - 1] === 'L' ? EAN_L : EAN_G)[+code[i]];
  b += '01010'; for (let i = 7; i <= 12; i++) b += EAN_R[+code[i]];
  return b + '101';
}
// Le groupe : marge blanche, barres en un seul tracé, chiffres dessous. Taille nominale 100 % : 37,29 × 25,93 mm.
function mkEan(value, x, y, scale = 1, color = '#000000') {
  const v = eanValid(value); if (!v.ok) throw new Error(v.msg);
  const MMk = 96 / 25.4, m = .33 * scale * MMk, bits = eanBits(v.code), q0 = 11, W = (q0 + 95 + 7) * m, hBar = 22.85 * scale * MMk, hGuard = hBar + 5 * m, H = 25.93 * scale * MMk;
  const guard = new Set([0, 1, 2, 45, 46, 47, 48, 49, 92, 93, 94]), subs = [];
  for (let i = 0; i < 95;) {
    if (bits[i] !== '1') { i++; continue; }
    let j = i; while (j < 95 && bits[j] === '1' && guard.has(j) === guard.has(i)) j++;
    const x0 = x + (q0 + i) * m, x1 = x + (q0 + j) * m, h = guard.has(i) ? hGuard : hBar;
    subs.push({ closed: true, pts: [P(x0, y), P(x1, y), P(x1, y + h), P(x0, y + h)] }); i = j;
  }
  const solid = c => [{ type: 'solid', color: c, opacity: 1, on: true }];
  const bg = mkShape('rect', x, y - 2 * m, W, H + 2 * m, { fills: solid('#FFFFFF'), name: 'Marge blanche' });
  const bars = { ...mkPath(subs, solid(color), [], 'Barres') };
  const fs = 2.9 * scale * MMk, ty = y + hBar + fs * .95, txt = (t, cx) => mkText(cx, ty, t, { size: fs, font: 'Bricolage Grotesque', fills: solid(color), align: 'center', name: 'Chiffres' });
  const kids = [bg, bars, txt(v.code[0], x + q0 * m * .45), txt(v.code.slice(1, 7), x + (q0 + 3 + 21) * m), txt(v.code.slice(7), x + (q0 + 50 + 21) * m)];
  return { ...mkGroup(kids, 'Code-barres EAN-13'), code: { type: 'ean13', value: v.code, scale } };
}

// ---------- QR code (octets, correction M, versions 1 à 10) ----------
// [blocs du 1er groupe, données par bloc, blocs du 2e groupe, données par bloc, correction par bloc]
const QR_M = [null, [1, 16, 0, 0, 10], [1, 28, 0, 0, 16], [1, 44, 0, 0, 26], [2, 32, 0, 0, 18], [2, 43, 0, 0, 24], [4, 27, 0, 0, 16], [4, 31, 0, 0, 18], [2, 38, 2, 39, 22], [3, 36, 2, 37, 22], [4, 43, 1, 44, 26]];
const QR_ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const gfMul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 255; };
function rsDivisor(n) { const r = new Array(n).fill(0); r[n - 1] = 1; let root = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = gfMul(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = gfMul(root, 2); } return r; }
function rsRemainder(data, div) { const r = new Array(div.length).fill(0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((d, i) => { r[i] ^= gfMul(d, f); }); } return r; }
function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let ver = 0; for (let v = 1; v <= 10; v++) { const t = QR_M[v], cap = (t[0] * t[1] + t[2] * t[3]) * 8; if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= cap) { ver = v; break; } }
  if (!ver) throw new Error('Texte trop long pour un QR code (environ 210 caractères au plus).');
  const T = QR_M[ver], dataCap = T[0] * T[1] + T[2] * T[3], bits = [];
  const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
  put(0, Math.min(4, dataCap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => a * 2 + b, 0));
  for (let p = 0; data.length < dataCap; p++) data.push(p % 2 ? 0x11 : 0xEC);
  // blocs, correction, entrelacement
  const blocks = [], div = rsDivisor(T[4]); let k = 0;
  for (let g = 0; g < 2; g++) for (let i = 0; i < T[g * 2]; i++) { const d = data.slice(k, k + T[g * 2 + 1]); k += d.length; blocks.push({ d, e: rsRemainder(d, div) }); }
  const cw = [], maxD = Math.max(...blocks.map(b => b.d.length));
  for (let i = 0; i < maxD; i++) blocks.forEach(b => { if (i < b.d.length) cw.push(b.d[i]); });
  for (let i = 0; i < T[4]; i++) blocks.forEach(b => cw.push(b.e[i]));
  // motifs fixes
  const N = 17 + 4 * ver, M = Array.from({ length: N }, () => new Array(N).fill(0)), F = Array.from({ length: N }, () => new Array(N).fill(false));
  const fn = (x, y, d) => { M[y][x] = d ? 1 : 0; F[y][x] = true; };
  for (let i = 0; i < N; i++) { fn(6, i, i % 2 === 0); fn(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && y >= 0 && x < N && y < N) fn(x, y, d !== 2 && d !== 4); } };
  finder(3, 3); finder(N - 4, 3); finder(3, N - 4);
  const al = QR_ALIGN[ver];
  al.forEach((a, i) => al.forEach((b, j) => { if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) fn(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  const format = mask => { const d = (0 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((d << 10) | r) ^ 0x5412;
    const bit = i => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) fn(8, i, bit(i)); fn(8, 7, bit(6)); fn(8, 8, bit(7)); fn(7, 8, bit(8)); for (let i = 9; i < 15; i++) fn(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) fn(N - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) fn(8, N - 15 + i, bit(i)); fn(8, N - 8, true); };
  format(0);
  if (ver >= 7) { let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25); const b = (ver << 12) | r; for (let i = 0; i < 18; i++) { const d = ((b >>> i) & 1) === 1, a = N - 11 + i % 3, c = Math.floor(i / 3); fn(a, c, d); fn(c, a, d); } }
  // données en zigzag
  let i = 0;
  for (let right = N - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < N; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? N - 1 - v : v;
      if (!F[y][x] && i < cw.length * 8) { M[y][x] = (cw[i >>> 3] >>> (7 - (i & 7))) & 1; i++; }
    }
  }
  // masque : on garde celui qui donne le moins de défauts
  const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
  const apply = m => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!F[y][x] && MASKS[m](x, y)) M[y][x] ^= 1; };
  const score = () => {
    let s = 0, dark = 0;
    const line = get => { let run = 1, pat = ''; for (let a = 0; a < N; a++) { const c = get(a); pat += c; if (a && c === get(a - 1)) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else run = 1; } s += 40 * ((pat.match(/(?=10111010000|00001011101)/g) || []).length); };
    for (let y = 0; y < N; y++) line(x => M[y][x]); for (let x = 0; x < N; x++) line(y => M[y][x]);
    for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) s += 3; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) dark += M[y][x];
    return s + 10 * Math.floor(Math.abs(dark * 20 - N * N * 10) / (N * N));
  };
  let best = 0, bestS = Infinity;
  for (let m = 0; m < 8; m++) { apply(m); format(m); const s = score(); if (s < bestS) { bestS = s; best = m; } apply(m); }
  apply(best); format(best);
  return M;
}
// Le groupe : marge de 4 modules, modules sombres en un seul tracé
function mkQr(text, x, y, size = 20 * 96 / 25.4, color = '#000000') {
  const M = qrMatrix(text), N = M.length, m = size / (N + 8), subs = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N;) {
    if (!M[r][c]) { c++; continue; } let e = c; while (e < N && M[r][e]) e++;
    const x0 = x + (4 + c) * m, x1 = x + (4 + e) * m, y0 = y + (4 + r) * m, y1 = y0 + m; subs.push({ closed: true, pts: [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)] }); c = e;
  }
  const solid = c => [{ type: 'solid', color: c, opacity: 1, on: true }];
  return { ...mkGroup([mkShape('rect', x, y, size, size, { fills: solid('#FFFFFF'), name: 'Marge blanche' }), mkPath(subs, solid(color), [], 'Modules')], 'QR code'), code: { type: 'qr', value: text, size } };
}
