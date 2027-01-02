// Planche : la deuxième app de Tangente, pour les moodboards et les cartes mentales.
// Un espace sans bord où l'on pose des notes, des titres, des images et des couleurs, reliés entre eux.
// Glisser le fond déplace la vue, la molette zoome. Les planches et leurs images sont gardées dans le navigateur
// (IndexedDB), à part du dessin ; une image retirée de toutes les planches est effacée du stockage.
'use strict';
(() => {
  const TEINTES = [['blanc', 'Blanc'], ['jaune', 'Jaune'], ['bleu', 'Bleu'], ['rose', 'Rose'], ['vert', 'Vert'], ['gris', 'Gris']];
  const IMG_MAX = 2400; // côté maximal d'une image gardée
  let data = null, B = null; // toutes les planches, et celle qu'on voit
  const imgs = new Map(); // id -> url d'objet (ou null pendant le chargement)
  let sel = new Set(), selLink = null, editing = null, drag = null, space = false, lastDown = { t: 0, x: 0, y: 0, id: null };
  let undo = [], redo = [], saveT = 0;
  const on = () => document.body.classList.contains('mode-planche');

  // ---------- Stockage ----------
  const kvDel = async k => { const d = await db; if (!d) return; return new Promise(ok => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = t.onerror = () => ok(); }); };
  const kvKeys = async () => { const d = await db; if (!d) return []; return new Promise(ok => { const q = d.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => ok(q.result); q.onerror = () => ok([]); }); };
  const newBoard = name => ({ id: uid(), name, view: { x: 120, y: 90, z: 1 }, cards: [], links: [] });
  const imgIds = list => new Set(list.flatMap(b => b.cards.filter(c => c.kind === 'image').map(c => c.img)));
  // Enregistrement automatique : 0,4 s après le dernier changement ; l'état s'affiche dans la barre,
  // et si on ferme l'onglet ou change d'app entre-temps, on enregistre tout de suite.
  let dirty = false;
  const setEtat = (t, ko) => { etat.textContent = t; etat.classList.toggle('ko', !!ko); };
  async function flush() {
    clearTimeout(saveT); saveT = 0; if (!dirty || !data) return; dirty = false; setEtat('Enregistrement…');
    try { await kvSet('planches', data); setEtat(dirty ? 'Enregistrement…' : 'Enregistré'); return true; }
    catch { dirty = true; setEtat('Non enregistré', true); toast('Planche non enregistrée : stockage plein'); return false; }
  }
  function save() {
    dirty = true; setEtat('Enregistrement…');
    clearTimeout(saveT);
    saveT = setTimeout(async () => {
      if (!await flush()) return;
      // images qui ne servent plus à rien, ni dans les planches ni dans l'annulation : effacées du stockage
      const keep = imgIds([...data.list, ...[...undo, ...redo].map(s => JSON.parse(s))]);
      (await kvKeys()).filter(k => typeof k === 'string' && k.startsWith('pimg:') && !keep.has(k.slice(5))).forEach(k => { kvDel(k); const u = imgs.get(k.slice(5)); if (u) URL.revokeObjectURL(u); imgs.delete(k.slice(5)); });
    }, 400);
  }
  async function loadImg(id) {
    if (imgs.has(id)) return; imgs.set(id, null);
    const b = await kvGet('pimg:' + id); if (!b) return; imgs.set(id, URL.createObjectURL(b));
    vue.querySelectorAll(`img[data-img="${id}"]`).forEach(i => { i.src = imgs.get(id); });
  }

  // ---------- Annuler ----------
  const snap = () => JSON.stringify({ cards: B.cards, links: B.links });
  const mark = () => { undo.push(snap()); if (undo.length > 80) undo.shift(); redo = []; };
  const change = fn => { mark(); fn(); save(); render(); };
  const back = (from, to) => { const s = from.pop(); if (!s) return toast(from === undo ? 'Rien à annuler' : 'Rien à rétablir'); to.push(snap()); Object.assign(B, JSON.parse(s)); sel = new Set([...sel].filter(id => B.cards.some(c => c.id === id))); save(); render(); };

  // ---------- Interface ----------
  const root = el('section', { id: 'planche', 'aria-label': 'Planche' });
  const nom = el('input', { class: 'texte pl-nom', 'aria-label': 'Nom de la planche', spellcheck: 'false' });
  const teintes = el('div', { class: 'pl-teintes', role: 'group', 'aria-label': 'Couleur des notes' });
  const etat = el('span', { class: 'pl-etat', role: 'status', 'aria-live': 'polite', title: 'Les planches s’enregistrent toutes seules dans ce navigateur' }, 'Enregistré');
  const zoomBtn = el('button', { type: 'button', class: 'btn', title: 'Tout voir (Ctrl+0)', onclick: () => fit() });
  const fichier = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  const barre = el('div', { class: 'pl-barre' },
    el('button', { type: 'button', class: 'ico', title: 'Planches', 'aria-label': 'Planches', 'aria-haspopup': 'menu', onclick: e => boardsMenu(e.currentTarget) }, icon('down')), nom,
    el('span', { class: 'pl-sep' }),
    outil('Note', 'Une idée, à écrire (double-clic dans le vide)', () => addCard('note')),
    outil('Titre', 'Un titre pour regrouper des idées', () => addCard('titre')),
    outil('Image', 'Ajouter des images (ou glisse-les, ou colle-les)', () => fichier.click()),
    outil('Couleur', 'Une pastille de couleur', () => addCard('couleur')),
    el('span', { class: 'pl-sep' }), teintes, el('span', { style: 'flex:1' }), etat, zoomBtn);
  function outil(l, t, fn) { return el('button', { type: 'button', class: 'btn', title: t, onclick: fn }, l); }
  const liens = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); liens.setAttribute('class', 'pl-liens');
  const cartes = el('div', { class: 'pl-cartes' }), monde = el('div', { class: 'pl-monde' }, liens, cartes);
  const cadre = el('div', { class: 'pl-cadre', hidden: true }), vide = el('p', { class: 'pl-vide' }, 'Double-clic pour écrire une idée. Glisse ou colle des images ici. Tab ajoute une idée reliée à celle choisie.');
  const vue = el('div', { class: 'pl-vue' }, monde, cadre, vide);
  root.append(barre, vue, fichier);
  document.body.insertBefore(root, $('#toast'));

  // Interrupteur Studio / Planche dans la barre du haut
  const bStudio = el('button', { type: 'button', onclick: () => setMode(false) }, 'Studio'), bPlanche = el('button', { type: 'button', onclick: () => setMode(true) }, 'Planche');
  $('#barre h1').after(el('div', { class: 'seg bascule', role: 'group', 'aria-label': 'Application' }, bStudio, bPlanche));
  async function setMode(p) {
    if (p) { closePops(); endEdit?.(); if (!data) await load(); }
    else finishEdit();
    document.body.classList.toggle('mode-planche', p); bStudio.setAttribute('aria-pressed', String(!p)); bPlanche.setAttribute('aria-pressed', String(p));
    try { localStorage.setItem('tangente-mode', p ? 'planche' : ''); } catch { /* stockage indisponible */ }
    if (p) render(); else { dispatchEvent(new Event('resize')); refresh(); }
  }

  async function load() {
    const d = await kvGet('planches').catch(() => null);
    data = d?.list?.length ? d : { cur: null, list: [newBoard('Idées')] };
    B = data.list.find(b => b.id === data.cur) || data.list[0]; data.cur = B.id;
  }
  function openBoard(b) { finishEdit(); B = b; data.cur = b.id; sel.clear(); selLink = null; undo = []; redo = []; save(); render(); }
  function boardsMenu(anchor) {
    closePops();
    const it = (l, fn, x = {}) => el('button', { type: 'button', role: 'menuitem', ...x, onclick: () => { closePops(); fn(); } }, l);
    const m = el('div', { class: 'pop menu', role: 'menu' }, data.list.map(b => it(b.name, () => openBoard(b), { 'aria-current': b === B ? 'true' : null })), el('hr'),
      it('Nouvelle planche', () => { const b = newBoard(`Planche ${data.list.length + 1}`); data.list.push(b); openBoard(b); nom.select(); }),
      it('Supprimer cette planche', () => confirmDel(), { disabled: data.list.length < 2 }));
    document.body.append(m); const r = anchor.getBoundingClientRect(); m.style.left = r.left + 'px'; m.style.top = r.bottom + 4 + 'px'; m.querySelector('button').focus();
  }
  function confirmDel() {
    const d = el('dialog', { 'aria-labelledby': 'pl-sup' }, el('form', { method: 'dialog' }, el('h2', { id: 'pl-sup' }, `Supprimer « ${B.name} » ?`),
      el('p', {}, `${B.cards.length} carte${B.cards.length > 1 ? 's' : ''} et leurs images seront effacées. Ça ne s’annule pas.`),
      el('div', { class: 'actions' }, el('button', { class: 'btn', value: 'non' }, 'Annuler'), el('button', { class: 'btn plein', value: 'ok' }, 'Supprimer'))));
    document.body.append(d); d.addEventListener('close', () => { d.remove(); if (d.returnValue !== 'ok') return; data.list = data.list.filter(b => b !== B); openBoard(data.list[0]); toast('Planche supprimée'); }, { once: true }); d.showModal();
  }
  nom.addEventListener('change', () => { B.name = nom.value.trim() || 'Sans nom'; save(); render(); });

  // ---------- Dessin ----------
  const byId = id => B.cards.find(c => c.id === id);
  function cardEl(c) {
    const d = el('div', { class: `pl-carte pl-${c.kind} t-${c.tint || 'blanc'}${sel.has(c.id) ? ' choisie' : ''}`, 'data-id': c.id });
    place(d, c);
    if (c.kind === 'note' || c.kind === 'titre') { const t = el('div', { class: 'pl-texte' }); t.textContent = c.text || ''; if (!c.text) t.dataset.vide = c.kind === 'titre' ? 'Titre' : 'Note'; d.append(t); }
    else if (c.kind === 'image') { loadImg(c.img); d.append(el('img', { 'data-img': c.img, src: imgs.get(c.img) || '', alt: c.text || '', draggable: 'false' })); }
    else d.append(el('div', { class: 'pl-pastille', style: `background:${c.hex}` }), el('div', { class: 'pl-hex' }, c.hex.toUpperCase()));
    d.append(el('span', { class: 'pl-redim', title: 'Redimensionner' }), el('span', { class: 'pl-lier', title: 'Glisser vers une autre carte pour les relier, ou dans le vide pour une nouvelle idée' }));
    return d;
  }
  function place(d, c) { d.style.left = c.x + 'px'; d.style.top = c.y + 'px'; d.style.width = c.w + 'px'; d.style[c.kind === 'image' ? 'height' : 'minHeight'] = c.h ? c.h + 'px' : ''; }
  function setView() {
    const v = B.view; monde.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
    const g = 24 * v.z; vue.style.backgroundSize = `${g}px ${g}px`; vue.style.backgroundPosition = `${v.x}px ${v.y}px`; zoomBtn.textContent = Math.round(v.z * 100) + ' %';
  }
  function render() {
    if (!on() || !B) return;
    if (document.activeElement !== nom) nom.value = B.name;
    setView(); cartes.replaceChildren(...B.cards.map(cardEl)); vide.hidden = B.cards.length > 0; drawLinks();
    const ns = [...sel].map(byId).filter(c => c && c.kind !== 'image' && c.kind !== 'couleur' && c.kind !== 'titre'), t = ns.length && ns.every(c => (c.tint || 'blanc') === (ns[0].tint || 'blanc')) ? ns[0].tint || 'blanc' : null;
    teintes.replaceChildren(...(ns.length ? TEINTES.map(([k, l]) => el('button', { type: 'button', class: 'pl-teinte t-' + k, title: l, 'aria-label': `Note ${l.toLowerCase()}`, 'aria-pressed': String(t === k), onclick: () => change(() => ns.forEach(c => { byId(c.id).tint = k; })) })) : []));
  }
  // Boîte d'une carte, mesurée sur la page (la hauteur des notes suit leur texte)
  const box = c => { const d = cartes.querySelector(`[data-id="${c.id}"]`); return { x: c.x, y: c.y, w: d?.offsetWidth || c.w, h: d?.offsetHeight || c.h || 40 }; };
  const edge = (b, to) => { const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = to.x - cx, dy = to.y - cy; if (!dx && !dy) return { x: cx, y: cy }; const k = Math.min(Math.abs(b.w / 2 / (dx || 1e-9)), Math.abs(b.h / 2 / (dy || 1e-9))); return { x: cx + dx * k, y: cy + dy * k }; };
  const curve = (a, b) => { const h = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y), m = h ? (b.x - a.x) / 2 : (b.y - a.y) / 2; return h ? `M${a.x} ${a.y}C${a.x + m} ${a.y} ${b.x - m} ${b.y} ${b.x} ${b.y}` : `M${a.x} ${a.y}C${a.x} ${a.y + m} ${b.x} ${b.y - m} ${b.x} ${b.y}`; };
  const path = (d, cls, extra = {}) => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); p.setAttribute('class', cls); Object.entries(extra).forEach(([k, v]) => p.setAttribute(k, v)); return p; };
  function linkPath(a, b) { const A = box(a), Bx = box(b), ca = { x: A.x + A.w / 2, y: A.y + A.h / 2 }, cb = { x: Bx.x + Bx.w / 2, y: Bx.y + Bx.h / 2 }; return curve(edge(A, cb), edge(Bx, ca)); }
  function drawLinks(temp) {
    const out = [];
    B.links.forEach(l => { const a = byId(l.a), b = byId(l.b); if (!a || !b) return; const d = linkPath(a, b); out.push(path(d, 'pl-lien' + (selLink === l.id ? ' choisi' : '')), path(d, 'pl-lien-zone', { 'data-lien': l.id })); });
    if (temp) out.push(path(temp, 'pl-lien en-cours'));
    liens.replaceChildren(...out);
  }

  // ---------- Cartes ----------
  const toWorld = (cx, cy) => { const r = vue.getBoundingClientRect(), v = B.view; return { x: (cx - r.left - v.x) / v.z, y: (cy - r.top - v.y) / v.z }; };
  let lastRect = null; // taille de la vue quand elle était visible : sert à placer au centre depuis le dessin
  const center = () => { const r = vue.getBoundingClientRect(); if (r.width) lastRect = { w: r.width, h: r.height }; const q = r.width ? { w: r.width, h: r.height } : lastRect || { w: innerWidth, h: innerHeight - 44 }, v = B.view; return { x: (q.w / 2 - v.x) / v.z, y: (q.h / 2 - v.y) / v.z }; };
  const SIZES = { note: [200, 0], titre: [280, 0], couleur: [120, 0] };
  function makeCard(kind, p, o = {}) { const [w, h] = SIZES[kind] || [240, 0]; return { id: uid(), kind, x: Math.round(p.x - w / 2), y: Math.round(p.y - 24), w, h, text: '', ...(kind === 'couleur' ? { hex: S.fill?.type === 'solid' ? col(S.fill.color) : '#2B5FB3' } : {}), ...o }; }
  // une carte posée au centre ne cache pas celle qui y est déjà : elle glisse en biais jusqu'à une place libre
  function free(c, h = 60) { for (let i = 0; i < 40; i++) { if (!B.cards.some(q => { const b = box(q); return c.x < b.x + b.w && c.x + c.w > b.x && c.y < b.y + b.h && c.y + (c.h || h) > b.y; })) return c; c.x += 28; c.y += 28; } return c; }
  function addCard(kind, p, o) { const c = p ? makeCard(kind, p, o) : free(makeCard(kind, center(), o)); change(() => { B.cards.push(c); sel = new Set([c.id]); selLink = null; }); if (kind === 'note' || kind === 'titre') startEdit(c.id); else if (kind === 'couleur') pickColor(c.id); return c; }
  async function addImages(files, at) {
    const here = !!at, p = at || center();
    const list = [...files].filter(f => f.type.startsWith('image/')); if (!list.length) return;
    const made = [];
    for (const [i, f] of list.entries()) {
      try {
        const bmp = await createImageBitmap(f), k = Math.min(1, IMG_MAX / Math.max(bmp.width, bmp.height)); let blob = f;
        if (k < 1 || f.size > 3e6) { const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); blob = await new Promise(r => cv.toBlob(r, 'image/webp', .9)); }
        const id = uid(); await kvSet('pimg:' + id, blob); imgs.set(id, URL.createObjectURL(blob));
        const w = 260, h = Math.round(w * bmp.height / bmp.width);
        const card = { id: uid(), kind: 'image', img: id, x: Math.round(p.x - w / 2 + i * 28), y: Math.round(p.y - h / 2 + i * 28), w, h, text: f.name?.replace(/\.[^.]+$/, '') || '' }; made.push(here ? card : free(card, h));
      } catch { toast(`Impossible de lire ${f.name || 'cette image'}`); }
    }
    if (made.length) { change(() => { B.cards.push(...made); sel = new Set(made.map(c => c.id)); }); toast(made.length > 1 ? `${made.length} images ajoutées` : 'Image ajoutée'); }
  }
  fichier.addEventListener('change', () => { addImages(fichier.files); fichier.value = ''; });
  function pickColor(id) {
    const c = byId(id), d = cartes.querySelector(`[data-id="${id}"]`); if (!c || !d) return;
    const proxy = { color: c.hex }; let first = true;
    openPicker(d, { list: () => byId(id) ? [proxy] : [], done: () => { if (first) { mark(); first = false; } const q = byId(id); if (q) { q.hex = col(proxy.color); save(); render(); } } });
  }
  // Mode carte mentale : une idée reliée, à droite de celle choisie, sous ses sœurs
  function child() {
    const p = byId([...sel][0]); if (!p || sel.size !== 1) return;
    const kids = B.links.filter(l => l.a === p.id).map(l => byId(l.b)).filter(Boolean), pb = box(p);
    const y = kids.length ? Math.max(...kids.map(k => { const b = box(k); return b.y + b.h; })) + 18 : pb.y;
    const c = makeCard('note', { x: 0, y: 0 }); c.x = pb.x + pb.w + 70; c.y = y; c.tint = p.kind === 'note' ? p.tint : undefined;
    change(() => { B.cards.push(c); B.links.push({ id: uid(), a: p.id, b: c.id }); sel = new Set([c.id]); }); startEdit(c.id);
  }
  function duplicate() {
    const ids = [...sel]; if (!ids.length) return; const map = new Map();
    change(() => { ids.forEach(id => { const c = byId(id); if (!c) return; const n = { ...clone(c), id: uid(), x: c.x + 24, y: c.y + 24 }; map.set(id, n.id); B.cards.push(n); });
      B.links.filter(l => map.has(l.a) && map.has(l.b)).forEach(l => B.links.push({ id: uid(), a: map.get(l.a), b: map.get(l.b) })); sel = new Set(map.values()); });
  }
  function removeSel() {
    if (selLink) { change(() => { B.links = B.links.filter(l => l.id !== selLink); selLink = null; }); return; }
    if (!sel.size) return; change(() => { B.cards = B.cards.filter(c => !sel.has(c.id)); B.links = B.links.filter(l => !sel.has(l.a) && !sel.has(l.b)); sel.clear(); });
  }

  // ---------- Écrire dans une carte ----------
  // On écrit dans un champ texte posé dans la carte : il grandit avec le texte
  function startEdit(id) {
    finishEdit(); const d = cartes.querySelector(`[data-id="${id}"] .pl-texte`), c = byId(id); if (!d || !c) return;
    editing = { id, before: snap() };
    const ta = el('textarea', { class: 'pl-saisie', rows: 1, 'aria-label': c.kind === 'titre' ? 'Titre' : 'Note', placeholder: c.kind === 'titre' ? 'Titre' : 'Note' }); ta.value = c.text || '';
    const grow = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; drawLinks(); };
    ta.addEventListener('input', grow); delete d.dataset.vide; d.replaceChildren(ta); d.closest('.pl-carte').classList.add('ecrit');
    grow(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  }
  function finishEdit() {
    if (!editing) return; const { id, before } = editing; editing = null;
    const ta = cartes.querySelector(`[data-id="${id}"] .pl-saisie`), c = byId(id); if (!ta || !c) { render(); return; }
    const t = ta.value.replace(/\s+$/, '');
    if (t !== (c.text || '')) { undo.push(before); redo = []; c.text = t; save(); }
    render();
  }
  // Listes comme dans Notion : Entrée sur une ligne « - », « • », « * » ou « 1. » remet la puce (ou le numéro suivant) ;
  // Entrée sur une puce vide la retire et termine la liste. Maj+Entrée va à la ligne sans puce.
  function listEnter(ta) {
    const v = ta.value, i = ta.selectionStart, j = ta.selectionEnd, a = v.lastIndexOf('\n', i - 1) + 1, line = v.slice(a, i);
    const m = line.match(/^(\s*)([-*•]|(\d+)([.)]))\s/); if (!m) return false;
    const after = v.slice(j, (v.indexOf('\n', j) + 1 || v.length + 1) - 1);
    if (!line.slice(m[0].length).trim() && !after.trim()) ta.setRangeText(m[1], a, j, 'end'); // puce vide : fin de la liste
    else ta.setRangeText('\n' + m[1] + (m[3] ? `${+m[3] + 1}${m[4]}` : m[2]) + ' ', i, j, 'end');
    ta.dispatchEvent(new Event('input')); return true;
  }

  // ---------- Souris ----------
  vue.addEventListener('pointerdown', e => {
    if (editing && e.target.closest('.pl-saisie')) return;
    finishEdit(); closePops(); document.activeElement?.blur?.();
    const p = toWorld(e.clientX, e.clientY), cardD = e.target.closest('.pl-carte'), id = cardD?.dataset.id, lk = e.target.dataset?.lien;
    const now = performance.now(), dbl = e.button === 0 && now - lastDown.t < 350 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 6 && lastDown.id === (id || null);
    lastDown = { t: dbl ? 0 : now, x: e.clientX, y: e.clientY, id: id || null };
    if (dbl && !space && !lk && !e.target.classList.contains('pl-lier') && !e.target.classList.contains('pl-redim')) { e.preventDefault(); if (!id) addCard('note', p); else { const c = byId(id); if (c.kind === 'couleur') pickColor(id); else if (c.kind !== 'image') startEdit(id); } return; }
    vue.setPointerCapture(e.pointerId);
    if (e.button === 1 || space) { drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, v: { ...B.view } }; vue.classList.add('main'); return; }
    if (e.button !== 0) return;
    if (id && e.target.classList.contains('pl-lier')) { drag = { mode: 'lier', from: id }; return; }
    if (id && e.target.classList.contains('pl-redim')) { const c = byId(id), b = box(c); mark(); drag = { mode: 'redim', id, p0: p, w: b.w, h: c.h || 0, r: c.kind === 'image' ? c.h / c.w : 0 }; return; }
    if (id) {
      if (e.shiftKey) { sel.has(id) ? sel.delete(id) : sel.add(id); selLink = null; render(); return; }
      if (!sel.has(id)) { sel = new Set([id]); selLink = null; render(); }
      mark(); drag = { mode: 'carte', p0: p, orig: [...sel].map(k => { const c = byId(k); return c && [k, c.x, c.y]; }).filter(Boolean) }; return;
    }
    if (lk) { selLink = lk; sel.clear(); render(); return; }
    drag = e.shiftKey ? { mode: 'cadre', p0: p, sx: e.clientX, sy: e.clientY, keep: new Set(sel) } : { mode: 'pan', sx: e.clientX, sy: e.clientY, v: { ...B.view }, click: true };
    if (drag.mode === 'pan') vue.classList.add('main');
  });
  vue.addEventListener('pointermove', e => {
    if (!drag) return; const p = toWorld(e.clientX, e.clientY);
    if (drag.mode === 'pan') { const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy; if (Math.hypot(dx, dy) > 3) drag.click = false; B.view.x = drag.v.x + dx; B.view.y = drag.v.y + dy; setView(); return; }
    if (drag.mode === 'carte') { let dx = Math.round(p.x - drag.p0.x), dy = Math.round(p.y - drag.p0.y); if (dx || dy) drag.did = true;
      if (!e.altKey) [dx, dy] = linkSnap(drag, dx, dy); /* aimant : un lien presque droit devient droit (Alt : sans aimant) */ drag.orig.forEach(([k, x, y]) => { const c = byId(k); c.x = x + dx; c.y = y + dy; const d = cartes.querySelector(`[data-id="${k}"]`); if (d) place(d, c); }); drawLinks(); return; }
    if (drag.mode === 'redim') { const c = byId(drag.id), w = Math.max(60, Math.round(drag.w + p.x - drag.p0.x)); c.w = w; if (drag.r) c.h = Math.round(w * drag.r); else c.h = Math.max(0, Math.round(drag.h + p.y - drag.p0.y)) || c.h; drag.did = true; const d = cartes.querySelector(`[data-id="${c.id}"]`); if (d) place(d, c); drawLinks(); return; }
    if (drag.mode === 'lier') { const a = byId(drag.from), A = box(a); drag.p = p; drawLinks(curve(edge(A, p), p)); return; }
    if (drag.mode === 'cadre') {
      const x = Math.min(e.clientX, drag.sx), y = Math.min(e.clientY, drag.sy), r = vue.getBoundingClientRect(); Object.assign(cadre.style, { left: x - r.left + 'px', top: y - r.top + 'px', width: Math.abs(e.clientX - drag.sx) + 'px', height: Math.abs(e.clientY - drag.sy) + 'px' }); cadre.hidden = false;
      const q = { x: Math.min(p.x, drag.p0.x), y: Math.min(p.y, drag.p0.y), x2: Math.max(p.x, drag.p0.x), y2: Math.max(p.y, drag.p0.y) };
      sel = new Set(drag.keep); B.cards.forEach(c => { const b = box(c); if (b.x < q.x2 && b.x + b.w > q.x && b.y < q.y2 && b.y + b.h > q.y) sel.add(c.id); });
      cartes.querySelectorAll('.pl-carte').forEach(d => d.classList.toggle('choisie', sel.has(d.dataset.id)));
    }
  });
  // Aimant des liens : si un lien entre une carte déplacée et une carte fixe est presque horizontal ou vertical,
  // la carte se cale pour que le lien soit bien droit (centres alignés).
  function linkSnap(d, dx, dy) {
    const moving = new Set(d.orig.map(o => o[0])), start = new Map(d.orig.map(([k, x, y]) => [k, { x, y }])), tol = 10 / B.view.z;
    let bx = null, by = null;
    for (const l of B.links) {
      const [m, f] = moving.has(l.a) && !moving.has(l.b) ? [l.a, l.b] : moving.has(l.b) && !moving.has(l.a) ? [l.b, l.a] : []; if (!m) continue;
      const cm = byId(m), cf = byId(f); if (!cm || !cf) continue;
      const s = start.get(m), bm = box({ ...cm, x: s.x, y: s.y }), bf = box(cf);
      const ex = bf.x + bf.w / 2 - (bm.x + bm.w / 2) - dx, ey = bf.y + bf.h / 2 - (bm.y + bm.h / 2) - dy; // écart restant entre les centres
      if (Math.abs(ey) < tol && (by === null || Math.abs(ey) < Math.abs(by))) by = ey;
      if (Math.abs(ex) < tol && (bx === null || Math.abs(ex) < Math.abs(bx))) bx = ex;
    }
    d.snapped = bx !== null || by !== null;
    return [dx + Math.round(bx ?? 0), dy + Math.round(by ?? 0)];
  }
  const release = e => {
    const d = drag; drag = null; vue.classList.remove('main'); cadre.hidden = true; if (!d) return;
    if (d.mode === 'pan') { if (d.click) { sel.clear(); selLink = null; render(); } else save(); return; }
    if (d.mode === 'carte' || d.mode === 'redim') { if (d.did) save(); else undo.pop(); render(); return; }
    if (d.mode === 'cadre') { render(); return; }
    if (d.mode === 'lier') {
      const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.pl-carte')?.dataset.id;
      if (t && t !== d.from) { if (!B.links.some(l => (l.a === d.from && l.b === t) || (l.a === t && l.b === d.from))) change(() => B.links.push({ id: uid(), a: d.from, b: t })); else drawLinks(); return; }
      if (d.p && !t) { const c = makeCard('note', d.p); c.y = Math.round(d.p.y - 20); change(() => { B.cards.push(c); B.links.push({ id: uid(), a: d.from, b: c.id }); sel = new Set([c.id]); }); startEdit(c.id); return; }
      drawLinks();
    }
  };
  vue.addEventListener('pointerup', release); vue.addEventListener('pointercancel', release);
  vue.addEventListener('wheel', e => {
    e.preventDefault(); const v = B.view;
    if (e.shiftKey) v.x -= e.deltaY || e.deltaX; else if (Math.abs(e.deltaX) > 0 && !e.ctrlKey) { v.x -= e.deltaX; v.y -= e.deltaY; }
    else { const r = vue.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, z = clamp(v.z * Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? .008 : .0022)), .1, 4), k = z / v.z; v.x = sx - (sx - v.x) * k; v.y = sy - (sy - v.y) * k; v.z = z; }
    setView(); save();
  }, { passive: false });
  vue.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); });
  vue.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); addImages(e.dataTransfer.files, toWorld(e.clientX, e.clientY)); });
  function fit() {
    if (!B.cards.length) { B.view = { x: 120, y: 90, z: 1 }; setView(); save(); return; }
    const bs = B.cards.map(box), x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y)), X = Math.max(...bs.map(b => b.x + b.w)), Y = Math.max(...bs.map(b => b.y + b.h));
    const r = vue.getBoundingClientRect(), z = clamp(Math.min((r.width - 120) / (X - x || 1), (r.height - 120) / (Y - y || 1)), .1, 1.5);
    B.view = { z, x: r.width / 2 - (x + X) / 2 * z, y: r.height / 2 - (y + Y) / 2 * z }; setView(); save();
  }

  // ---------- Clavier et collage : tant que la Planche est ouverte, le dessin ne reçoit rien ----------
  addEventListener('keydown', e => {
    if (!on() || document.querySelector('dialog[open]')) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !editing) return; // champs : le dessin les ignore déjà
    e.stopPropagation();
    if (document.querySelector('.pop')) { if (e.key === 'Escape') { e.preventDefault(); closePops(); } return; }
    if (editing) { if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && listEnter(e.target)) e.preventDefault(); else if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); finishEdit(); } else if (e.key === 'Tab') { e.preventDefault(); const id = editing.id; finishEdit(); sel = new Set([id]); child(); } return; }
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, ok = () => e.preventDefault();
    if (k === ' ') { ok(); space = true; vue.classList.add('main-prete'); return; }
    if (mod && k === 'z') { ok(); e.shiftKey ? back(redo, undo) : back(undo, redo); return; }
    if (mod && k === 'y') { ok(); back(redo, undo); return; }
    if (mod && k === 'a') { ok(); sel = new Set(B.cards.map(c => c.id)); render(); return; }
    if (mod && k === 'd') { ok(); duplicate(); return; }
    if (mod && k === '0') { ok(); fit(); return; }
    if (k === 'delete' || k === 'backspace') { ok(); removeSel(); return; }
    if (k === 'tab') { ok(); child(); return; }
    if (k === 'enter' && sel.size === 1) { ok(); const c = byId([...sel][0]); if (c.kind === 'couleur') pickColor(c.id); else if (c.kind !== 'image') startEdit(c.id); return; }
    if (k === 'escape') { ok(); sel.clear(); selLink = null; render(); return; }
    const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    if (arrows && sel.size) { ok(); const s = e.shiftKey ? 10 : 1; change(() => sel.forEach(id => { const c = byId(id); c.x += arrows[0] * s; c.y += arrows[1] * s; })); }
  }, true);
  addEventListener('keyup', e => { if (e.key === ' ') { space = false; vue.classList.remove('main-prete'); } }, true);
  addEventListener('paste', e => {
    if (!on()) return; e.stopPropagation(); if (editing || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    const files = [...(e.clipboardData?.files || [])]; if (files.length) { e.preventDefault(); addImages(files); return; }
    const t = e.clipboardData?.getData('text/plain')?.trim(); if (!t) return; e.preventDefault();
    if (/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(t)) { let h = t.replace(/^#?/, '#'); if (h.length === 4) h = '#' + [...h.slice(1)].map(q => q + q).join(''); const c = free(makeCard('couleur', center(), { hex: h.toUpperCase() })); change(() => { B.cards.push(c); sel = new Set([c.id]); }); return; }
    const c = free(makeCard('note', center(), { text: t })); change(() => { B.cards.push(c); sel = new Set([c.id]); });
  }, true);

  // ---------- Depuis le dessin : envoyer la sélection (ou le plan) sur la planche ----------
  async function sendToBoard() {
    const ns = sels().filter(n => n.type !== 'adjust' && !n.hidden), b0 = ns.length ? unionBox(ns.map(bounds)) : doc.boards[0];
    if (!b0 || !(b0.w > 0) || !(b0.h > 0)) return toast('Rien à envoyer');
    const k = Math.min(2, 2048 / Math.max(b0.w, b0.h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b0.w * k)); c.height = Math.max(1, Math.round(b0.h * k));
    drawDoc(c.getContext('2d'), [k, 0, 0, k, -b0.x * k, -b0.y * k], ns.length ? { bg: false, nodes: ns } : {});
    const blob = await new Promise(r => c.toBlob(r, 'image/png')); if (!data) await load();
    const name = ns.length === 1 ? ns[0].name : ns.length ? 'Sélection' : doc.boards[0].name;
    const f = new File([blob], name + '.png', { type: 'image/png' });
    await addImages([f]);
    toast(`Ajouté à la planche « ${B.name} »`);
  }
  addEventListener('pagehide', () => { flush(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  addEventListener('beforeunload', e => { if (dirty) { flush(); e.preventDefault(); } });
  CMD.push(C('toboard', 'Envoyer vers la planche', sendToBoard), C('board', 'Ouvrir la planche', () => setMode(!on())));

  let wanted = false; try { wanted = localStorage.getItem('tangente-mode') === 'planche'; } catch { /* rien */ }
  bStudio.setAttribute('aria-pressed', 'true'); bPlanche.setAttribute('aria-pressed', 'false');
  if (wanted) setMode(true);
  globalThis.planche = { setMode, render, get data() { return data; }, get board() { return B; }, get sel() { return sel; } };
})();
