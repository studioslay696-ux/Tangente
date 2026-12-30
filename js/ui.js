// Interface : outils, options, inspecteur, calques, couleurs, historique, menus.
'use strict';

function el(tag, attrs = {}, ...ch) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v; else if (k === 'value') e.value = v; else if (k === 'checked') e.checked = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...ch.flat(9).filter(c => c !== null && c !== undefined && c !== false)); return e;
}

// ---------- Icônes maison (grille de 20) ----------
const ICO = {
  select: '<path d="M5 3l10 7-5 1-2.5 5z"/>', direct: '<path class="p" d="M5 3l10 7-5 1-2.5 5z"/>',
  pen: '<path d="M4 16l2-7 5-5 5 5-5 5zM4 16l5.5-5.5"/><circle cx="10.5" cy="9.5" r="1.2"/>', curve: '<path d="M3 15c3-13 7 5 14-10"/><circle class="p" cx="3" cy="15" r="1.8"/><circle class="p" cx="17" cy="5" r="1.8"/><circle class="p" cx="9.3" cy="9.6" r="1.8"/>',
  pencil: '<path d="M4 16l1-4 8.5-8.5 3 3L8 15zM11.5 5.5l3 3"/>', line: '<path d="M4 16L16 4"/>',
  rect: '<rect x="3.5" y="5" width="13" height="10"/>', ellipse: '<ellipse cx="10" cy="10" rx="7" ry="6"/>', polygon: '<path d="M10 3l6.5 3.7v6.6L10 17l-6.5-3.7V6.700z"/>', star: '<path d="M10 3l2 4.800 5 .4-3.800 3.300 1.200 5L10 13.800 5.600 16.500l1.200-5L3 8.200l5-.4z"/>',
  text: '<path d="M4 6V4h12v2M10 4v12M7.500 16h5"/>', scissors: '<circle cx="5.500" cy="5.500" r="2.300"/><circle cx="5.500" cy="14.500" r="2.300"/><path d="M7.400 6.800L17 14M7.400 13.200L17 6"/>',
  builder: '<path class="p" d="M10 6.200a5.200 5.200 0 0 1 0 7.600 5.200 5.200 0 0 1 0-7.600z"/><circle cx="7" cy="10" r="4.800"/><circle cx="13" cy="10" r="4.800"/>', gradient: '<rect x="3" y="5" width="14" height="10"/><path d="M6 5v10M8.500 5v10M12 5v10"/>', mesh: '<path d="M3.500 4.500C8 3.500 12 5.500 16.500 4.500L16 15.500C12 16.500 8 14.500 4 15.500z"/><path d="M10 4.300C9 8 11 12 10 15.200M3.800 10C8 9 12 11 16.200 10"/>',
  picker: '<path d="M11 6l3 3M4 16l1-3 6.500-6.500 2 2L7 15zM12 5l1.500-1.500a1.800 1.800 0 0 1 3 3L15 8z"/>',
  brush: '<path d="M16.500 3.500L9 11M9 11c-3-1-4 1-4 2.500S4 16 3 16.500c4 .8 7-.5 7-3.500a2 2 0 0 0-1-2z"/>', eraser: '<path d="M7 16l-3.500-3.500 8-8 5 5L10 16zM7.500 8.500l5 5M7 16h9"/>', clone: '<path d="M8 9V6.500a2.300 2.300 0 1 1 4 0V9l3.500 1.500V13h-11v-2.500zM4.500 16h11"/>',
  board: '<path d="M6 2v16M14 2v16M2 6h16M2 14h16"/>', hand: '<path d="M6 11V6.500a1.200 1.200 0 0 1 2.300 0V9M8.300 9V4.500a1.200 1.200 0 0 1 2.300 0V9M10.600 9V5.200a1.200 1.200 0 0 1 2.300 0V10M12.900 7.500a1.200 1.200 0 0 1 2.300 0V12c0 3-1.800 5-4.500 5S6.800 15.500 3.800 11.500c-.6-1 .8-2 1.700-1.200L6 11"/>',
  symbol: '<rect x="3" y="3" width="8.500" height="8.500"/><path d="M14 7v7H7M17 10v7h-7"/>',
  vbrush: '<path d="M2.500 17.500c3 0 4.500-1.200 5-3.200.300-1.300-.700-2.300-2-2-1.700.400-2 2.500-3 5.200z"/><path d="M7.500 12.300L17 3l.500 .500-8.700 9.900"/>',
  veraser: '<path d="M7.500 16.500l-4-4L12 4l5.500 5.500-7 7z"/><path class="p" d="M7.500 16.500l-4-4 4-4 5.500 5.500-3 2.500z"/><path d="M10.500 16.500H17"/>',
  knife: '<path d="M3 17L14.500 5.500c1.500-1.500 3-1.500 3.500-1-.500 2-2 4.500-5 6.500L8.500 14"/><path d="M3 17l5.500-3"/>',
  distort: '<path d="M3.500 5.500 15 3l1.500 14-12 -1.500z" stroke-dasharray="0"/><path d="M9 4.300 10 16.200M4 11l12.200-.6" opacity=".45"/><rect x="2" y="4" width="3" height="3" fill="currentColor"/><rect x="14.500" y="16" width="3" height="3" fill="currentColor"/>',
  width: '<path d="M2.500 10C7 9 11 6.500 17.500 6v8C11 13.500 7 11 2.500 10z"/><path d="M12.500 2.500v15M10.500 2.500h4M10.500 17.500h4"/>',
  heal: '<rect x="2.500" y="6.500" width="15" height="7" rx="3.500" transform="rotate(-45 10 10)"/><circle class="p" cx="10" cy="8.300" r=".9"/><circle class="p" cx="10" cy="11.700" r=".9"/><circle class="p" cx="8.300" cy="10" r=".9"/><circle class="p" cx="11.700" cy="10" r=".9"/>', crop: '<path d="M5.500 2.500v12h12M2.500 5.500h12v12"/>',
  marquee: '<rect x="3.5" y="4.5" width="13" height="11" stroke-dasharray="2.5 2.3"/>', lasso: '<path d="M6 13.500C2.500 12 2 8.500 4.500 6s8-3 11-1 2.500 6-.5 7.800-6 1.700-9 .7zM6 13.500c1.500.8 1.500 2.500-.5 3.500"/>', wand: '<path d="M4 16l7-7M13 3v3M13 10v3M8 6.500h3M15 6.500h3M9.500 3.500l1 1M16.500 10l-1-1M16.500 3.500l-1 1"/>', mask: '<rect x="3.500" y="4.500" width="13" height="11"/><circle class="p" cx="10" cy="10" r="3.300"/>',
  undo: '<path d="M7 4L3.500 7.500 7 11M4 7.500h7.500a4.500 4.500 0 0 1 0 9H8"/>', redo: '<path d="M13 4l3.500 3.500L13 11M16 7.500H8.500a4.500 4.500 0 0 0 0 9H12"/>',
  eye: '<path d="M2.500 10S5 5.500 10 5.500 17.500 10 17.500 10 15 14.500 10 14.500 2.500 10 2.500 10z"/><circle cx="10" cy="10" r="2"/>', eyeoff: '<path d="M2.500 10S5 5.500 10 5.500 17.500 10 17.500 10 15 14.500 10 14.500 2.500 10 2.500 10zM4 16L16 4"/>',
  lock: '<rect x="5" y="9" width="10" height="7"/><path d="M7 9V6.500a3 3 0 0 1 6 0V9"/>', unlock: '<rect x="5" y="9" width="10" height="7"/><path d="M7 9V6.500a3 3 0 0 1 5.800-1"/>',
  plus: '<path d="M10 4.500v11M4.500 10h11"/>', dup: '<rect x="3.500" y="6.500" width="9" height="10" rx="1"/><path d="M7.500 6.500V4.500a1 1 0 011-1h7a1 1 0 011 1v8a1 1 0 01-1 1h-3"/>', minus: '<path d="M4.500 10h11"/>', up: '<path d="M5.500 12L10 7.500l4.500 4.500"/>', down: '<path d="M5.500 8L10 12.500l4.500-4.500"/>', close: '<path d="M5.500 5.500l9 9M14.500 5.500l-9 9"/>', chev: '<path d="M8 5.500l4.500 4.500L8 14.500"/>', pin: '<circle cx="10" cy="7" r="3.500"/><path d="M10 10.500V17"/>',
  group: '<rect x="3.500" y="3.500" width="8" height="8"/><rect x="8.500" y="8.500" width="8" height="8"/>', box: '<path d="M3 6.500h14V16H3zM3 6.500l2-3h10l2 3M8 10h4"/>', clip: '<circle cx="10" cy="10" r="4.500"/><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4"/>', trash: '<path d="M4 6h12M8 6V4h4v2M5.500 6l1 11h7l1-11"/>',
  newpixel: '<path d="M3.500 3.500h13v13h-13z"/><path class="p" d="M3.500 10H10v6.500H3.500zM10 3.500h6.500V10H10z"/>', adjust: '<circle cx="10" cy="10" r="6.500"/><path class="p" d="M10 3.500a6.500 6.500 0 0 1 0 13z"/>',
  union: '<path d="M3.500 3.500h9v4h4v9h-9v-4h-4z"/>', subtract: '<path d="M3.500 3.500h9v4h-5v5h-4z"/><path stroke-dasharray="1.500 2.500" d="M12.500 7.500h4v9h-9v-4"/>', intersect: '<path class="p" d="M7.500 7.500h5v5h-5z"/><path stroke-dasharray="1.500 2.500" d="M3.500 3.500h9v9h-9zM7.500 7.500h9v9h-9z"/>', exclude: '<path d="M3.500 3.500h9v9h-9zM7.500 7.500h9v9h-9z"/><path stroke-width="2.500" d="M8.500 11.500l3-3"/>',
  al0: '<path d="M4 3v14M6.500 6h9M6.500 13h5" stroke-width="2"/>', al1: '<path d="M10 3v14M5 6h10M7 13h6" stroke-width="2"/>', al2: '<path d="M16 3v14M4.500 6h9M8.500 13h5" stroke-width="2"/>',
  at0: '<path d="M3 4h14M6 6.500v9M13 6.500v5" stroke-width="2"/>', at1: '<path d="M3 10h14M6 5v10M13 7v6" stroke-width="2"/>', at2: '<path d="M3 16h14M6 4.500v9M13 8.500v5" stroke-width="2"/>', dx: '<path d="M4 3v14M16 3v14M10 6v8" stroke-width="2"/>', dy: '<path d="M3 4h14M3 16h14M6 10h8" stroke-width="2"/>',
  kc: '<path d="M4 15L10 6l6 9"/><rect class="p" x="8" y="4" width="4" height="4"/>', ks: '<path d="M4 15c0-12 12-12 12 0M4 6h12"/><circle class="p" cx="10" cy="6" r="2"/>', ka: '<path d="M4 15c0-12 12-12 12 0M7 6h10"/><circle class="p" cx="10" cy="6" r="2"/>', ku: '<path d="M4 15c0-12 12-12 12 0"/><circle cx="10" cy="6" r="2.500"/>',
  flat: '<path d="M10 5H17v10h-7M10 10h7"/><path d="M10 3v14"/>', caprond: '<path d="M17 5h-7a5 5 0 0 0 0 10h7M10 10h7"/>', capcar: '<path d="M17 5H5v10h12M10 10h7"/>', jm: '<path d="M4 17V4h13M10 17v-7h7"/>', jr: '<path d="M4 17v-7a6 6 0 0 1 6-6h7M10 17v-7h7"/>', jb: '<path d="M4 17V9l5-5h8M10 17v-7h7"/>',
  swap: '<path d="M4 7.500h11.500M12.500 4.500l3 3-3 3M16 12.500H4.500M7.500 9.500l-3 3 3 3"/>', fliph: '<path d="M8 5L3 15h5zM12 5l5 10h-5z"/>', flipv: '<path d="M5 8L15 3v5zM5 12l10 5v-5z"/>',
  tl: '<path d="M4 5h12M4 10h7M4 15h10"/>', tc: '<path d="M4 5h12M6.500 10h7M5 15h10"/>', tr: '<path d="M4 5h12M9 10h7M6 15h10"/>', tj: '<path d="M4 5h12M4 10h12M4 15h12"/>', path: '<path d="M4 15c1-12 11 0 12-10"/>',
};
const icon = n => { const t = document.createElement('template'); t.innerHTML = `<svg class="i" viewBox="0 0 20 20" aria-hidden="true">${ICO[n]}</svg>`; return t.content.firstChild; };
const keyName = k => { if (!k) return ''; const plus = k.endsWith('++'), ps = (plus ? k.slice(0, -2) : k).split('+').filter(Boolean); if (plus) ps.push('+'); return ps.map(p => ({ ctrl: 'Ctrl', shift: 'Maj', alt: 'Alt', delete: 'Suppr' }[p] ?? p.toUpperCase())).join('+'); };
const ib = (ic, label, fn, x = {}) => el('button', { class: 'ico' + (x.class ? ' ' + x.class : ''), title: label, 'aria-label': label, 'aria-pressed': x.on === undefined ? null : String(x.on), type: 'button', onclick: fn, disabled: x.off }, icon(ic));

// ---------- Messages ----------
let toastT = 0;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('vu'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('vu'), 2600); }
const setSaved = m => { $('#etat').textContent = m; };

// Calcul dans les champs : « 120/3 », « +10 » ajoute, « 50% » de la valeur
function calc(txt, cur) {
  let s = String(txt).trim().replace(/,/g, '.').replace(/[×x]/g, '*').replace(/(px|°)$/, '');
  if (/^[\d.]+%$/.test(s)) return cur * parseFloat(s) / 100;
  if (/^[+*/]/.test(s)) s = `(${cur})${s}`;
  if (!s || !/^[-+*/().\d\s]+$/.test(s)) return null;
  try { const v = Function(`"use strict";return(${s})`)(); return Number.isFinite(v) ? v : null; } catch { return null; }
}

// ---------- Champs ----------
let hold = false, held = false; // pas de reconstruction pendant un glisser dans un panneau
const holdUI = () => { hold = true; addEventListener('pointerup', () => { hold = false; if (held) { held = false; renderUI(); } }, { once: true }); };
function num(label, val, fn, { min = -1e6, max = 1e6, step = 1, key = label, title, unit = '' } = {}) {
  const show = v => v === null || v === undefined ? '' : String(round(v, 2)).replace('.', ',') + unit;
  const inp = el('input', { value: show(val), 'aria-label': title || label, 'data-k': key, inputmode: 'text', autocomplete: 'off' });
  let cur = val ?? 0; const set = v => { if (v === null) { inp.value = show(cur); return; } cur = clamp(v, min, max); inp.value = show(cur); fn(cur); };
  inp.addEventListener('focus', () => inp.select());
  inp.addEventListener('change', () => { const t = unit ? inp.value.replace(unit, '') : inp.value; set(calc(t, cur)); });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); set(cur + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)); } });
  const lab = el('span', { title: 'Glisse pour ajuster (Maj : plus vite, Alt : plus fin)' }, label);
  // Glisser sur l'étiquette ou sur la valeur : la souris est capturée (comme dans Blender), donc la valeur continue de
  // monter ou descendre tant qu'on glisse, sans buter sur le bord de l'écran. Un simple clic sur la valeur la rend éditable.
  const scrub = (e, onValue) => {
    if (e.button !== 0 || (onValue && document.activeElement === inp)) return;
    e.preventDefault(); holdUI(); const v0 = cur; let acc = 0, lastX = e.clientX, lastY = e.clientY, moved = false, locked = false, skip = 0;
    const tgt = e.currentTarget, touch = e.pointerType !== 'mouse';
    const mv = q => {
      const dx = locked ? q.movementX : q.clientX - lastX, dy = locked ? q.movementY : q.clientY - lastY; lastX = q.clientX; lastY = q.clientY;
      // juste après le verrouillage de la souris, le navigateur envoie souvent un faux mouvement énorme : la valeur sautait au minimum (souvent 0)
      if (skip > 0) { skip--; return; }
      if (Math.abs(dx) > 120 || Math.abs(dy) > 120) return;
      acc += dx - dy; // vers la droite ou vers le haut : augmente
      if (!moved && Math.abs(acc) < 3) return;
      if (!moved) { moved = true; document.body.classList.add('scrub'); if (!touch && tgt.requestPointerLock) { try { const r = tgt.requestPointerLock(); r?.catch?.(() => {}); } catch { /* refusé : glisser normal */ } } }
      const k = q.shiftKey ? 10 : q.altKey ? .1 : 1, d = Math.trunc(acc / 2);
      set(round(v0 + d * step * k, 3)); hint(inp.value);
    };
    const lk = () => { locked = document.pointerLockElement === tgt; skip = 2; };
    const up = () => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); document.removeEventListener('pointerlockchange', lk);
      document.body.classList.remove('scrub'); if (document.pointerLockElement) document.exitPointerLock();
      if (moved) hint(); else if (onValue) { inp.focus(); setTimeout(() => inp.select()); } // après le clic, qui sinon replace le curseur
    };
    document.addEventListener('pointerlockchange', lk); addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  lab.addEventListener('pointerdown', e => scrub(e, false));
  inp.addEventListener('pointerdown', e => scrub(e, true));
  return el('div', { class: 'champ', title }, lab, inp);
}
function slider(label, val, fn, { min = 0, max = 100, step = 1, unit = '' } = {}) {
  const o = el('output', {}, val + unit), i = el('input', { type: 'range', min, max, step, 'aria-label': label, 'data-k': label, onpointerdown: holdUI }); i.value = val;
  i.addEventListener('input', () => { o.textContent = i.value + unit; fn(+i.value); }); return el('label', { class: 'curseur' }, el('span', {}, label), i, o);
}
const pick = (label, val, opts, fn) => { const s = el('select', { 'aria-label': label, 'data-k': label, onchange: () => fn(s.value) }, opts.map(([v, t]) => el('option', { value: v }, t))); s.value = val; return s; };
const bloc = (title, act, ...c) => el('section', { class: 'bloc' }, el('header', {}, el('h2', {}, title), act), ...c);

// ---------- Couleur ----------
const hsv = h => { const [r, g, b] = hexRgb(h).map(v => v / 255), M = Math.max(r, g, b), d = M - Math.min(r, g, b); let H = 0; if (d) H = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [H * 60, M ? d / M : 0, M]; };
const unhsv = ([h, s, v]) => rgbHex([5, 3, 1].map(n => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); }));
const cssPaint = p => { if (!p) return 'transparent'; if (p.type === 'solid') return `linear-gradient(${rgba(col(p.color), p.opacity)} 0 0)`; if (p.type === 'pattern') { const d = patDef(p.ref); return d ? `url(${vignette('pattern', d).toDataURL()}) 0 0 / 44px 32px` : 'transparent'; } if (p.type === 'mesh') return `url(${meshThumb(p)}) 0 0 / 100% 100%`; const s = gradStops(p).map(([o, c, a]) => `${rgba(c, a)} ${o * 100}%`).join(); return p.type === 'radial' ? `radial-gradient(${s})` : p.type === 'conic' ? `conic-gradient(${s})` : `linear-gradient(90deg,${s})`; };
const chip = (paint, label, fn) => { const b = el('button', { class: 'pastille', type: 'button', 'aria-label': label, title: label }); b.style.setProperty('--c', cssPaint(paint)); b.addEventListener('click', () => fn(b)); return b; };

// opts : { list(): peintures à modifier, grad: dégradés permis, prop, done(libellé) }
// Supprimer une nuance globale : les objets qui l'utilisaient gardent sa couleur, détachée
function deleteSwatch(id) {
  const s = doc.swatches.find(q => q.id === id); if (!s) return;
  const fix = o => { for (const k in o) { if (o[k] === '@' + s.id) o[k] = s.c; else if (o[k] && typeof o[k] === 'object') fix(o[k]); } };
  fix(allLists(doc)); fix(doc.boards); if (doc.edit) fix(doc.edit.boards); [S.fill, S.stroke, S.brush].forEach(fix);
  doc.swatches = doc.swatches.filter(q => q.id !== s.id); commit('Supprimer une nuance'); toast(`Nuance « ${s.name} » supprimée, les objets gardent sa couleur`);
}
// ---------- Couleurs harmonieuses ----------
// Cercle « Peinture » (rouge, jaune, bleu : rouge ↔ vert, bleu ↔ orange, jaune ↔ violet, comme sur le cercle des peintres)
// ou « Écran » (teintes perceptives OKLCH : la même clarté, la teinte tournée).
const HARM_RULES = { comp: ['Complémentaire', [180]], voisines: ['Complémentaires voisines', [150, 210]], triade: ['Triade', [120, 240]], tetrade: ['Carré', [90, 180, 270]], analogue: ['Analogues', [-30, 30]] };
const RYB = [[0, 0], [60, 30], [120, 60], [180, 120], [240, 240], [300, 280], [360, 360]]; // [angle peinture, teinte écran]
const rybMap = (h, from, to) => { h = (h % 360 + 360) % 360; for (let i = 1; i < RYB.length; i++) { const a = RYB[i - 1], b = RYB[i]; if (h <= b[from]) return a[to] + (h - a[from]) / ((b[from] - a[from]) || 1) * (b[to] - a[to]); } return h; };
let harmRule = 'comp', harmWheel = 'peinture';
function harmCols(hex, rule = harmRule, wheel = harmWheel) {
  const turns = HARM_RULES[rule][1];
  if (wheel === 'ecran') { const [L, C, H] = okLch(hex); return turns.map(t => fromLch([L, C, (H + t + 360) % 360])); }
  const [h, sat, v] = hsv(hex), r = rybMap(h, 1, 0); return turns.map(t => unhsv([rybMap(r + t, 0, 1) % 360, sat, v]));
}
function harmBloc(hex, use) {
  const grey = hsv(hex)[1] < .04, cols = grey ? [] : harmCols(hex);
  const add = () => { cols.forEach(h => doc.swatches.push({ id: uid(), name: h, c: h })); commit('Ajouter les couleurs harmonieuses'); toast(`${cols.length} nuance${cols.length > 1 ? 's' : ''} ajoutée${cols.length > 1 ? 's' : ''}`); };
  return el('div', { class: 'harmonie' },
    el('div', { class: 'rangee', style: 'flex-wrap:nowrap;gap:6px;align-items:center' },
      el('select', { 'aria-label': 'Règle d’harmonie', onchange: e => { harmRule = e.target.value; use(null); } }, Object.entries(HARM_RULES).map(([k, [l]]) => { const o = new Option(l, k); o.selected = k === harmRule; return o; })),
      el('div', { class: 'seg', role: 'group', 'aria-label': 'Cercle chromatique' }, [['peinture', 'Peinture', 'Cercle des peintres : rouge ↔ vert, bleu ↔ orange, jaune ↔ violet'], ['ecran', 'Écran', 'Cercle des écrans (OKLCH) : même clarté perçue, teinte opposée']].map(([k, l, t]) => el('button', { type: 'button', title: t, 'aria-pressed': String(harmWheel === k), onclick: () => { harmWheel = k; use(null); } }, l)))),
    grey ? el('p', { class: 'vide' }, 'Un gris n’a pas de teinte : choisis une couleur pour voir ses harmonies.')
      : el('div', { class: 'rangee', style: 'gap:5px;align-items:center' }, el('span', { class: 'harm-base', style: `background:${hex}`, title: `${hex} : la couleur choisie` }),
        ...cols.map(h => { const b = chip({ type: 'solid', color: h, opacity: 1 }, `${h} : clic pour l’appliquer`, () => use(h)); b.classList.add('harm-c'); return b; }),
        ib('plus', 'Ajouter ces couleurs aux nuances globales', add)));
}
function openPicker(anchor, { list, grad = false, prop = 'color', done, none }) {
  closePops(); const box = el('div', { class: 'pop couleur', role: 'dialog', 'aria-label': 'Couleur' }); let si = 0, H = null;
  const apply = (fn, l = 'Couleur') => { list().forEach(fn); done(l); };
  const cur = () => { const p = list()[0]; return p && (grad && isGrad(p) ? p.stops[Math.min(si, p.stops.length - 1)] : p); };
  const ck = () => { const p = list()[0]; return grad && isGrad(p) ? 'c' : prop; };
  const setC = (hex, link) => {
    const c = cur(), k = ck(), old = c[k];
    // les cases CMJN et l'alerte d'impression suivent la couleur pendant le geste (sauf si on est en train d'y taper)
    const cb = box.querySelector('.cmjn-bloc'); if (cb && !cb.contains(document.activeElement) && hex[0] === '#') cb.replaceWith(cmykRow(hex, h => { setC(h); draw(); }));
    if (!link && old?.[0] === '@') { const s = doc.swatches.find(q => q.id === old.slice(1)); if (s) { s.c = hex; done('Modifier une nuance globale'); return; } }
    apply(p => { if (grad && isGrad(p)) { const s = p.stops?.[si]; if (s) s.c = hex; } else p[prop] = hex; }); // la clé 'c' sert aussi aux nœuds de filet : décider par le type, pas par la clé
  };
  const draw = () => {
    const p = list()[0]; if (!p) { closePops(); return; } const c = cur(), raw = c[ck()], hex = col(raw); let v = hsv(hex); if (v[1] < .01 && H !== null) v[0] = H; H = v[0];
    const sw = raw?.[0] === '@' && doc.swatches.find(q => q.id === raw.slice(1)), kids2 = [];
    if (grad) kids2.push(el('div', { class: 'seg' }, [['solid', 'Uni'], ['linear', 'Linéaire'], ['radial', 'Radial'], ['conic', 'Conique'], ['pattern', 'Motif']].map(([t, n]) => el('button', { type: 'button', 'aria-pressed': String(p.type === t), onclick: () => { apply(q => { if (t === 'pattern') { if (isGrad(q)) q.color = q.stops[0].c; q.type = 'pattern'; if (!patDef(q.ref)) q.ref = (doc.patterns || []).find(d => usable('pattern', d))?.id || addModel('pois', q.color).id; } else if (t === 'solid') { if (isGrad(q)) q.color = q.stops[0].c; q.type = 'solid'; q.color ||= '#17242E'; } else { if (q.type !== 'solid' && t !== 'linear' && q.type === 'linear') q.g = null; toGradient(q, t); } }, 'Type de remplissage'); si = 0; draw(); } }, n))));
    if (grad && p.type === 'pattern') { kids2.push(...patternPicker({ list, apply, draw }).filter(Boolean)); box.replaceChildren(...kids2); return; }
    if (grad && p.type !== 'solid') {
      const r = el('div', { class: 'rampe' }); r.style.background = `linear-gradient(90deg,${gradStops(p).map(([o, h, a]) => `${rgba(h, a)} ${o * 100}%`).join()}), repeating-conic-gradient(#bbb 0 25%,#fff 0 50%) 0 0/10px 10px`;
      const at = e => { const q = r.getBoundingClientRect(); return round(clamp((e.clientX - q.left) / q.width, 0, 1), 3); };
      p.stops.forEach((s, i) => { const b = el('button', { type: 'button', 'aria-label': `Couleur à ${Math.round(s.o * 100)} %`, 'aria-pressed': String(i === si) }); b.style.left = s.o * 100 + '%'; b.style.background = col(s.c);
        b.addEventListener('pointerdown', e => { e.stopPropagation(); si = i; holdUI(); const mv = q => { const o = at(q); b.style.left = o * 100 + '%'; apply(z => { if (z.stops?.[i]) z.stops[i].o = o; }, 'Dégradé'); }; addEventListener('pointermove', mv); addEventListener('pointerup', () => { removeEventListener('pointermove', mv); draw(); }, { once: true }); }); r.append(b); });
      r.addEventListener('pointerdown', e => { if (e.target !== r) return; const o = at(e), g = gradStops(p); let c1 = g.reduce((a, q) => Math.abs(q[0] - o) < Math.abs(a[0] - o) ? q : a); apply(z => z.stops?.push({ o, c: c1[1], a: 1 }), 'Ajouter une couleur'); si = p.stops.length - 1; draw(); });
      kids2.push(r, el('div', { class: 'grille' }, num('Position', p.stops[si].o * 100, v2 => { apply(z => { if (z.stops?.[si]) z.stops[si].o = v2 / 100; }, 'Dégradé'); draw(); }, { min: 0, max: 100, unit: ' %' }), num('Opacité', (p.stops[si].a ?? 1) * 100, v2 => { apply(z => { if (z.stops?.[si]) z.stops[si].a = v2 / 100; }, 'Dégradé'); draw(); }, { min: 0, max: 100, unit: ' %' }),
        el('button', { class: 'btn', type: 'button', disabled: p.stops.length < 3, onclick: () => { apply(z => z.stops?.splice(si, 1), 'Retirer une couleur'); si = 0; draw(); } }, 'Retirer'), el('button', { class: 'btn', type: 'button', onclick: () => { apply(z => z.stops?.forEach(s => { s.o = 1 - s.o; }), 'Inverser le dégradé'); draw(); } }, 'Inverser')), vibrantBloc(p, si, apply, draw, k => { si = k; draw(); }));
    }
    const sv = el('div', { class: 'sv', tabindex: 0, role: 'slider', 'aria-label': 'Saturation et luminosité', 'aria-valuetext': `${Math.round(v[1] * 100)} %, ${Math.round(v[2] * 100)} %` }), knob = el('i'), hx = el('input', { value: hex, 'aria-label': 'Code hexadécimal', spellcheck: 'false' });
    const sync = () => { sv.style.setProperty('--h', v[0]); knob.style.left = v[1] * 100 + '%'; knob.style.top = (1 - v[2]) * 100 + '%'; const h = unhsv(v); knob.style.background = h; hx.value = h; }; sync(); hx.value = hex; sv.append(knob);
    sv.addEventListener('pointerdown', e => { holdUI(); const mv = q => { const r = sv.getBoundingClientRect(); v[1] = clamp((q.clientX - r.left) / r.width, 0, 1); v[2] = 1 - clamp((q.clientY - r.top) / r.height, 0, 1); sync(); setC(unhsv(v)); }; mv(e); addEventListener('pointermove', mv); addEventListener('pointerup', () => { removeEventListener('pointermove', mv); draw(); }, { once: true }); });
    sv.addEventListener('keydown', e => { const d = { ArrowLeft: [1, -.02], ArrowRight: [1, .02], ArrowUp: [2, .02], ArrowDown: [2, -.02] }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); v[d[0]] = clamp(v[d[0]] + d[1], 0, 1); sync(); setC(unhsv(v)); } });
    const hue = el('input', { type: 'range', class: 'teinte', min: 0, max: 359.9, step: .5, 'aria-label': 'Teinte', onpointerdown: holdUI }); hue.value = v[0]; hue.addEventListener('input', () => { v[0] = H = +hue.value; sync(); setC(unhsv(v)); });
    hx.addEventListener('change', () => { let h = hx.value.trim().replace(/^#?/, '#'); if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + [...h.slice(1)].map(q => q + q).join(''); if (/^#[0-9a-f]{6}$/i.test(h)) setC(h.toUpperCase()); draw(); }); hx.addEventListener('keydown', e => { if (e.key === 'Enter') hx.blur(); });
    kids2.push(sv, hue, el('div', { class: 'rangee', style: 'flex-wrap:nowrap;gap:6px' }, el('div', { class: 'champ', style: 'flex:1' }, el('span', { style: 'cursor:default' }, 'Hex'), hx),
      'EyeDropper' in window && ib('picker', 'Prélever une couleur à l’écran', async () => { try { const r = await new EyeDropper().open(); setC(r.sRGBHex.toUpperCase()); draw(); } catch { /* annulé */ } }),
      none && el('button', { class: 'btn', type: 'button', onclick: () => { none(); closePops(); } }, 'Aucun')), cmykRow(hex, h => { setC(h); draw(); }));
    kids2.push(el('div', {}, el('span', { class: 'vide', style: 'display:block;margin-bottom:5px' }, 'Couleurs harmonieuses'), harmBloc(hex, h => { if (h) setC(h); draw(); })));
    kids2.push(el('div', {}, el('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:5px' }, el('span', { class: 'vide' }, sw ? `Nuance « ${sw.name} » : modifiée partout` : 'Nuances globales'),
      sw ? el('span', { class: 'rangee', style: 'gap:4px' }, el('button', { class: 'btn', type: 'button', onclick: () => { setC(hex, true); draw(); } }, 'Détacher'), ib('trash', `Supprimer la nuance « ${sw.name} »`, () => { deleteSwatch(sw.id); draw(); })) : ib('plus', 'Créer une nuance globale avec cette couleur', () => { const id = uid(); doc.swatches.push({ id, name: hex, c: hex }); setC('@' + id, true); draw(); })),
      el('div', { class: 'nuances' }, doc.swatches.map(s => { const b = chip({ type: 'solid', color: s.c, opacity: 1 }, s.name, () => { setC('@' + s.id, true); H = null; draw(); }); b.setAttribute('aria-pressed', String(sw === s)); b.title = `${s.name} (Suppr ou la croix : supprimer)`; b.addEventListener('contextmenu', e => { e.preventDefault(); deleteSwatch(s.id); draw(); }); b.addEventListener('keydown', e => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); deleteSwatch(s.id); draw(); } });
        return el('span', { class: 'nuance-case' }, b, el('button', { type: 'button', class: 'suppr-nuance', title: `Supprimer la nuance « ${s.name} »`, 'aria-label': `Supprimer la nuance « ${s.name} »`, onclick: e => { e.stopPropagation(); deleteSwatch(s.id); draw(); } }, icon('close'))); }))));
    box.replaceChildren(...kids2);
  };
  draw(); document.body.append(box); placePop(box, anchor.getBoundingClientRect());
}
const placePop = (b, r) => { const w = b.offsetWidth, h = b.offsetHeight, side = r.left > innerWidth - 320; b.style.left = clamp(side ? r.left - w - 8 : r.left, 8, Math.max(8, innerWidth - w - 8)) + 'px'; b.style.top = clamp(side ? r.top : r.bottom + 6, 8, Math.max(8, innerHeight - h - 8)) + 'px'; };
function closePops() { const p = document.querySelectorAll('.pop'); p.forEach(q => q.remove()); document.querySelectorAll('#menus [aria-expanded=true], #liste-epingles').forEach(b => b.setAttribute('aria-expanded', 'false')); return p.length > 0; }
addEventListener('pointerdown', e => { if (!e.target.closest('.pop, #menus, #liste-epingles, .pastille, #dessus')) closePops(); }, true);

// ---------- Menus et palette de commandes ----------
function openMenu(ids, x, y) {
  closePops(); const m = el('div', { class: 'pop menu', role: 'menu' }, ids.map(i => { if (i === '-') return el('hr'); const c = cmd(i); return el('button', { role: 'menuitem', type: 'button', onclick: () => { closePops(); c.run(); } }, c.label, el('kbd', {}, keyName(c.key))); }));
  m.addEventListener('keydown', e => { const b = [...m.querySelectorAll('button')], i = b.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); } });
  document.body.append(m); m.style.left = clamp(x, 8, Math.max(8, innerWidth - m.offsetWidth - 8)) + 'px'; m.style.top = clamp(y, 8, Math.max(8, innerHeight - m.offsetHeight - 8)) + 'px'; return m;
}
Object.entries(MENUS).forEach(([n, ids]) => {
  const b = el('button', { type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, n);
  const open = () => { const r = b.getBoundingClientRect(); const m = openMenu(ids, r.left, r.bottom + 4); b.setAttribute('aria-expanded', 'true'); return m; };
  b.addEventListener('click', e => { if (b.getAttribute('aria-expanded') === 'true') closePops(); else { const m = open(); if (!e.detail) m.querySelector('button').focus(); } });
  b.addEventListener('pointerenter', () => { if ($('#menus').querySelector('[aria-expanded=true]')) open(); }); $('#menus').append(b);
});
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function openPalette() {
  const d = $('#palette'), i = d.querySelector('input'), ul = $('#res'); let k = 0, R = [];
  const all = [...Object.entries(tools).map(([id, t]) => ({ label: t.name, key: t.key, run: () => setTool(id) })), ...CMD.filter(c => c.id !== 'palette')];
  const draw = () => { const q = norm(i.value).split(/\s+/); R = all.filter(c => q.every(w => norm(c.label).includes(w))); k = clamp(k, 0, Math.max(0, R.length - 1)); ul.replaceChildren(...(R.length ? R.map((c, j) => el('li', { role: 'option', id: 'r' + j, 'aria-selected': String(j === k), onclick: () => go(j) }, c.label, el('kbd', {}, keyName(c.key)))) : [el('li', { class: 'vide' }, 'Aucune commande ne porte ce nom.')])); i.setAttribute('aria-activedescendant', 'r' + k); ul.children[k]?.scrollIntoView({ block: 'nearest' }); };
  const go = j => { d.close(); R[j]?.run(); };
  i.value = ''; i.oninput = () => { k = 0; draw(); }; i.onkeydown = e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); k += e.key === 'ArrowDown' ? 1 : -1; draw(); } if (e.key === 'Enter') { e.preventDefault(); go(k); } };
  d.showModal(); draw(); i.focus();
}
$('#palette').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// ---------- Barre d'outils ----------
const RAIL = { vec: ['select', 'direct', 'pen', 'curve', 'pencil', 'vbrush', 'veraser', 'line', 'rect', 'ellipse', 'polygon', 'star', 'text', 'builder', 'scissors', 'knife', 'width', 'distort', 'gradient', 'mesh', 'picker'], neutre: ['board', 'crop', 'hand'], pix: ['marquee', 'lasso', 'wand', 'brush', 'eraser', 'heal', 'clone'] };
for (const [z, ids] of Object.entries(RAIL)) $('#outils').append(el('div', { class: z, role: 'group', 'aria-label': { vec: 'Outils vectoriels', neutre: 'Navigation', pix: 'Outils pixel' }[z] }, ids.map(id => el('button', { type: 'button', 'data-t': id, title: `${tools[id].name} (${tools[id].key.toUpperCase()})`, 'aria-label': tools[id].name, onclick: () => setTool(S.tool === id && id !== 'select' ? 'select' : id) }, icon(id)))));
const CMDICO = { undo: 'undo', redo: 'redo', newpixel: 'newpixel', adjust: 'adjust', group: 'group', box: 'box', clip: 'clip', mask: 'mask', del: 'trash', hist: 'close' };
$('#rouvrir-histo').prepend(icon('up')); $('#rouvrir-histo').addEventListener('click', () => cmd('hist').run());
document.querySelectorAll('[data-cmd]').forEach(b => { const c = cmd(b.dataset.cmd), l = c.id === 'hist' ? 'Masquer l’historique' : c.label; b.type = 'button'; b.addEventListener('click', () => c.run()); if (CMDICO[c.id]) { b.append(icon(CMDICO[c.id])); b.title = l + (c.key ? ` (${keyName(c.key)})` : ''); b.setAttribute('aria-label', l); } });

// ---------- Rendu de l'interface ----------
function renderUI() {
  if (!doc) return;
  meshResume();
  if (hold) { held = true; return; }
  const act = document.activeElement, fk = act?.dataset?.k, inside = act?.closest?.('#inspecteur, #options');
  const px = tools[S.tool].px || tools[S.tool].pix || (S.sel.size > 0 && selected().every(isPixel)); document.body.classList.toggle('pixel', !!px);
  document.querySelectorAll('#outils button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === S.tool)));
  $('#zoom').textContent = Math.round(S.view.z * 100) + ' %'; if (document.activeElement !== $('#nom')) $('#nom').value = doc.name;
  const c = hist.nodes[hist.cur]; $('[data-cmd=undo]').disabled = !c.parent; $('[data-cmd=redo]').disabled = !c.kids.length;
  renderOptions(); renderInspector(); renderLayers(); renderHist();
  if (fk && inside) document.querySelector(`#${inside.id} [data-k="${CSS.escape(fk)}"]`)?.focus();
}
$('#nom').addEventListener('change', e => { doc.name = e.target.value.trim() || 'Sans titre'; commit('Renommer le document'); }); $('#nom').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
$('#zoom').addEventListener('click', fitAll);
$('#menu-mobile').addEventListener('click', openPalette);
$('#tiroir').addEventListener('click', e => { const o = document.body.classList.toggle('tiroir'); e.currentTarget.setAttribute('aria-expanded', String(o)); });

// Réglages propres à l'outil
function renderOptions() {
  const t = S.tool, T = tools[t], o = [...editBar(), el('span', { class: 'nom' }, T.name)], g = (...c) => el('div', { class: 'groupe' }, c), re = () => refresh();
  const defPaint = (k, label) => g(el('span', { class: 'vide', style: 'margin-right:5px' }, label), chip(S[k], label, a => openPicker(a, { list: () => [S[k]], grad: true, done: re })));
  if (t === 'select' || t === 'direct') {
    if (t === 'direct') {
      const q = ptsSel(), k = q.length && q.every(p => p.p.k === q[0].p.k) ? q[0].p.k : null, shape = selected().some(n => n.type === 'shape');
      if (q.length) { o.push(g([['c', 'kc', 'Angle'], ['s', 'ks', 'Lisse symétrique'], ['a', 'ka', 'Lisse asymétrique'], ['u', 'ku', 'Auto-lissé']].map(([v, i, l]) => ib(i, l, () => setKinds(v), { on: k === v })))); if (q.some(p => p.p.k === 'c')) o.push(num('Arrondi du coin', q[0].p.r, v => { ptsSel().forEach(p => { if (p.p.k === 'c') p.p.r = v; }); commit('Arrondir un coin', 'pr'); }, { min: 0 })); S.subCuts ??= 1; S.subSmooth ??= 0; S.subSize ??= 20; const reSub = () => subdivLive() ? subdivide(true) : refresh();
        o.push(g(el('button', { class: 'btn', title: 'Retire le trait entre deux points voisins choisis : la forme s’ouvre à cet endroit (Maj+Suppr)', onclick: () => deleteSegments() }, 'Supprimer le segment')));
        o.push(g(el('button', { class: 'btn', title: 'Coupe les segments entre les points choisis en parts égales (un seul point : ses deux segments)', onclick: () => subdivide() }, 'Subdiviser'), num('Coupes', S.subCuts, v => { S.subCuts = Math.round(v); reSub(); }, { min: 1, max: 64, title: 'Nombre de coupes par segment' }), num('Lissage', S.subSmooth, v => { S.subSmooth = v; reSub(); }, { min: 0, max: 100, unit: ' %', title: 'Les nouveaux points suivent une courbe au lieu de la ligne droite (sur un coin : 0 % coupe droite, 100 % arrondi)' }), num('Taille', S.subSize, v => { S.subSize = v; reSub(); }, { min: .1, max: 1e5, unit: ' px', title: 'Coin choisi seul : distance du biseau depuis le coin' })));
        if (q.length > 1) o.push(g(ib('al1', 'Aligner les points verticalement', () => average('x')), ib('at1', 'Aligner les points horizontalement', () => average('y')))); o.push(el('span', { class: 'vide' }, `${q.length} point${q.length > 1 ? 's' : ''}`)); }
      else if (shape) o.push(el('button', { class: 'btn', onclick: flatten }, 'Convertir en tracé pour éditer les points')); else o.push(el('span', { class: 'vide' }, 'Clique un tracé, puis ses points.'));
      o.push(...propUI());
    } else if (S.sel.size) {
      o.push(g(['x', 'y'].map(a => [0, .5, 1].map((v, i) => ib((a === 'x' ? 'al' : 'at') + i, { x: ['Aligner à gauche', 'Centrer horizontalement', 'Aligner à droite'], y: ['Aligner en haut', 'Centrer verticalement', 'Aligner en bas'] }[a][i], () => align(a, v))))));
      if (S.sel.size > 2) o.push(g(ib('dx', 'Répartir horizontalement', () => distribute('x')), ib('dy', 'Répartir verticalement', () => distribute('y'))));
      const s = selected(); if (s.filter(VEC).length > 1 || (s.length === 1 && s[0].type === 'bool')) o.push(g(Object.entries(BOOL_NAMES).map(([k, l]) => ib(k, l, () => boolean(k), { on: s.length === 1 ? s[0].op === k : undefined }))));
    } else o.push(el('span', { class: 'vide' }, 'Rien de sélectionné'));
  } else if (T.px) {
    const b = S.brush, special = S.quick || maskNode(); if (special) o.push(...paintOptions()); else if (t === 'brush') {
      o.push(el('div', { class: 'seg' }, [['paint', 'Peindre', 'Pose la couleur du pinceau'], ['mix', 'Mélanger', 'Étale et mélange les couleurs sous le pinceau'], ['light', 'Éclaircir', 'Éclaircit la peinture sous le pinceau'], ['dark', 'Assombrir', 'Assombrit la peinture sous le pinceau']]
        .map(([k, l, ti]) => el('button', { type: 'button', style: 'padding:4px 9px', title: ti, 'aria-pressed': String((b.mode || 'paint') === k), onclick: () => { b.mode = k; re(); } }, l))));
      if ((b.mode || 'paint') === 'paint') o.push(g(chip({ type: 'solid', color: b.color, opacity: 1 }, 'Couleur du pinceau', a => openPicker(a, { list: () => [b], done: re }))));
      else o.push(num('Force', Math.round((b.force ?? .5) * 100), v => { b.force = v / 100; re(); }, { min: 1, max: 100, unit: ' %', key: 'bforce' }));
    }
    o.push(num('Taille', b.size, v => { b.size = v; re(); }, { min: 1, max: 600 }), num('Dureté', b.hard * 100, v => { b.hard = v / 100; re(); }, { min: 0, max: 100, unit: ' %' }), num('Opacité', b.opacity * 100, v => { b.opacity = v / 100; re(); }, { min: 1, max: 100, unit: ' %', key: 'bo' }), num('Flux', b.flow * 100, v => { b.flow = v / 100; re(); }, { min: 1, max: 100, unit: ' %' }), num('Lissage', b.smooth * 100, v => { b.smooth = v / 100; re(); }, { min: 0, max: 100, unit: ' %' }));
    if (T.extra) o.push(...T.extra());
    // Dedans / Dehors : ne supprime rien, choisit seulement où l'outil peut agir
    if (doc.sel && !special) o.push(el('div', { class: 'seg', title: 'Partie de la zone sélectionnée où l’outil peut agir' }, [['in', 'Dedans'], ['out', 'Dehors']]
      .map(([k, l]) => el('button', { type: 'button', style: 'padding:4px 9px', 'aria-pressed': String((b.zone || 'in') === k), onclick: () => { b.zone = k; re(); } }, l))));
  } else if (T.opts) o.push(...T.opts());
  else if (['pen', 'curve', 'pencil', 'vbrush', 'line'].includes(t)) {
    o.push(defPaint('stroke', t === 'vbrush' ? 'Couleur' : 'Contour'), t === 'vbrush' && brushButton({ ...S.stroke, brush: S.vbrush }, () => ({ ...S.stroke, brush: S.vbrush }), fn => { const q = { brush: S.vbrush }; fn(q); S.vbrush = q.brush || null; renderUI(); }), t === 'vbrush' ? num('Épaisseur', S.vbWidth, v => { S.vbWidth = v; re(); }, { min: .5, max: 500, key: 'vbw' }) : num('Épaisseur', S.stroke.width, v => { S.stroke.width = v; re(); }, { min: .1, max: 500 }), profileButton(S.stroke, () => S.stroke, fn => { fn(S.stroke); re(); })); if (t === 'pencil' || t === 'vbrush') o.push(num('Lissage', S.brush.smooth * 100, v => { S.brush.smooth = v / 100; re(); }, { min: 0, max: 100, unit: ' %' }), el('label', { class: 'case' }, el('input', { type: 'checkbox', checked: S.pressure, onchange: e => { S.pressure = e.target.checked; } }), 'Pression du stylet')); if (penSub()) o.push(el('button', { class: 'btn', onclick: endPen }, 'Terminer'));
  } else if (['rect', 'ellipse', 'polygon', 'star'].includes(t)) {
    const s = S.shape; o.push(defPaint('fill', 'Remplissage')); if (t === 'polygon') o.push(num('Côtés', s.sides, v => { s.sides = Math.round(v); re(); }, { min: 3, max: 60 })); if (t === 'star') o.push(num('Branches', s.points, v => { s.points = Math.round(v); re(); }, { min: 3, max: 60 }), num('Rayon intérieur', s.inner * 100, v => { s.inner = v / 100; re(); }, { min: 1, max: 100, unit: ' %' })); if (t !== 'ellipse') o.push(num('Arrondi', s.radius, v => { s.radius = v; re(); }, { min: 0 }));
  } else if (t === 'text') o.push(defPaint('fill', 'Couleur'));
  else if (t === 'builder') o.push(el('span', { class: 'vide' }, S.sel.size > 1 ? `${S.sel.size} formes prêtes` : 'Clique les formes à combiner'));
  else if (t === 'gradient' && !selected().length) o.push(el('span', { class: 'vide' }, 'Clique l’objet à colorer'));
  $('#options').replaceChildren(...o);
}

// ---------- Inspecteur ----------
let refPt = [0, 0];
const FONTS = ['Bricolage Grotesque', 'Young Serif', 'Plex Cond', 'Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Trebuchet MS', 'Courier New', 'Impact'];
// fn modifie chaque objet concerné ; les changements rapprochés forment une seule étape
const edit = (label, fn, filter = () => true) => { sels().filter(filter).forEach(fn); commit(label, label); };
function renderInspector() {
  const root = $('#inspecteur'), top = root.scrollTop, ns = selected(), o = [];
  if (!ns.length) o.push(...docPanel()); else {
    const n = ns[0], one = ns.length === 1, b = unionBox(ns.map(bounds)), f = frame(ns), ps = leaves(ns).filter(q => q.fills), bs = ns.filter(q => q.fills);
    if (f) {
      const single = one && n.m, W = single ? f.b.w * Math.hypot(n.m[0], n.m[1]) : b.w, H = single ? f.b.h * Math.hypot(n.m[2], n.m[3]) : b.h, at = { x: b.x + b.w * refPt[0], y: b.y + b.h * refPt[1] }, rp = () => app(f.M, { x: f.b.x + f.b.w * refPt[0], y: f.b.y + f.b.h * refPt[1] });
      const mv = (x, y) => edit('Déplacer', q => transform(q, mTrans(x, y)));
      const sc = (sx, sy) => { if (!(sx > 0 && sy > 0)) return; const r = { x: f.b.x + f.b.w * refPt[0], y: f.b.y + f.b.h * refPt[1] }, M = frame().M; edit('Redimensionner', q => transform(q, mul(M, mul(mScale(sx, sy, r), inv(M))))); };
      o.push(bloc(one ? n.name : `${ns.length} objets`, el('div', { class: 'ref', role: 'group', 'aria-label': 'Point de référence' }, [0, .5, 1].flatMap(y => [0, .5, 1].map(x => el('button', { type: 'button', 'aria-label': `Référence ${['haut', 'milieu', 'bas'][y * 2]} ${['gauche', 'centre', 'droite'][x * 2]}`, 'aria-pressed': String(refPt[0] === x && refPt[1] === y), onclick: () => { refPt = [x, y]; refresh(); } })))),
        el('div', { class: 'grille' }, num('X', at.x, v => { const c = unionBox(selected().map(bounds)); mv(v - c.x - c.w * refPt[0], 0); }), num('Y', at.y, v => { const c = unionBox(selected().map(bounds)); mv(0, v - c.y - c.h * refPt[1]); }),
          num('L', W, v => { const q = frame(), w = q.b.w * Math.hypot(q.M[0], q.M[1]); if (one && n.type === 'text') { edit('Largeur du cadre', z => { z.bw = v; }); return; } f.b = q.b; sc(v / (w || 1), 1); }, { min: .1, title: 'Largeur' }), num('H', H, v => { const q = frame(), h = q.b.h * Math.hypot(q.M[2], q.M[3]); if (one && n.type === 'text') { f.b = q.b; sc(v / h, v / h); return; } f.b = q.b; sc(1, v / (h || 1)); }, { min: .1, title: 'Hauteur' }),
          num('Angle', single ? -angleOf(n) : 0, v => { const q = frame(), c = app(q.M, { x: q.b.x + q.b.w / 2, y: q.b.y + q.b.h / 2 }), a = one && nodeOf(n.id)?.m ? -angleOf(nodeOf(n.id)) : 0; edit('Pivoter', z => transform(z, mRot(a - v, c))); }, { unit: '°' }), el('div', { class: 'rangee' }, ib('fliph', 'Symétrie horizontale', () => flip('x')), ib('flipv', 'Symétrie verticale', () => flip('y'))))));
    }
    if (one && n.type === 'shape' && n.kind !== 'ellipse') o.push(bloc('Forme dynamique', null, el('div', { class: 'grille' }, num('Arrondi', n.r, v => edit('Arrondir', q => { q.r = v; }), { min: 0, key: 'sr' }), n.kind !== 'rect' && num(n.kind === 'star' ? 'Branches' : 'Côtés', n.sides, v => edit('Côtés', q => { q.sides = Math.round(v); }), { min: 3, max: 60 }), n.kind === 'star' && num('Intérieur', n.inner * 100, v => edit('Rayon intérieur', q => { q.inner = v / 100; }), { min: 1, max: 100, unit: ' %' }))));
    if (one && n.type === 'bool') o.push(bloc('Booléen vivant', null, el('div', { class: 'rangee' }, Object.entries(BOOL_NAMES).map(([k, l]) => ib(k, l, () => boolean(k), { on: n.op === k })), el('button', { class: 'btn', style: 'margin-left:8px', onclick: flatten }, 'Aplatir'))));
    if (one && n.rep) o.push(repPanel(n));
    if (one && n.type === 'text') o.push(textPanel(n));
    if (one && n.type === 'path' && n.subs.length > 1) o.push(bloc('Trous', null, pick('Règle de remplissage', n.rule, [['nonzero', 'Selon le sens du tracé'], ['evenodd', 'Un sur deux']], v => edit('Règle de remplissage', q => { q.rule = v; }))));
    if (bs.length) o.push(paintPanel('fills', 'Remplissages', bs), paintPanel('strokes', 'Contours', bs));
    else if (ps.length && !ns.some(q => q.rep || q.type === 'pixel')) o.push(paintPanel('fills', 'Remplissages du groupe', ps), paintPanel('strokes', 'Contours du groupe', ps));
    if (one && n.mask) o.push(maskPanel(n));
    if (one && (n.type === 'pixel' || n.type === 'adjust')) o.push(adjPanel(n), ...tonePanels(n));
    o.push(modPanel(n, one));
  }
  root.replaceChildren(...o.filter(Boolean)); root.scrollTop = top;
}
function docPanel() {
  return [doc.edit ? editPanel() : bloc('Plans de travail', ib('plus', 'Ajouter un plan de travail', () => { const l = doc.boards.at(-1); doc.boards.push({ ...clone(l), id: uid(), name: `Plan ${doc.boards.length + 1}`, x: Math.max(...doc.boards.map(b => b.x + b.w)) + 80 }); commit('Nouveau plan de travail'); fitAll(); }),
    doc.boards.map((b, i) => { const B = () => doc.boards.find(q => q.id === b.id), e = (k, v) => { B()[k] = v; commit('Plan de travail', 'pt' + k + b.id); }; return el('div', { class: 'grille', style: i ? 'margin-top:14px' : '' }, el('div', { class: 'large rangee', style: 'flex-wrap:nowrap;gap:6px' }, chip(b.bg ? { type: 'solid', color: b.bg, opacity: 1 } : null, 'Couleur du fond', a => openPicker(a, { list: () => { if (!B().bg) B().bg = '#FFFFFF'; return [B()]; }, prop: 'bg', done: l => commit('Couleur du fond', 'bg' + b.id), none: () => e('bg', null) })), el('input', { class: 'texte', value: b.name, 'aria-label': 'Nom du plan', onchange: q => e('name', q.target.value || 'Plan') }), doc.boards.length > 1 && ib('minus', 'Supprimer ce plan de travail', () => { doc.boards = doc.boards.filter(q => q.id !== b.id); commit('Supprimer un plan'); })),
      num('L', b.w, v => e('w', Math.round(v)), { min: 1, max: 20000, key: 'w' + i, title: 'Largeur' }), num('H', b.h, v => e('h', Math.round(v)), { min: 1, max: 20000, key: 'h' + i, title: 'Hauteur' }), num('X', b.x, v => e('x', v), { key: 'x' + i }), num('Y', b.y, v => e('y', v), { key: 'y' + i })); })),
  gridPanel(),
  bloc('Nuances globales', ib('plus', 'Ajouter une nuance', () => { doc.swatches.push({ id: uid(), name: 'Nuance ' + (doc.swatches.length + 1), c: S.fill.type === 'solid' ? col(S.fill.color) : '#2B5FB3' }); commit('Nouvelle nuance'); }),
    doc.swatches.length ? doc.swatches.map(s => { const G = () => doc.swatches.find(q => q.id === s.id); return el('div', { class: 'peinture' }, chip({ type: 'solid', color: s.c, opacity: 1 }, `Modifier ${s.name}`, a => openPicker(a, { list: () => [G()].filter(Boolean), prop: 'c', done: () => commit('Modifier une nuance globale', 'nu' + s.id) })), el('input', { class: 'texte', value: s.name, 'aria-label': 'Nom de la nuance', onchange: e => { G().name = e.target.value || s.c; commit('Renommer une nuance'); } }), ib('minus', `Supprimer ${s.name}`, () => deleteSwatch(s.id))); }) : el('p', { class: 'vide' }, 'Une nuance modifiée ici change dans tous les objets qui l’utilisent.')),
  ...defPanels(),
  bloc('Affichage', null, el('div', { style: 'display:grid;gap:7px' }, [['snap', 'Magnétisme'], ['rulers', 'Règles'], ['outline', 'Vue filaire']].map(([k, l]) => el('label', { class: 'case' }, el('input', { type: 'checkbox', checked: S[k], onchange: e => { S[k] = e.target.checked; refresh(); } }), l))))];
}
function paintPanel(key, title, ns) {
  const st = key === 'strokes', ref = ns[0][key], ids = ns.map(n => n.id), G = () => ids.map(nodeOf).filter(n => n?.[key]);
  const ed = (i, fn, l) => { G().forEach(n => { if (n[key][i]) fn(n[key][i]); }); const p = G()[0]?.[key][i]; if (p) S[st ? 'stroke' : 'fill'] = clone(p); commit(l || (st ? 'Contour' : 'Remplissage'), key + i + l); };
  return bloc(title, ib('plus', st ? 'Ajouter un contour' : 'Ajouter un remplissage', () => { G().forEach(n => n[key].push(st ? { ...newStroke(), on: true } : { ...newFill(), on: true })); commit(st ? 'Ajouter un contour' : 'Ajouter un remplissage'); }),
    ref.length ? ref.map((p, i) => [i, p]).reverse().map(([i, p]) => {
      const sw = p.type === 'solid' && p.color[0] === '@' && doc.swatches.find(s => s.id === p.color.slice(1));
      const row = el('div', { class: 'peinture' }, chip(p, st ? 'Couleur du contour' : 'Couleur du remplissage', a => p.type === 'mesh' ? (setTool('mesh'), toast('Clique un nœud du filet pour choisir sa couleur')) : openPicker(a, { list: () => G().map(n => n[key][i]).filter(Boolean), grad: true, done: l => { const q = G()[0]?.[key][i]; if (q) S[st ? 'stroke' : 'fill'] = clone(q); commit(l, 'c' + key + i + l); } })),
        el('span', { class: 'quoi', style: p.on === false ? 'opacity:.5' : '' }, p.type === 'solid' ? (sw ? sw.name : col(p.color)) : { linear: 'Dégradé linéaire', radial: 'Dégradé radial', conic: 'Dégradé conique', pattern: patDef(p.ref)?.name || 'Motif', mesh: `Filet ${p.rows + 1} × ${p.cols + 1}` }[p.type]), num('', (p.opacity ?? 1) * 100, v => ed(i, q => { q.opacity = v / 100; }, 'Opacité'), { min: 0, max: 100, unit: ' %', key: key + 'o' + i, title: 'Opacité' }),
        ref.length > 1 && i < ref.length - 1 && ib('up', 'Monter', () => { G().forEach(n => { const a = n[key]; if (a[i + 1]) [a[i], a[i + 1]] = [a[i + 1], a[i]]; }); commit('Réordonner'); }), ib(p.on === false ? 'eyeoff' : 'eye', p.on === false ? 'Afficher' : 'Masquer', () => ed(i, q => { q.on = p.on === false; }, 'Visibilité')), ib('minus', 'Retirer', () => { G().forEach(n => n[key].splice(i, 1)); commit('Retirer'); }));
      if (!st) return row;
      const tri = (k, opts) => el('div', { class: 'rangee' }, opts.map(([v, ic, l]) => ib(ic, l, () => ed(i, q => { q[k] = v; }, l), { on: p[k] === v })));
      return el('div', { class: 'contour' }, row, el('div', { class: 'grille' }, num('Épaisseur', p.width, v => ed(i, q => { q.width = v; }, 'Épaisseur'), { min: 0, max: 1000, step: .5, key: 'ew' + i }), pick('Position du contour', p.align, [['center', 'Centré'], ['inner', 'Intérieur'], ['outer', 'Extérieur']], v => ed(i, q => { q.align = v; }, 'Position du contour')), tri('cap', [['butt', 'flat', 'Extrémité plate'], ['round', 'caprond', 'Extrémité ronde'], ['square', 'capcar', 'Extrémité carrée']]), tri('join', [['miter', 'jm', 'Angle pointu'], ['round', 'jr', 'Angle rond'], ['bevel', 'jb', 'Angle biseauté']]), num('Tiret', p.dash?.[0] || 0, v => ed(i, q => { q.dash = v ? [v, q.dash?.[1] ?? v] : []; }, 'Pointillés'), { min: 0, key: 'da' + i }), num('Espace', p.dash?.[1] || 0, v => ed(i, q => { q.dash = [q.dash?.[0] || v, v]; }, 'Pointillés'), { min: 0, key: 'db' + i }), ...headsUI(p, ed, i, ns.some(n => VEC(n) && geom(n).some(q => !q.closed))), ns.some(VEC) && el('div', { class: 'large' }, brushButton(p, () => G()[0]?.strokes[i], (fn, l) => ed(i, fn, l))), ns.some(VEC) && el('div', { class: 'large' }, profileButton(p, () => G()[0]?.strokes[i], (fn, l) => ed(i, fn, l)))));
    }) : el('p', { class: 'vide' }, st ? 'Aucun contour' : 'Aucun remplissage'));
}
// Lettre par lettre : un volet repliable du bloc Texte
let lxOpen = false;
function lettersPanel(n, e) {
  if (n.onPath) return null;
  const cur = S.editing === n.id && spanStyleAt(), L = { ...lxOf(n) }, sel = cur || n; if (cur) for (const k of LX_KEYS) if (cur[k] !== undefined) L[k] = cur[k];
  // des lettres choisies en écrivant : seules elles changent ; sinon tout le texte
  const lx = (k, l = 'Lettre par lettre') => v => { if (spanEdit({ [k]: v }, l)) return; edit(l, q => { q.lx = { ...q.lx, [k]: v }; if (q.spans) { q.spans.forEach(z => delete z[k]); cleanSpans(q); } }, q => q.type === 'text'); };
  const d = el('details', { class: 'large lettres', open: lxOpen }, el('summary', {}, 'Lettre par lettre'),
    el('div', { class: 'grille' },
      el('label', { class: 'case large' }, el('input', { type: 'checkbox', checked: !!sel.caps, onchange: q => e('caps', 'Majuscules')(q.target.checked) }), 'Majuscules'),
      el('p', { class: 'vide large', style: 'margin:4px 0 0' }, cur ? 'Seulement les lettres choisies.' : S.editing === n.id ? 'Tout le texte (choisis des lettres pour ne changer qu’elles).' : 'Tout le texte (ou seulement des lettres choisies en écrivant).'),
      num('Décalage', sel.rise || 0, e('rise', 'Décalage vertical'), { unit: ' px', key: 'lxr', title: 'Monte (+) ou descend (−) les lettres' }),
      num('Rotation', sel.rot || 0, e('rot', 'Rotation des lettres'), { unit: '°', key: 'lxo', title: 'Chaque lettre tourne sur elle-même' }),
      num('Largeur', sel.sx ?? 100, e('sx', 'Largeur des lettres'), { min: 5, max: 500, unit: ' %', key: 'lxw' }), el('span'),
      el('p', { class: 'vide large', style: 'margin:4px 0 0' }, 'Vague'),
      num('Hauteur', L.wave, lx('wave'), { unit: ' px', key: 'lxv' }), num('Longueur', L.waveLen, lx('waveLen'), { min: 1, max: 200, unit: ' lettres', key: 'lxl' }),
      el('p', { class: 'vide large', style: 'margin:4px 0 0' }, 'Désordre'),
      num('Position', L.rpos, lx('rpos'), { min: 0, max: 2000, unit: ' px', key: 'lxp' }), num('Rotation', L.rrot, lx('rrot'), { min: 0, max: 180, unit: '°', key: 'lxt' }),
      num('Taille', L.rsize, lx('rsize'), { min: 0, max: 95, unit: ' %', key: 'lxs' }), el('button', { type: 'button', class: 'btn', onclick: () => lx('seed', 'Autre tirage')(L.seed + 1) }, 'Autre tirage'),
      el('p', { class: 'vide large', style: 'margin:4px 0 0' }, 'Du début à la fin'),
      num('Taille début', L.growA, lx('growA'), { min: 1, max: 1000, unit: ' %', key: 'lxga' }), num('Taille fin', L.growB, lx('growB'), { min: 1, max: 1000, unit: ' %', key: 'lxgb' }),
      num('Rotation début', L.turnA, lx('turnA'), { unit: '°', key: 'lxta' }), num('Rotation fin', L.turnB, lx('turnB'), { unit: '°', key: 'lxtb' }),
      el('button', { type: 'button', class: 'btn large', onclick: () => spanEdit({ caps: false, rise: 0, rot: 0, sx: 100, ...LX0, seed: L.seed }, 'Lettres à plat') || edit('Lettres à plat', q => { delete q.lx; delete q.rise; delete q.rot; delete q.sx; delete q.caps; if (q.spans) { q.spans.forEach(z => { for (const k of ['caps', 'rise', 'rot', 'sx', ...LX_KEYS]) delete z[k]; }); cleanSpans(q); } }, q => q.type === 'text') }, 'Remettre les lettres à plat')));
  d.addEventListener('toggle', () => { lxOpen = d.open; });
  return d;
}
function textPanel(n) {
  // pendant l'écriture, avec des lettres choisies : le réglage ne touche qu'elles ; sinon, tout le texte (et on oublie ce réglage sur les morceaux)
  const e = (k, l) => v => { if (SPAN_KEYS.includes(k) && spanEdit({ [k]: v }, l)) return; edit(l, q => { q[k] = v; if (SPAN_KEYS.includes(k) && q.spans) { q.spans.forEach(z => delete z[k]); cleanSpans(q); } }, q => q.type === 'text'); };
  const editing = S.editing === n.id, proxy = { type: 'solid', color: spanStyleAt()?.color || paintHex(n.fills.find(isOn)) || '#17242E', opacity: 1 };
  const selColor = editing && el('div', { class: 'large rangee', style: 'align-items:center;gap:8px' }, chip(proxy, 'Couleur des lettres choisies', b => openPicker(b, { list: () => [proxy], done: l => { if (!spanEdit({ color: proxy.color }, 'Couleur des lettres', 'spancol')) toast('Choisis d’abord des lettres dans le texte'); b.style.setProperty('--c', proxy.color); } })), el('span', { class: 'vide', style: 'margin:0' }, 'Couleur des lettres choisies'));
  return bloc('Texte', null, editing && el('p', { class: 'vide', style: 'margin:0 0 8px' }, 'Choisis des lettres dans le texte : police, corps, graisse, italique et couleur ne changeront qu’elles.'), el('div', { class: 'grille' }, el('div', { class: 'large' }, fontButton(n, e('font', 'Police'))), selColor,
    num('Corps', n.size, e('size', 'Corps'), { min: 1, max: 5000 }), pick('Graisse', n.weight, [[300, 'Maigre'], [400, 'Normal'], [500, 'Moyen'], [600, 'Demi-gras'], [700, 'Gras'], [800, 'Extra-gras'], [900, 'Noir']], v => e('weight', 'Graisse')(+v)), num('Interligne', n.lh, e('lh', 'Interligne'), { min: .5, max: 5, step: .05 }), num('Approche', n.track, e('track', 'Approche'), { min: -300, max: 2000, step: 5 }),
    el('div', { class: 'rangee', style: 'flex-wrap:nowrap;gap:2px' }, [['left', 'tl', 'Aligner à gauche'], ['center', 'tc', 'Centrer'], ['right', 'tr', 'Aligner à droite'], ['justify', 'tj', 'Justifier : les lignes vont d’un bord à l’autre du cadre (la dernière ligne d’un paragraphe reste à gauche)']].map(([v, i, l]) => ib(i, l, () => setTextAlign(v), { on: n.align === v }))),
    n.align === 'justify' && !n.onPath && el('label', { class: 'case large', title: 'Sinon, une ligne finie par un retour à la ligne reste à gauche, comme une fin de paragraphe' }, el('input', { type: 'checkbox', checked: !!n.jforce, onchange: q => e('jforce', 'Justification forcée')(q.target.checked) }), 'Justifier aussi les lignes finies par un retour'),  el('label', { class: 'case' }, el('input', { type: 'checkbox', checked: n.italic, onchange: q => e('italic', 'Italique')(q.target.checked) }), 'Italique'),
    lettersPanel(n, e),
    n.onPath && [num('Départ', n.po || 0, e('po', 'Départ sur le tracé'), { unit: ' %', min: -100, max: 200 }), el('label', { class: 'case' }, el('input', { type: 'checkbox', checked: !!n.flip, onchange: q => e('flip', 'Retourner')(q.target.checked) }), 'Retourner'), el('button', { class: 'btn large', onclick: textOnPath }, 'Détacher du tracé')], n.bw && !n.onPath && el('button', { class: 'btn large', onclick: () => e('bw', 'Ligne libre')(null) }, 'Convertir en ligne libre'), el('button', { class: 'btn large', onclick: () => editText(nodeOf(n.id)) }, 'Modifier le texte'), el('button', { class: 'btn large', onclick: () => outlineText(false) }, 'Convertir en tracés')));
}
function repPanel(n) {
  const r = n.rep, e = k => v => edit('Répétition', q => { q.rep[k] = v; }), f = r.mode === 'radial' ? [num('Copies', r.n, v => e('n')(Math.round(v)), { min: 2, max: 200 }), el('span'), num('Centre X', r.cx, e('cx')), num('Centre Y', r.cy, e('cy'))]
    : r.mode === 'mirror' ? [num('Axe', r.angle, e('angle'), { unit: '°' }), el('span'), num('Axe X', r.cx, e('cx')), num('Axe Y', r.cy, e('cy'))]
      : [num('Colonnes', r.n, v => e('n')(Math.round(v)), { min: 1, max: 60 }), num('Lignes', r.rows, v => e('rows')(Math.round(v)), { min: 1, max: 60 }), num('Pas X', r.dx, e('dx')), num('Pas Y', r.dy, e('dy')), el('label', { class: 'case large' }, el('input', { type: 'checkbox', checked: r.stagger, onchange: q => e('stagger')(q.target.checked) }), 'Décaler une ligne sur deux')];
  return bloc(n.name === 'Rosace' ? 'Répétition radiale' : { radial: 'Répétition radiale', mirror: 'Symétrie vivante', grid: 'Répétition en grille' }[r.mode], ib('close', 'Arrêter la répétition', () => { edit('Arrêter la répétition', q => { delete q.rep; }); }), el('div', { class: 'grille' }, f));
}
function adjPanel(n) {
  const e = k => v => edit('Réglage', q => { q.adj = { ...ADJ0, ...q.adj, [k]: v }; }), a = { ...ADJ0, ...n.adj };
  return bloc(n.type === 'adjust' ? 'Réglage des calques du dessous' : 'Réglages de l’image', ib('undo', 'Remettre à zéro', () => edit('Remettre à zéro', q => { q.adj = { ...ADJ0 }; })), el('div', { class: 'grille' }, slider('Luminosité', a.brightness, e('brightness'), { max: 200 }), slider('Contraste', a.contrast, e('contrast'), { max: 200 }), slider('Saturation', a.saturate, e('saturate'), { max: 200 }), slider('Teinte', a.hue, e('hue'), { min: -180, max: 180 }), slider('Noir et blanc', a.grayscale, e('grayscale')), slider('Sépia', a.sepia, e('sepia')), slider('Inverser', a.invert, e('invert'))));
}

// ---------- Calques ----------
const unfolded = new Set(); let dragId = null;
const glyphOf = n => n.type === 'shape' ? n.kind : n.type === 'bool' ? n.op : n.type === 'pixel' ? 'newpixel' : n.type === 'group' ? (n.box ? 'box' : n.clip ? 'clip' : 'group') : n.type;
function renderLayers() {
  if (document.querySelector('#liste input.renomme')) return; // un nom est en cours de saisie : on ne redessine pas la liste sous la souris
  const ul = $('#liste'), top = ul.scrollTop, q = norm($('#filtre').value.trim()), out = [];
  // on déplie jusqu'à la sélection seulement quand elle change : une boîte repliée par l'utilisateur reste repliée
  const openTo = id => { for (let p = locate(id)?.parent; p; p = locate(p.id)?.parent) unfolded.add(p.id); }, sk = [...S.sel].join(); if (!q && sk !== renderLayers.sk) { S.sel.forEach(openTo); renderLayers.sk = sk; }
  const row = (n, d) => {
    if (!q || norm(n.name).includes(q)) {
      const sel = S.sel.has(n.id), open = unfolded.has(n.id), li = el('li', { class: [sel && 'choisi', isPixel(n) && 'px', n.hidden && 'cache', n.box && 'boite'].filter(Boolean).join(' '), style: `--n:${q ? 0 : d}`, draggable: 'true' },
        n.children && !q ? el('button', { class: 'ico plier', 'aria-label': open ? 'Replier' : 'Déplier', 'aria-expanded': String(open), onclick: () => { open ? unfolded.delete(n.id) : unfolded.add(n.id); renderLayers(); } }, icon('chev')) : null, el('span', { class: 'genre' }, icon(glyphOf(n))),
        el('button', { class: 'nom', 'aria-pressed': String(sel), title: 'Double-clic pour renommer', onclick: e => { if (e.shiftKey || e.ctrlKey || e.metaKey) { sel ? S.sel.delete(n.id) : S.sel.add(n.id); refresh(); } else { const par = locate(n.id)?.parent; S.scope = par?.type === 'group' && !par.box ? par.id : null; setSel([n.id]); } } }, n.name), n.box && el('span', { class: 'compte', title: 'Calques dans la boîte' }, String(n.children.length)), n.mask && maskChip(n),
        ib(n.locked ? 'lock' : 'unlock', n.locked ? 'Déverrouiller' : 'Verrouiller', () => { n.locked = !n.locked; commit(n.locked ? 'Verrouiller' : 'Déverrouiller'); }, { class: n.locked ? 'fixe' : '' }), ib(n.hidden ? 'eyeoff' : 'eye', n.hidden ? 'Afficher' : 'Masquer', () => { n.hidden = !n.hidden; commit(n.hidden ? 'Masquer' : 'Afficher'); }, { class: n.hidden ? 'fixe' : '' }));
      li.dataset.id = n.id; out.push(li);
    }
    if (n.children && (q || unfolded.has(n.id))) for (let i = n.children.length - 1; i >= 0; i--) row(n.children[i], d + 1);
  };
  for (let i = doc.nodes.length - 1; i >= 0; i--) row(doc.nodes[i], 0);
  if (!out.length) out.push(el('li', { class: 'vide' }, q ? 'Aucun calque ne porte ce nom.' : 'Dessine une forme ou importe une image.'));
  ul.replaceChildren(...out); ul.scrollTop = top;
  const f = [...S.sel][0]; if (f && f !== renderLayers.last) ul.querySelector(`[data-id="${f}"]`)?.scrollIntoView({ block: 'nearest' }); renderLayers.last = f;
}
// Alignement d'un texte : les lignes s'alignent entre elles, mais le bloc reste où il est (pas de saut de côté).
// Un texte libre est ancré sur son bord gauche, son centre ou son bord droit : on déplace l'ancre pour compenser.
function setTextAlign(v) {
  edit('Alignement', q => {
    delete q.block; // l'ancien réglage « Bloc » laisse place aux alignements
    if (v === 'justify' && !q.bw && !q.onPath) { const b0 = textBox(q); q.bw = Math.max(1, b0.w); if (q.m) { const d = app(q.m, { x: b0.x, y: 0 }), d1 = app(q.m, { x: 0, y: 0 }); q.m = mul(mTrans(d.x - d1.x, d.y - d1.y), q.m); } q.align = v; return; } // justifier demande un cadre : celui de la largeur actuelle
    if (q.align === v) return;
    if (!q.bw && !q.onPath && q.m) { const b0 = textBox(q); q.align = v; const b1 = textBox(q), d = app(q.m, { x: b0.x, y: 0 }), d1 = app(q.m, { x: b1.x, y: 0 }); q.m = mul(mTrans(d.x - d1.x, d.y - d1.y), q.m); }
    else q.align = v;
  }, q => q.type === 'text');
}
function rename(n) { const b = document.querySelector(`#liste [data-id="${n.id}"] .nom`); if (!b) return; const i = el('input', { value: n.name, 'aria-label': 'Nom du calque', class: 'renomme' }); let ok = true; i.addEventListener('keydown', e => { if (e.key === 'Enter') i.blur(); if (e.key === 'Escape') { ok = false; i.blur(); } }); i.addEventListener('blur', () => { i.classList.remove('renomme'); const c = nodeOf(n.id); if (ok && c && i.value.trim() && i.value !== c.name) { c.name = i.value.trim(); commit('Renommer'); } else renderLayers(); }); b.closest('li').draggable = false; b.replaceWith(i); i.focus(); i.select(); }
$('#filtre').addEventListener('input', renderLayers);
// double-clic écouté sur la liste : le premier clic redessine la ligne, le bouton d'origine n'existe plus au second
$('#liste').addEventListener('dblclick', e => { const li = e.target.closest('li[data-id]'); if (li && e.target.closest('.nom')) { const n = nodeOf(li.dataset.id); if (n) requestAnimationFrame(() => rename(nodeOf(n.id) || n)); } });
{
  const ul = $('#liste'), clear = () => ul.querySelectorAll('.avant,.apres,.dans').forEach(l => l.classList.remove('avant', 'apres', 'dans'));
  const zone = (e, li) => { const r = li.getBoundingClientRect(), t = (e.clientY - r.top) / r.height, g = nodeOf(li.dataset.id)?.children; return g && t > .25 && t < .75 ? 'dans' : t < .5 ? 'avant' : 'apres'; };
  ul.addEventListener('dragstart', e => { dragId = e.target.closest('li')?.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); });
  ul.addEventListener('dragover', e => { const li = e.target.closest('li[data-id]'); if (!dragId || !li) return; e.preventDefault(); clear(); li.classList.add(zone(e, li)); });
  ul.addEventListener('dragend', () => { dragId = null; clear(); });
  ul.addEventListener('drop', e => {
    const li = e.target.closest('li[data-id]'); if (!li || !dragId) return; e.preventDefault(); const z = zone(e, li), id = li.dataset.id, moving = S.sel.has(dragId) ? [...S.sel] : [dragId]; dragId = null; clear();
    if (moving.some(m => m === id || locate(id, kids(nodeOf(m)), null))) return;
    const ns = []; eachNode(n => { if (moving.includes(n.id)) ns.push(n); }); ns.forEach(n => replaceNode(n.id));
    const t = locate(id); z === 'dans' ? t.node.children.push(...ns) : t.list.splice(z === 'avant' ? t.i + 1 : t.i, 0, ...ns); prune(); commit('Réordonner les calques');
  });
}

// ---------- Arbre d'historique ----------
// Chaque état est une vignette ; une branche naît quand on modifie après un retour en arrière.
const CW = 74, RH = 54, MAX_PINS = 5; let histKey = '';
const pinned = () => Object.values(hist.nodes).filter(n => n.pin).sort((a, b) => a.t - b.t);
// Épingler : l'état n'est plus jamais effacé par le nettoyage. 5 au plus.
// Supprimer un état de l'historique ; avec branch, toute sa suite part avec lui. Les états épinglés sont protégés.
async function deleteState(id, branch = false) {
  const n = hist.nodes[id]; if (!n) return;
  const ids = [id]; if (branch) for (let i = 0; i < ids.length; i++) ids.push(...hist.nodes[ids[i]].kids);
  if (Object.keys(hist.nodes).length - ids.length < 1) return toast('Il faut garder au moins un état');
  if (ids.some(i => hist.nodes[i].pin)) return toast(branch ? 'Cette suite contient un état épinglé : retire d’abord son épingle' : 'Cet état est épinglé : retire d’abord son épingle');
  if (ids.includes(hist.cur)) { // on quitte l'état supprimé : vers son parent, ou pour le premier, vers sa suite la plus récente
    const to = n.parent ?? [...n.kids].sort((a, b) => hist.nodes[b].t - hist.nodes[a].t)[0]; await goTo(to);
  }
  if (!branch) dropState(id);
  else {
    const p = hist.nodes[n.parent]; p.kids = p.kids.filter(k => k !== id); if (p.next === id) p.next = p.kids.at(-1) ?? null;
    ids.forEach(i => { delete hist.nodes[i]; });
  }
  histKey = ''; saveSoon(); refresh(); if ($('.pop.epingles')) openPins();
  toast(ids.length > 1 ? `${ids.length} états supprimés` : 'État supprimé');
}
function togglePin(id, ask = false) {
  const n = hist.nodes[id]; if (!n) return;
  const end = () => { histKey = ''; saveSoon(); refresh(); if ($('.pop.epingles')) openPins(); };
  if (n.pin) { n.pin = false; n.name = null; trimHist(); return end(); }
  if (pinned().length >= MAX_PINS) return toast(`Déjà ${MAX_PINS} états épinglés. Retire-en un dans la liste des épinglés.`);
  if (!ask) { n.pin = true; n.name = n.label; return end(); }
  const d = $('#demande'); d.querySelector('label span').textContent = 'Nom de cet état'; const i = d.querySelector('input'); i.value = n.label; d.returnValue = '';
  d.onclose = () => { if (d.returnValue !== 'ok') return; n.pin = true; n.name = i.value.trim() || n.label; end(); }; d.showModal(); i.select();
}
// Liste des états épinglés : ouvrir, renommer, retirer
function openPins() {
  closePops(); const a = $('#liste-epingles'), box = el('div', { class: 'pop epingles', role: 'dialog', 'aria-label': 'États épinglés' }), list = pinned();
  const when = n => new Date(n.t).toLocaleString('fr', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  box.append(el('h3', {}, `États épinglés, ${list.length} sur ${MAX_PINS}`), list.length ? el('ul', {}, list.map(n => el('li', { class: n.id === hist.cur ? 'actuel' : '' },
    el('input', { value: n.name || n.label, 'aria-label': 'Nom de l’état', onchange: e => { n.name = e.target.value.trim() || n.label; histKey = ''; saveSoon(); refresh(); } }),
    el('span', {}, when(n)),
    el('button', { type: 'button', class: 'btn', onclick: () => { closePops(); goTo(n.id); } }, 'Ouvrir'),
    ib('minus', 'Retirer des épinglés', () => togglePin(n.id))))) : el('p', {}, 'Aucun état épinglé. Survole un état de l’historique et clique sur son épingle pour le garder.'));
  document.body.append(box); a.setAttribute('aria-expanded', 'true'); const r = a.getBoundingClientRect(); box.style.left = clamp(r.right - box.offsetWidth, 8, innerWidth - box.offsetWidth - 8) + 'px'; box.style.top = Math.max(8, r.top - box.offsetHeight - 6) + 'px';
}
$('#liste-epingles').addEventListener('click', () => { if ($('.pop.epingles')) closePops(); else openPins(); });
const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); thumb(e.target); } }), { root: $('#arbre'), rootMargin: '0px 200px' });
async function thumb(b) {
  const n = hist.nodes[b.dataset.id]; if (!n) return;
  if (!n.thumb) { await loadBitmaps(n.doc); const keep = doc, bd = n.doc.boards[0], k = Math.min(58 / bd.w, 42 / bd.h); doc = n.doc; try { const dpr = Math.min(2, devicePixelRatio || 1); n.thumb = renderBoard(bd, k * dpr); n.thumb.style.width = bd.w * k + 'px'; } finally { doc = keep; } }
  b.replaceChildren(n.thumb);
}
function layoutHist() {
  const pos = {}; let rows = 0; const stack = [[hist.root, 0, 0]];
  while (stack.length) { const [id, x, y] = stack.pop(); pos[id] = { x, y }; const k = hist.nodes[id].kids; for (let i = k.length - 1; i >= 0; i--) if (i) stack.push([k[i], x + 1, null, id]); if (k.length) stack.push([k[0], x + 1, y]); const t = stack.at(-1); if (t && t[2] === null) t[2] = ++rows; }
  return { pos, rows: rows + 1 };
}
function renderHist() {
  if (document.body.classList.contains('sans-histo')) return;
  const cur = hist.nodes[hist.cur], total = Object.keys(hist.nodes).length, key = [hist.root, hist.cur, total, cur.t, cur.pin, cur.name, pinned().map(n => n.id)].join(); if (key === histKey) return; histKey = key;
  const { pos, rows } = layoutHist(), box = $('#arbre'), live = new Set(), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), W = (Math.max(...Object.values(pos).map(p => p.x)) + 1) * CW + 24;
  for (let n = cur; n; n = hist.nodes[n.parent]) live.add(n.id);
  svg.setAttribute('width', W); svg.setAttribute('height', rows * RH + 8); const els = [];
  for (const [id, p] of Object.entries(pos)) {
    const n = hist.nodes[id], x = 12 + p.x * CW, y = 6 + p.y * RH, q = pos[n.parent];
    if (q) { const a = document.createElementNS(NS, 'path'), x0 = 12 + q.x * CW + 58, y0 = 27 + q.y * RH, y1 = y + 21; a.setAttribute('d', q.y === p.y ? `M${x0} ${y0}H${x}` : `M${x0 - 14} ${y0 + 20}C${x0 - 14} ${y1} ${x0 - 8} ${y1} ${x} ${y1}`); if (live.has(id)) a.setAttribute('class', 'vif'); svg.append(a); }
    const b = el('button', { class: `etat${live.has(id) ? ' vif' : ''}${n.pin ? ' epingle' : ''}`, 'data-id': id, style: `left:${x}px;top:${y}px`, title: `${n.name || n.label} (${new Date(n.t).toLocaleTimeString('fr', { hour: '2-digit', minute: '2-digit' })})`, 'aria-label': n.name || n.label, 'aria-current': id === hist.cur ? 'step' : null, onclick: () => goTo(id) });
    if (n.thumb) b.append(n.thumb); else seen.observe(b); els.push(b);
    const t = n.pin ? 'Retirer l’épingle' : 'Épingler cet état (il ne sera jamais effacé)';
    els.push(el('button', { type: 'button', class: `pin-etat${n.pin ? ' on' : ''}`, style: `left:${x + 38}px;top:${y + 2}px`, title: t, 'aria-label': t, 'aria-pressed': String(!!n.pin), onclick: () => togglePin(id) }, icon('pin')));
    const ts = n.kids.length ? 'Supprimer cet état (Maj + clic : avec toute sa suite)' : 'Supprimer cet état';
    els.push(el('button', { type: 'button', class: 'suppr-etat', style: `left:${x + 2}px;top:${y + 2}px`, title: ts, 'aria-label': ts, onclick: e => deleteState(id, e.shiftKey) }, icon('close')));
  }
  const left = box.scrollLeft, tp = box.scrollTop; seen.takeRecords(); box.replaceChildren(svg, ...els); box.style.height = Math.min(rows * RH + 18, 190) + 'px'; box.scrollLeft = left; box.scrollTop = tp;
  const c = pos[hist.cur], cx = 12 + c.x * CW, cy = c.y * RH; if (cx < box.scrollLeft + 20 || cx + CW > box.scrollLeft + box.clientWidth) box.scrollLeft = cx - box.clientWidth / 2; if (cy < box.scrollTop || cy + RH > box.scrollTop + box.clientHeight) box.scrollTop = cy - 10;
  const br = Object.values(hist.nodes).filter(n => !n.kids.length).length;
  $('#histo-info').textContent = `${cur.name || cur.label}. ${total} état${total > 1 ? 's' : ''}${br > 1 ? `, ${br} branches` : ', une branche'}`;
  const np = pinned().length, lp = $('#liste-epingles'); lp.replaceChildren(icon('pin'), `Épinglés ${np}/${MAX_PINS}`); lp.title = 'Voir les états épinglés';
  const pin = $('#epingle'); pin.replaceChildren(icon('pin')); pin.title = cur.pin ? 'Retirer l’épingle' : 'Épingler et nommer cet état'; pin.setAttribute('aria-label', pin.title); pin.setAttribute('aria-pressed', String(!!cur.pin));
}
$('#epingle').addEventListener('click', () => togglePin(hist.cur, true));
// Réduire l'historique à sa barre de titre (sans le fermer), puis le redéplier ; le choix est retenu
function setHistSmall(on) {
  document.body.classList.toggle('histo-reduit', on); try { localStorage.setItem('tangente-histo-reduit', on ? '1' : ''); } catch { /* stockage indisponible */ }
  const b = $('#reduire-histo'), t = on ? 'Déplier l’historique' : 'Réduire l’historique'; b.replaceChildren(icon(on ? 'up' : 'down')); b.title = t; b.setAttribute('aria-label', t); b.setAttribute('aria-expanded', String(!on));
  refresh({ ui: false });
}
$('#reduire-histo').addEventListener('click', () => setHistSmall(!document.body.classList.contains('histo-reduit')));
$('#histo .tete').addEventListener('dblclick', e => { if (!e.target.closest('button')) setHistSmall(!document.body.classList.contains('histo-reduit')); });
setHistSmall((() => { try { return localStorage.getItem('tangente-histo-reduit') === '1'; } catch { return false; } })());
