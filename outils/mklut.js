// Précalcule la table CMJN de Tangente, à relancer si le modèle de js/cmyk.js change :
//   node outils/mklut.js js/cmyk.js js/cmyk-lut.js
const fs = require('fs'), [src, outFile] = process.argv.slice(2);
let code = fs.readFileSync(src, 'utf8'); code = code.slice(0, code.indexOf('// Épreuve écran'));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rgbHex = a => '#' + a.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const t = Date.now(); const L = new Function('clamp', 'rgbHex', code + '\nreturn cmLut();')(clamp, rgbHex);
fs.writeFileSync(outFile, `// Table CMJN précalculée (17 × 17 × 17 entrées : C, M, J, N, épreuve R, V, B, écart) ; refaite par outils/mklut.js si le modèle change\nconst CM_LUT_B64 = '${Buffer.from(L.buffer).toString('base64')}';\n`);
console.log('ok', Date.now() - t, 'ms', fs.statSync(outFile).size, 'octets');
