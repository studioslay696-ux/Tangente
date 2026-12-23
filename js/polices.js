// Polices en plus de celles du studio : fichiers importés, Google Fonts, polices installées sur l'ordinateur.
// Les fichiers importés et les polices Google forment une bibliothèque gardée dans le navigateur (IndexedDB),
// partagée par tous les documents ; un fichier .tangente emporte les polices dont il se sert.
'use strict';

const userFonts = new Map(); // clé → { family, weight, italic, range, src: 'fichier' | 'google', fmt, data: ArrayBuffer }
const fontKey = f => [f.family, f.weight, f.italic ? 1 : 0, f.range || ''].join('|');
const fontFams = () => [...new Set([...userFonts.values()].map(f => f.family))].sort((a, b) => a.localeCompare(b, 'fr'));
let localFonts = null; // FontData des polices de l'ordinateur, une fois l'accès accordé

async function registerFont(f) {
  const k = fontKey(f); if (userFonts.has(k)) return false;
  const face = new FontFace(f.family, f.data.slice(0), { weight: String(f.weight), style: f.italic ? 'italic' : 'normal', ...(f.range ? { unicodeRange: f.range } : {}) });
  await face.load(); document.fonts.add(face); userFonts.set(k, f); return true;
}
const saveFontLib = () => kvSet('fonts', [...userFonts.values()]).catch(() => toast('Police gardée pour cette séance seulement : stockage plein'));
async function loadFontLib() {
  const l = await kvGet('fonts').catch(() => null); if (!Array.isArray(l)) return;
  await Promise.all(l.map(f => registerFont(f).catch(() => null)));
  // Accès déjà accordé aux polices de l'ordinateur : on les liste sans redemander
  try { if ('queryLocalFonts' in window && (await navigator.permissions.query({ name: 'local-fonts' })).state === 'granted') localFonts = await queryLocalFonts(); } catch { /* navigateur sans cette permission */ }
}

// ---------- Fichiers de police ----------
const FONT_EXT = ['ttf', 'otf', 'woff', 'woff2'];
const W_NAMES = [[100, /thin|hairline/], [200, /extra-?light|ultra-?light/], [300, /light/], [500, /medium/], [600, /semi-?bold|demi-?bold/], [800, /extra-?bold|ultra-?bold/], [900, /black|heavy/], [700, /bold/]];
const weightOf = s => (W_NAMES.find(([, r]) => r.test(s.toLowerCase())) || [400])[0];
async function openType() { if (!window.opentype) await loadScript('vendor/opentype.min.js'); return window.opentype; }
async function importFontFile(file) {
  const ext = file.name.split('.').pop().toLowerCase(), data = await file.arrayBuffer();
  let base = file.name.replace(/\.\w+$/, ''), family, weight, italic;
  if (ext !== 'woff2') try { // le nom de la famille est lu dans le fichier
    const o = (await openType()).parse(data.slice(0)), nm = o.names, sub = nm.typographicSubfamily?.en || nm.fontSubfamily?.en || '';
    // « Bricolage Grotesque ExtraBold » → Bricolage Grotesque
    family = nm.typographicFamily?.en || nm.fontFamily?.en?.replace(/\s+(thin|hairline|extra ?light|ultra ?light|light|medium|semi ?bold|demi ?bold|extra ?bold|ultra ?bold|bold|black|heavy)(\s+(italic|oblique))?$/i, '');
    weight = o.tables.os2?.usWeightClass || weightOf(sub); italic = !!(o.tables.os2?.fsSelection & 1) || /italic|oblique/i.test(sub);
  } catch { /* nom tiré du fichier */ }
  if (!family) { // « Inter-BoldItalic.woff2 » → Inter, 700, italique
    const m = base.match(/^(.*?)[-_ ]?((?:thin|hairline|extra-?light|ultra-?light|light|regular|book|normal|medium|semi-?bold|demi-?bold|extra-?bold|ultra-?bold|bold|black|heavy)?[-_ ]?(?:italic|oblique)?)$/i);
    family = (m?.[1] || base).replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim() || base; const st = m?.[2] || '';
    weight = weightOf(st); italic = /italic|oblique/i.test(st);
  }
  const f = { family, weight: Math.round(weight / 100) * 100 || 400, italic, range: '', src: 'fichier', fmt: ext, data };
  try { await registerFont(f); } catch { toast(`${file.name} n’est pas une police lisible`); return; }
  await saveFontLib(); useFont(family); toast(`Police « ${family} » ajoutée`);
}
// La police choisie va au texte sélectionné, sinon elle sert au prochain texte
function useFont(family) {
  const ts = sels().filter(n => n.type === 'text'); fontsChanged();
  if (ts.length) { ts.forEach(n => { n.font = family; }); commit('Police'); } else S.font = family;
  refresh();
}
const fontsChanged = () => { document.fonts.ready.then(() => refresh()); };

// ---------- Google Fonts ----------
// Sans clé d'API, pas de liste complète : une sélection des familles les plus utilisées, et la recherche accepte tout nom exact.
const GOOGLE = ['Roboto', 'Open Sans', 'Inter', 'Montserrat', 'Lato', 'Poppins', 'Roboto Condensed', 'Oswald', 'Raleway', 'Nunito', 'Rubik', 'Ubuntu', 'Playfair Display', 'Merriweather',
  'Work Sans', 'Noto Sans', 'Noto Serif', 'PT Sans', 'PT Serif', 'Lora', 'Mukta', 'Fira Sans', 'Kanit', 'Quicksand', 'Barlow', 'Barlow Condensed', 'Titillium Web', 'Heebo', 'Karla', 'Manrope',
  'DM Sans', 'DM Serif Display', 'IBM Plex Sans', 'IBM Plex Serif', 'IBM Plex Mono', 'Josefin Sans', 'Libre Baskerville', 'Libre Franklin', 'Mulish', 'Arimo', 'Bitter', 'Cabin', 'Crimson Text',
  'EB Garamond', 'Cormorant Garamond', 'Source Sans 3', 'Source Serif 4', 'Source Code Pro', 'Space Grotesk', 'Space Mono', 'JetBrains Mono', 'Fira Code', 'Inconsolata', 'Anton', 'Bebas Neue',
  'Archivo', 'Archivo Black', 'Archivo Narrow', 'Abril Fatface', 'Alfa Slab One', 'Arvo', 'Asap', 'Assistant', 'Cairo', 'Comfortaa', 'Dancing Script', 'Pacifico', 'Lobster', 'Caveat',
  'Shadows Into Light', 'Indie Flower', 'Permanent Marker', 'Amatic SC', 'Satisfy', 'Great Vibes', 'Sacramento', 'Kaushan Script', 'Righteous', 'Fredoka', 'Baloo 2', 'Varela Round',
  'Exo 2', 'Orbitron', 'Rajdhani', 'Teko', 'Saira', 'Chakra Petch', 'Syne', 'Outfit', 'Plus Jakarta Sans', 'Lexend', 'Sora', 'Urbanist', 'Epilogue', 'Red Hat Display', 'Figtree',
  'Onest', 'Instrument Serif', 'Fraunces', 'Newsreader', 'Spectral', 'Zilla Slab', 'Roboto Slab', 'Roboto Mono', 'Josefin Slab', 'Old Standard TT', 'Cinzel', 'Playfair Display SC',
  'Bodoni Moda', 'Prata', 'Yeseva One', 'Gloock', 'Unbounded', 'Rubik Mono One', 'Press Start 2P', 'VT323', 'Silkscreen', 'Bungee', 'Black Ops One', 'Monoton', 'Rye', 'Special Elite'];
const titleCase = s => s.trim().replace(/\s+/g, ' ').replace(/(^|\s)(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
async function loadGoogleFont(name) {
  name = titleCase(name); if (!name) return null;
  const nf = () => new Error(navigator.onLine ? `« ${name} » introuvable sur Google Fonts : vérifie l’orthographe` : 'Pas de connexion : Google Fonts injoignable');
  let css; try { css = await fetch(`https://fonts.googleapis.com/css?family=${encodeURIComponent(name)}:300,400,500,600,700,800,900,300italic,400italic,700italic`); } catch { throw nf(); } // nom inconnu : Google répond sans en-tête CORS
  if (!css.ok) throw nf();
  const blocks = [...(await css.text()).matchAll(/\/\*\s*([^*]+?)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)].map(([, sub, b]) => ({ sub, family: b.match(/font-family:\s*'([^']+)'/)?.[1],
    italic: /font-style:\s*italic/.test(b), weight: +(b.match(/font-weight:\s*(\d+)/)?.[1] || 400), url: b.match(/url\((https:[^)]+)\)/)?.[1], range: b.match(/unicode-range:\s*([^;]+);/)?.[1] || '' })).filter(b => b.family && b.url);
  // Les alphabets latins suffisent ; une police sans latin (japonais, arabe…) garde tous ses morceaux
  const latin = blocks.filter(b => /^latin(-ext)?$/.test(b.sub)), keep = latin.length ? latin : blocks; if (!keep.length) throw nf();
  const got = new Map(); await Promise.all([...new Set(keep.map(b => b.url))].map(async u => { const r = await fetch(u); if (r.ok) got.set(u, await r.arrayBuffer()); }));
  for (const b of keep) if (got.has(b.url)) await registerFont({ family: b.family, weight: b.weight, italic: b.italic, range: b.range, src: 'google', fmt: 'woff2', data: got.get(b.url) }).catch(() => null);
  await saveFontLib(); return keep[0].family;
}

// ---------- Polices de l'ordinateur ----------
async function askLocalFonts() {
  if (!('queryLocalFonts' in window)) { toast('Ce navigateur ne donne pas accès aux polices de l’ordinateur (Chrome ou Edge le font)'); return false; }
  try { localFonts = await queryLocalFonts(); toast(`${new Set(localFonts.map(f => f.family)).size} polices de l’ordinateur disponibles`); return true; }
  catch { toast('Accès aux polices de l’ordinateur refusé'); return false; }
}
const localFams = () => localFonts ? [...new Set(localFonts.map(f => f.family))].sort((a, b) => a.localeCompare(b, 'fr')) : [];

// ---------- Dessin exact (texte en tracés) ----------
// undefined : police inconnue ici ; null : on ne sait pas la lire (woff2), la lettre sera suivie au contour.
const parsedFaces = new Map();
async function userFace(n) {
  const near = list => list.sort((a, b) => Math.abs(a.weight - n.weight) - Math.abs(b.weight - n.weight))[0];
  const mine = [...userFonts.values()].filter(f => f.family === n.font && !!f.italic === !!n.italic && (!f.range || /U\+0000-/i.test(f.range)));
  if (mine.length) {
    const f = near(mine); if (f.fmt === 'woff2') return null; const k = fontKey(f);
    if (!parsedFaces.has(k)) parsedFaces.set(k, (await openType()).parse(f.data.slice(0))); return parsedFaces.get(k);
  }
  const loc = localFonts?.filter(f => f.family === n.font).map(f => ({ fd: f, weight: weightOf(f.style), italic: /italic|oblique/i.test(f.style) })).filter(f => f.italic === !!n.italic);
  if (!loc?.length) return [...userFonts.values()].some(f => f.family === n.font) || localFonts?.some(f => f.family === n.font) ? null : undefined;
  const f = near(loc), k = 'local|' + f.fd.postscriptName;
  try { if (!parsedFaces.has(k)) parsedFaces.set(k, (await openType()).parse(await (await f.fd.blob()).arrayBuffer())); return parsedFaces.get(k); } catch { return null; }
}

// ---------- Export : les polices importées voyagent avec le SVG et le fichier .tangente ----------
const b64Cache = new Map();
function bufB64(buf) { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); }
function fontCss(fams) {
  return [...userFonts.values()].filter(f => fams.has(f.family)).map(f => {
    const k = fontKey(f); if (!b64Cache.has(k)) b64Cache.set(k, bufB64(f.data));
    return `@font-face{font-family:"${f.family.replace(/"/g, '')}";font-weight:${f.weight};font-style:${f.italic ? 'italic' : 'normal'};${f.range ? `unicode-range:${f.range};` : ''}src:url(data:font/${f.fmt === 'otf' ? 'otf' : f.fmt === 'ttf' ? 'ttf' : f.fmt};base64,${b64Cache.get(k)})}`;
  }).join('');
}
function docFamilies() { const s = new Set(); Object.values(hist.nodes).forEach(h => eachNode(n => { if (n.type === 'text') s.add(n.font); }, h.doc.nodes)); return s; }
const packFonts = () => { const fams = docFamilies(); return [...userFonts.values()].filter(f => fams.has(f.family)).map(f => ({ ...f, data: bufB64(f.data) })); };
async function unpackFonts(list) {
  if (!Array.isArray(list)) return; let k = 0;
  for (const f of list) try { if (await registerFont({ ...f, data: Uint8Array.from(atob(f.data), c => c.charCodeAt(0)).buffer })) k++; } catch { /* police abîmée : le texte prendra une police de remplacement */ }
  if (k) { await saveFontLib(); fontsChanged(); }
}

// ---------- Choix de la police ----------
const STUDIO_NAME = f => f === 'Plex Cond' ? 'IBM Plex Sans Condensed' : f;
function fontButton(n, apply) {
  const b = el('button', { class: 'choix-police', type: 'button', 'aria-label': `Police : ${STUDIO_NAME(n.font)}`, 'aria-haspopup': 'dialog', 'data-k': 'Police', onclick: () => openFontPicker(b, n.font, apply) },
    el('span', { style: `font-family:"${n.font}"` }, STUDIO_NAME(n.font)), el('span', { class: 'fleche', 'aria-hidden': 'true' }, '▾'));
  return b;
}
function openFontPicker(anchor, current, apply) {
  closePops();
  const q = el('input', { type: 'search', class: 'texte', placeholder: 'Chercher une police', 'aria-label': 'Chercher une police', autocomplete: 'off', spellcheck: 'false' });
  const list = el('div', { class: 'liste-polices', role: 'listbox', 'aria-label': 'Polices' }), file = el('input', { type: 'file', hidden: true, multiple: true, accept: FONT_EXT.map(e => '.' + e).join(',') });
  const box = el('div', { class: 'pop polices', role: 'dialog', 'aria-label': 'Choisir une police' }, q,
    el('div', { class: 'rangee' }, el('button', { class: 'btn', type: 'button', onclick: () => file.click() }, 'Importer un fichier…'),
      'queryLocalFonts' in window && !localFonts && el('button', { class: 'btn', type: 'button', onclick: async () => { if (await askLocalFonts()) draw(); } }, 'Polices de l’ordinateur')),
    list, file);
  const choose = async (fam, google) => {
    if (google) {
      const row = list.querySelector(`[data-f="${CSS.escape(fam)}"]`); row?.classList.add('charge'); toast(`Téléchargement de ${titleCase(fam)} depuis Google Fonts…`);
      try { fam = await loadGoogleFont(fam); } catch (e) { row?.classList.remove('charge'); toast(e.message); return; }
      toast(`${fam} ajoutée à tes polices`);
    }
    closePops(); await document.fonts.load(`20px "${fam}"`).catch(() => null); apply(fam); fontsChanged();
  };
  const item = (fam, label = fam, google = false) => el('button', { type: 'button', role: 'option', 'data-f': fam, 'aria-selected': String(fam === current), class: google ? 'g' : null, onclick: () => choose(fam, google) },
    el('span', { style: google ? null : `font-family:"${fam}", var(--police-ui, sans-serif)` }, label), google && el('small', {}, 'Google'));
  const draw = () => {
    const t = q.value.trim().toLowerCase(), hit = f => !t || f.toLowerCase().includes(t), mine = fontFams(), have = new Set([...FONTS, ...mine]);
    const groups = [['Studio', FONTS.filter(hit).map(f => item(f, STUDIO_NAME(f)))], ['Importées et Google', mine.filter(hit).map(f => item(f))],
      ['Sur l’ordinateur', localFams().filter(f => hit(f) && !have.has(f)).slice(0, 300).map(f => item(f))],
      ['Google Fonts', [...GOOGLE.filter(f => hit(f) && !have.has(f)).map(f => item(f, f, true)), ...(t && !GOOGLE.some(f => f.toLowerCase() === t) && !have.has(titleCase(q.value)) ? [item(q.value.trim(), `Chercher « ${q.value.trim()} » sur Google Fonts`, true)] : [])]]];
    list.replaceChildren(...groups.filter(([, l]) => l.length).flatMap(([h, l]) => [el('h4', {}, h), ...l]));
    if (!list.children.length) list.append(el('p', { class: 'vide' }, 'Aucune police'));
  };
  q.addEventListener('input', draw);
  q.addEventListener('keydown', e => {
    const opts = [...list.querySelectorAll('[role=option]')];
    if (e.key === 'Enter') { e.preventDefault(); opts[0]?.click(); } else if (e.key === 'ArrowDown') { e.preventDefault(); opts[0]?.focus(); } else if (e.key === 'Escape') closePops();
  });
  list.addEventListener('keydown', e => {
    const opts = [...list.querySelectorAll('[role=option]')], i = opts.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); (i + (e.key === 'ArrowDown' ? 1 : -1) < 0 ? q : opts[Math.min(opts.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))]).focus(); }
    else if (e.key === 'Escape') closePops();
  });
  file.addEventListener('change', async () => { const fs = [...file.files]; closePops(); for (const f of fs) await importFontFile(f); });
  draw(); document.body.append(box); placePop(box, anchor.getBoundingClientRect()); q.focus();
  list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'center' });
}
