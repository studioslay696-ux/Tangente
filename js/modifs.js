// Modificateurs, comme dans Blender : une pile par objet, ajoutée depuis un seul menu.
// Chaque carte se règle, se masque, se duplique, se retire, ou se valide (l'effet devient définitif).
// Familles : effets de tracé (n.lpe), contraintes (n.cons), aspect (opacité et fusion), ombre portée et flou (n.fx).
// L'ordre suit les étapes du rendu : le tracé d'abord, puis la forme, l'aspect et les effets.
const modFold = new Set(); // cartes repliées : `${id}:${famille}:${indice}`
const MOD_FX = { shadow: 'Ombre portée', blur: 'Flou' };
// petites icônes, dans le menu et en tête de chaque carte
Object.assign(ICO, {
  m_round: '<path d="M4 16V9.500a5.500 5.500 0 015.500-5.500H16"/>',
  m_offset: '<rect x="6.500" y="6.500" width="7" height="7"/><rect x="3" y="3" width="14" height="14" rx="1.500" stroke-dasharray="2 2"/>',
  m_zigzag: '<path d="M2.500 10l2.500-4 2.500 8 2.500-8 2.500 8 2.500-8 2.500 4"/>',
  m_rough: '<path d="M2.500 11l2-2.500 1.500 3.500 2-5 1.500 3 2-3.500 1.500 4.500 2-2.500 2.500 1.500"/>',
  m_copies: '<rect x="3" y="3" width="7" height="7"/><rect x="6.500" y="6.500" width="7" height="7"/><rect x="10" y="10" width="7" height="7"/>',
  m_mirror: '<path d="M10 2.500v15" stroke-dasharray="2 2"/><path d="M8 5.500L3 15h5zM12 5.500l5 9.500h-5z"/>',
  m_warp: '<path d="M3 5c4 2.500 10 2.500 14 0M3 15c4-2.500 10-2.500 14 0M3 5v10M17 5v10"/>',
  m_cons: '<circle cx="5" cy="15" r="1.800"/><circle cx="15" cy="5" r="1.800"/><path d="M6.300 13.700l7.400-7.400M3 7V3h4"/>',
  m_asp: '<circle cx="10" cy="10" r="6.500"/><path d="M10 3.500a6.500 6.500 0 010 13z" fill="currentColor"/>',
  m_shadow: '<rect x="3" y="3" width="10" height="10"/><path d="M13 7h4v10H7v-4" opacity=".55"/>',
  m_blur: '<rect x="3.500" y="3.500" width="13" height="13" rx="2" stroke-dasharray="2 2"/><circle cx="10" cy="10" r="2.500"/>',
});
ICO.m_symbol = ICO.symbol;
const modIco = k => icon(ICO['m_' + k] ? 'm_' + k : 'path');
const aspOn = n => n.asp || n.aspKeep || n.opacity !== 1 || (n.blend || 'normal') !== 'normal';

// Menu en cascade : les familles restent fermées ; survoler une famille ouvre ses modificateurs à côté, la quitter les referme
function modMenu(n, one, anchor) {
  closePops();
  const vec = one && VEC(n), path = one && n.type === 'path', fx = n.type !== 'adjust';
  const item = (label, fn, off, ic) => el('button', { type: 'button', role: 'menuitem', disabled: !!off, onclick: () => { closePops(); fn(); } }, modIco(ic), el('span', {}, label));
  const fams = [
    ['Objet', 'symbol', () => [item('Nouveau symbole', createSymbol, n.type === 'symbol', 'symbol'), ...(doc.symbols || []).filter(d => usable('symbol', d)).map(d => item(`Placer « ${d.name} »`, () => placeSymbol(d.id), false, 'symbol'))]],
    vec && ['Tracé', 'zigzag', () => Object.entries(LPE).map(([k, d]) => item(d.name, () => edit('Ajouter : ' + d.name, q => { q.lpe = [...(q.lpe || []), { type: k, on: true, ...clone(d.d) }]; d.onAdd?.(q); }, q => q.id === n.id), false, k))],
    path && ['Forme', 'cons', () => [item('Contraintes', () => edit('Ajouter : Contraintes', q => { q.consMod = true; }, q => q.id === n.id), n.cons?.length || n.consMod, 'cons')]],
    ['Aspect', 'asp', () => [item('Opacité et fusion', () => edit('Ajouter : Aspect', q => { q.asp = true; }), aspOn(n), 'asp')]],
    fx && ['Effets', 'shadow', () => [item('Ombre portée', () => edit('Ajouter : Ombre portée', q => q.fx.push({ type: 'shadow', dx: 0, dy: 12, blur: 24, color: '#14202B', opacity: .35 })), false, 'shadow'), item('Fumée / sable', () => { edit('Ajouter : Fumée / sable', q => q.fx.push(clone(GRAIN0))); const q = nodeOf(n.id); if (q) grainPaintToggle(q, q.fx.length - 1); }, false, 'grain') /* l'objet ne bouge pas : l'effet vient là où le pinceau passe */, item('Flou', () => edit('Ajouter : Flou', q => q.fx.push({ type: 'blur', blur: 6 })), false, 'blur')]],
  ].filter(Boolean);
  let sub = null, cur = null, timer = 0;
  const shut = () => { clearTimeout(timer); sub?.remove(); sub = null; cur?.setAttribute('aria-expanded', 'false'); cur = null; };
  const later = () => { clearTimeout(timer); timer = setTimeout(shut, 220); }; // le temps de passer de la famille à son menu
  const open = (btn, make, focus) => {
    clearTimeout(timer); if (cur === btn) { if (focus) sub.querySelector('button:not([disabled])')?.focus(); return; } shut();
    cur = btn; btn.setAttribute('aria-expanded', 'true');
    sub = el('div', { class: 'pop menu-effets menu-modifs sous-menu', role: 'menu', 'aria-label': btn.textContent }, make());
    sub.addEventListener('mouseenter', () => clearTimeout(timer)); sub.addEventListener('mouseleave', later);
    sub.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const b = cur; shut(); b?.focus(); } });
    document.body.append(sub);
    const r = btn.getBoundingClientRect(), w = sub.offsetWidth, h = sub.offsetHeight, right = r.right + 2 + w <= innerWidth - 4;
    sub.style.position = 'fixed'; sub.style.left = (right ? r.right + 2 : Math.max(4, r.left - 2 - w)) + 'px'; sub.style.top = Math.max(4, Math.min(r.top - 4, innerHeight - h - 4)) + 'px';
    if (focus) sub.querySelector('button:not([disabled])')?.focus();
  };
  const box = el('div', { class: 'pop menu-effets menu-modifs', role: 'menu', 'aria-label': 'Ajouter un modificateur' },
    fams.map(([t, ic, make]) => {
      const b = el('button', { type: 'button', role: 'menuitem', class: 'famille', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => open(b, make, true) }, modIco(ic), el('span', {}, t), icon('chev'));
      b.addEventListener('mouseenter', () => open(b, make, false)); b.addEventListener('mouseleave', later);
      b.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(b, make, true); } });
      return b;
    }));
  box.addEventListener('keydown', e => { if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); const l = [...box.querySelectorAll('.famille')], i = l.indexOf(document.activeElement); l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length]?.focus(); });
  document.body.append(box); placePop(box, anchor.getBoundingClientRect()); box.querySelector('button')?.focus();
}

// Une carte : en-tête (plier, nom, actions) puis réglages
function modCard(key, name, ic, { off, eye, up, down, apply, applyOff, dup, remove }, ...body) {
  const folded = modFold.has(key);
  return el('div', { class: 'modif' + (off ? ' eteint' : '') },
    el('div', { class: 'modif-tete' },
      el('button', { type: 'button', class: 'ico plier' + (folded ? '' : ' ouvert'), title: folded ? 'Déplier' : 'Replier', 'aria-label': folded ? 'Déplier' : 'Replier', 'aria-expanded': String(!folded), onclick: () => { folded ? modFold.delete(key) : modFold.add(key); refresh(); } }, icon('chev')),
      el('span', { class: 'ico-modif' }, modIco(ic)), el('span', { class: 'nom-effet' }, name),
      eye && ib(off ? 'eyeoff' : 'eye', off ? 'Afficher' : 'Masquer', eye),
      up && ib('up', 'Monter', up), down && ib('down', 'Descendre', down),
      dup && ib('dup', 'Dupliquer', dup),
      ib('minus', `Retirer : ${name}`, remove),
      apply && el('button', { type: 'button', class: 'btn valider', disabled: !!applyOff, title: applyOff || 'Rend l’effet définitif et retire le modificateur', onclick: apply }, 'Valider')),
    !folded && el('div', { class: 'modif-corps' }, body));
}

function modPanel(n, one) {
  const cards = [], id = n.id, me = q => q.id === id;
  // Symbole : la copie suit son maître ; Valider la détache en objets normaux
  if (one && n.type === 'symbol') cards.push(modCard(`${id}:sym`, `Symbole « ${symDef(n.ref)?.name || '?'} »`, 'symbol', {
    remove: detachSymbol, apply: detachSymbol,
  }, symbolBody(n), symDef(n.ref) && el('button', { type: 'button', class: 'btn', style: 'margin-top:6px', title: 'Les autres copies deviennent des groupes', onclick: () => { deleteSymbol(n.ref); commit('Supprimer un symbole'); toast('Symbole supprimé. Ses copies sont devenues des groupes.'); } }, 'Supprimer le symbole')));
  // Effets de tracé
  if (one && VEC(n)) (n.lpe || []).forEach((e, i) => {
    const d = LPE[e.type]; if (!d) return; const L = n.lpe, ch = (label, fn) => edit(label, q => { q.lpe = clone(q.lpe || []); fn(q.lpe); }, me), set = o => ch(d.name, l => Object.assign(l[i], o));
    cards.push(modCard(`${id}:lpe:${i}`, d.name, e.type, {
      off: e.on === false, eye: () => ch('Afficher un modificateur', l => { l[i].on = l[i].on === false; }),
      up: i > 0 && (() => ch('Ordre des modificateurs', l => l.splice(i - 1, 0, l.splice(i, 1)[0]))), down: i < L.length - 1 && (() => ch('Ordre des modificateurs', l => l.splice(i + 1, 0, l.splice(i, 1)[0]))),
      dup: () => ch('Dupliquer : ' + d.name, l => l.splice(i + 1, 0, clone(l[i]))), remove: () => ch('Retirer : ' + d.name, l => l.splice(i, 1)),
      apply: () => lpeApplyOne(id, i),
    }, el('div', { class: 'grille' }, d.ui(e, set, n))));
  });
  // Contraintes
  if (one && n.type === 'path' && (n.cons?.length || n.consMod)) cards.push(modCard(`${id}:cons`, 'Contraintes', 'cons', {
    remove: () => edit('Retirer : Contraintes', q => { delete q.cons; delete q.consMod; }, me),
    apply: () => edit('Valider : Contraintes', q => { delete q.cons; delete q.consMod; }, me), applyOff: !n.cons?.length && 'Aucune contrainte à valider',
  }, consBody(n)));
  // Aspect
  if (aspOn(n)) {
    const k = n.aspKeep, op = k ? k.opacity : n.opacity, bl = k ? k.blend : n.blend, bake = sels().every(q => (q.fills || q.strokes) && (q.aspKeep?.blend ?? q.blend ?? 'normal') === 'normal');
    const where = n.aspLin ? 'lin' : n.aspEdge > 0 ? 'bord' : '';
    const setA = (label, fn) => edit(label, q => { const t = q.aspKeep || q; fn(t); });
    cards.push(modCard(`${id}:asp`, 'Aspect', 'asp', {
      off: !!k, eye: () => edit('Afficher un modificateur', q => { if (q.aspKeep) { q.opacity = q.aspKeep.opacity; q.blend = q.aspKeep.blend; delete q.aspKeep; } else if (aspOn(q)) { q.aspKeep = { opacity: q.opacity, blend: q.blend || 'normal' }; q.opacity = 1; q.blend = 'normal'; } }),
      remove: () => edit('Retirer : Aspect', q => { q.opacity = 1; q.blend = 'normal'; delete q.asp; delete q.aspKeep; delete q.aspEdge; delete q.aspLin; delete q.aspEdgeStyle; delete q.aspEdgeTint; }),
      apply: () => edit('Valider : Aspect', q => { const o = q.aspKeep ? 1 : q.opacity; [...(q.fills || []), ...(q.strokes || [])].forEach(p => { p.opacity = (p.opacity ?? 1) * o; }); q.opacity = 1; q.blend = 'normal'; delete q.asp; delete q.aspKeep; }),
      applyOff: sels().some(q => q.aspEdge > 0 || q.aspLin) ? 'Valider l’aspect ne marche pas avec « Depuis le bord » ni « Le long de l’objet »' : !bake && 'Valider l’aspect ne marche que sur des formes et tracés en mode de fusion normal',
    }, el('div', { class: 'grille' }, slider('Opacité', Math.round(op * 100), v => setA('Opacité', t => { t.opacity = v / 100; }), { unit: ' %' }), n.type !== 'adjust' && el('div', { class: 'large' }, pick('Mode de fusion', bl || 'normal', BLENDS, v => setA('Mode de fusion', t => { t.blend = v; }))),
      n.type !== 'adjust' && el('div', { class: 'large' }, pick('Où agit l’effet', where, [['', 'Sur tout l’objet'], ['bord', 'Depuis le bord'], ['lin', 'Le long de l’objet (dégradé)']], v => edit('Où agit l’effet', q => {
        if (v === 'lin') { q.aspLin ||= { a: 0, s: 0, e: 100 }; delete q.aspEdge; const t = q.aspKeep || q; if (t.opacity >= 1 && !q.aspEdgeStyle) t.opacity = 0; } // sans ça on ne verrait rien : le bout s'efface
        else if (v === 'bord') { delete q.aspLin; q.aspEdge ||= 20; } else { delete q.aspLin; delete q.aspEdge; } }))),
      n.type !== 'adjust' && n.aspLin && el('div', { class: 'large grille' }, num('Angle', n.aspLin.a || 0, v => edit('Sens du dégradé', q => { if (q.aspLin) q.aspLin.a = v; }), { min: -360, max: 360, unit: '°', key: 'asla', title: '0° : de gauche à droite ; 90° : de haut en bas ; 180° : de droite à gauche' }),
        num('Début', n.aspLin.s ?? 0, v => edit('Début du dégradé', q => { if (q.aspLin) q.aspLin.s = clamp(v, -100, 200); }), { min: -100, max: 200, unit: ' %', key: 'asls', title: 'Où l’effet commence, sur la longueur de l’objet' }),
        num('Fin', n.aspLin.e ?? 100, v => edit('Fin du dégradé', q => { if (q.aspLin) q.aspLin.e = clamp(v, -100, 200); }), { min: -100, max: 200, unit: ' %', key: 'asle', title: 'Où l’effet est entier' })),
      n.type !== 'adjust' && where === 'bord' && el('div', { class: 'large' }, num('Distance du bord', n.aspEdge || 0, v => edit('Aspect sur le bord', q => { if (v > 0) q.aspEdge = v; else delete q.aspEdge; }), { min: 0, max: 2000, unit: ' px', key: 'aspe', title: 'Jusqu’où l’effet avance depuis le bord vers l’intérieur ; 0 : sur tout l’objet' })),
      n.type !== 'adjust' && where && el('div', { class: 'large' }, pick(where === 'lin' ? 'Style du dégradé' : 'Style du bord', n.aspEdgeStyle || '', [['', 'Fondu (opacité)'], ['fin', 'Traits de plus en plus fins'], ['court', 'Traits de plus en plus courts'], ['espace', 'Traits de plus en plus espacés']], v => edit('Style du bord', q => { if (v) q.aspEdgeStyle = v; else delete q.aspEdgeStyle; }))),
      n.type !== 'adjust' && where && n.aspEdgeStyle && el('label', { class: 'case large' }, el('input', { type: 'checkbox', checked: !!n.aspEdgeTint, onchange: e => edit('Dégradé de couleur', q => { if (e.target.checked) q.aspEdgeTint = { color: q.aspEdgeTint?.color || '#3A6FF0' }; else delete q.aspEdgeTint; }) }), where === 'lin' ? 'Dégradé de couleur vers la fin' : 'Dégradé de couleur vers le bord'),
      n.type !== 'adjust' && where && n.aspEdgeStyle && n.aspEdgeTint && el('div', { class: 'large peinture' }, chip({ type: 'solid', color: n.aspEdgeTint.color, opacity: 1 }, 'Couleur au bord', a => openPicker(a, { list: () => sels().map(q => q.aspEdgeTint).filter(q => q?.color), done: () => commit('Couleur au bord', 'aspc') })), el('span', { class: 'quoi' }, where === 'lin' ? 'Couleur à la fin' : 'Couleur au bord')))));
  }
  // Ombre portée et flou
  if (n.type !== 'adjust') n.fx.forEach((f, i) => {
    const e = k => v => edit('Effet', q => { if (q.fx[i]) q.fx[i][k] = v; }), name = MOD_FX[f.type] || 'Effet', F = n.fx;
    const mv = j => edit('Ordre des modificateurs', q => { if (q.fx[i] && q.fx[j]) [q.fx[i], q.fx[j]] = [q.fx[j], q.fx[i]]; });
    cards.push(modCard(`${id}:fx:${i}`, name, f.type, {
      off: f.on === false, eye: () => e('on')(f.on === false),
      up: i > 0 && (() => mv(i - 1)), down: i < F.length - 1 && (() => mv(i + 1)),
      dup: () => edit('Dupliquer : ' + name, q => { if (q.fx[i]) q.fx.splice(i + 1, 0, clone(q.fx[i])); }), remove: () => edit('Retirer : ' + name, q => q.fx.splice(i, 1)),
      apply: () => fxApply(i, f.type),
    }, f.type === 'grain' ? grainBody(n, f, i) : el('div', { class: 'grille' }, f.type === 'shadow' && el('div', { class: 'large peinture' }, chip({ type: 'solid', color: f.color, opacity: 1 }, 'Couleur de l’ombre', a => openPicker(a, { list: () => sels().map(q => q.fx[i]).filter(q => q?.color), done: () => commit('Couleur de l’ombre', 'fxc') })), el('span', { class: 'quoi' }, 'Couleur')),
      num('Flou', f.blur, e('blur'), { min: 0, max: 500, key: 'fb' + i }), f.type === 'shadow' && [num('Opacité', f.opacity * 100, v => e('opacity')(v / 100), { min: 0, max: 100, unit: ' %', key: 'fo' + i }), num('X', f.dx, e('dx'), { key: 'fx' + i }), num('Y', f.dy, e('dy'), { key: 'fy' + i })])));
  });
  const add = ev => modMenu(n, one, ev.currentTarget);
  // un menu déroulant ; seules les cartes des modificateurs choisis s'affichent dessous
  return bloc('Modificateurs', null, el('button', { type: 'button', class: 'btn deroulant', 'aria-haspopup': 'menu', onclick: add }, el('span', {}, 'Ajouter un modificateur'), icon('down')), cards.length ? el('div', { class: 'pile-modifs' }, cards) : null);
}

// Valider un effet de tracé : il s'applique sur le tracé d'origine (comme s'il était le premier de la pile)
function lpeApplyOne(id, i) {
  const q = nodeOf(id), all = q?.lpe, e = all?.[i]; if (!e) return;
  q.lpe = [{ ...e, on: true }]; const g = geom(q);
  if (q.type !== 'path') toPathNode(q); q.subs = g;
  q.lpe = all.filter((_, j) => j !== i); if (!q.lpe.length) delete q.lpe;
  commit('Valider : ' + (LPE[e.type]?.name || 'effet'));
}

// Image de l'objet seul, avec les effets donnés, sur sa boîte élargie de pad
function modRaster(n, fx, extra) {
  const keep = n.fx; n.fx = fx;
  try {
    const pad = Math.ceil(Math.max(2, extra, ...leaves([n]).flatMap(q => (q.strokes || []).map(s => strokeMax(s) * 2)), ...fx.map(f => 2 * (f.blur || 0) + 1.6 * (f.force || 0) + Math.abs(f.dx || 0) + Math.abs(f.dy || 0)))), b0 = bounds(n);
    const b = { x: Math.floor(b0.x - pad), y: Math.floor(b0.y - pad), w: Math.ceil(b0.w + 2 * pad), h: Math.ceil(b0.h + 2 * pad) }, k = Math.min(2, 4096 / Math.max(b.w, b.h)), c = document.createElement('canvas');
    c.width = Math.round(b.w * k); c.height = Math.round(b.h * k); drawDoc(c.getContext('2d'), [k, 0, 0, k, -b.x * k, -b.y * k], { bg: false, nodes: [n] });
    return { c, b, k };
  } finally { n.fx = keep; }
}
// Valider une ombre : elle devient un calque pixel sous l'objet. Valider un flou : l'objet devient un calque pixel flouté.
function fxApply(i, type) {
  const ns = sels().filter(q => q.fx?.[i]?.type === type); if (!ns.length) return;
  ns.forEach(n => {
    const f = n.fx[i], at = locate(n.id); if (!at) return;
    if (type === 'shadow') {
      const { c, b, k } = modRaster(n, [], 2 * f.blur + Math.abs(f.dx) + Math.abs(f.dy)), t = document.createElement('canvas'), s = document.createElement('canvas');
      t.width = s.width = c.width; t.height = s.height = c.height;
      const tc = t.getContext('2d'); tc.drawImage(c, 0, 0); tc.globalCompositeOperation = 'source-in'; tc.fillStyle = col(f.color); tc.fillRect(0, 0, t.width, t.height);
      const sc = s.getContext('2d'); sc.globalAlpha = f.opacity; sc.filter = `blur(${f.blur * k / 2}px)`; sc.drawImage(t, f.dx * k, f.dy * k);
      n.fx.splice(i, 1); at.list.splice(at.i, 0, mkPixel(addBitmap(s), b.w, b.h, mTrans(b.x, b.y), 'Ombre de ' + n.name));
    } else {
      const { c, b } = modRaster(n, [{ ...f, on: true }], 0), p = mkPixel(addBitmap(c), b.w, b.h, mTrans(b.x, b.y), n.name);
      p.opacity = n.opacity; p.blend = n.blend; p.fx = n.fx.filter((_, j) => j !== i); at.list.splice(at.i, 1, p); S.sel.delete(n.id); S.sel.add(p.id);
      if (type === 'grain') { const v = clone(n); v.fx = v.fx.filter((_, j) => j !== i); v.hidden = true; v.name = n.name + ' (vectoriel)'; at.list.splice(at.i, 0, v); } // l'original reste dessous, caché : on peut y revenir
    }
  });
  commit('Valider : ' + MOD_FX[type]);
  if (type === 'grain') toast('Rendu en pixels. L’original vectoriel reste caché juste dessous dans les calques (Alt+H pour le revoir).');
}
