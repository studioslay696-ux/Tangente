// Variantes de symboles (modèle « composant à variantes »).
//   symbole : { id, name, nodes, props?: [nom], vals?: { nom: valeur }, variants?: [{ id, vals, nodes }] }
//             nodes et vals décrivent la variante principale ; chaque variante a ses propres calques.
//   instance : var = id de la variante (absent = principale) ; over.h = calques masqués ou montrés
//   Un calque copié d'une variante à l'autre garde un lien (link) vers son original :
//   textes, couleurs et visibilité propres à une instance suivent quand elle change de variante.
'use strict';

const okey = q => q.link || q.id;
const varsOf = d => [{ id: null, vals: d.vals || {}, nodes: d.nodes }, ...(d.variants || [])];
const varOf = (d, vid) => vid && d.variants?.find(v => v.id === vid) || null;
const symAll = id => { const d = symDef(id); return d ? [symNodes(id), ...(d.variants || []).map(v => symNodes(id, v.id))].flat() : []; };
const valuesOf = (d, p) => [...new Set(varsOf(d).map(v => v.vals?.[p]).filter(x => x != null && x !== ''))];
const varLabel = (d, v) => (d.props || []).map(p => v.vals?.[p]).filter(Boolean).join(', ') || (v.id ? 'Variante' : 'Principale');
// La variante qui correspond le mieux, en respectant d'abord la propriété qu'on vient de changer
function bestVariant(d, want, first) {
  let best = null, bs = -1; for (const v of varsOf(d)) { const s = (d.props || []).reduce((a, p) => a + ((v.vals?.[p] ?? '') === (want[p] ?? '') ? (p === first ? 100 : 1) : 0), 0); if (s > bs) { bs = s; best = v; } } return best;
}
const uniqueVal = (d, p, base) => { const have = new Set(valuesOf(d, p)); if (!have.has(base)) return base; let i = 2; while (have.has(`${base} ${i}`)) i++; return `${base} ${i}`; };

// ---------- Pendant la modification d'un maître ----------
const editedSym = () => doc.edit?.kind === 'symbol' ? symDef(doc.edit.id) : null;
const editedVals = d => (doc.edit.vid ? varOf(d, doc.edit.vid)?.vals : d.vals) || {};
function addVariant() {
  const d = editedSym(); if (!d) return; if (!d.props?.length) { d.props = ['Variante']; d.vals = { Variante: 'Principale' }; }
  const nodes = clone(doc.nodes); eachNode(q => { q.link = okey(q); }, nodes); freshAll(nodes);
  const vals = { ...editedVals(d) }; vals[d.props[0]] = uniqueVal(d, d.props[0], 'Variante'); const v = { id: uid(), vals, nodes };
  (d.variants ||= []).push(v); enterEdit('symbol', d.id, v.id); toast('Nouvelle variante. Elle part d’une copie de la précédente.');
}
function removeVariant() {
  const d = editedSym(), vid = doc.edit?.vid; if (!d || !vid) return; putBack(); d.variants = d.variants.filter(v => v.id !== vid);
  allLists(doc).forEach(l => eachNode(n => { if (n.type === 'symbol' && n.ref === d.id && n.var === vid) delete n.var; }, l)); enterEdit('symbol', d.id, null); toast('Variante supprimée. Ses copies montrent la variante principale.');
}
function setProp(fn, label) { const d = editedSym(); if (!d) return; fn(d); commit(label, 'vp' + label); }
function variantEditor(d) {
  const E = doc.edit, vals = editedVals(d), props = d.props || [], vs = varsOf(d), add = el('input', { class: 'texte', placeholder: 'Nouvelle propriété, ex. Taille', 'aria-label': 'Nouvelle propriété' });
  const addProp = () => { const name = add.value.trim(); if (!name) return; if (props.includes(name)) return toast('Cette propriété existe déjà'); setProp(q => { q.props = [...(q.props || []), name]; varsOf(q).forEach(v => { const o = v.id ? v : q; o.vals = { ...o.vals, [name]: 'Défaut' }; }); }, 'Ajouter une propriété'); };
  add.addEventListener('keydown', e => { if (e.key === 'Enter') addProp(); });
  return el('div', { class: 'variantes' },
    vs.length > 1 && el('div', { class: 'large' }, el('span', { class: 'vide' }, 'Variante modifiée'), pick('Variante modifiée', E.vid || '', vs.map(v => [v.id || '', varLabel(d, v)]), id => enterEdit('symbol', d.id, id || null))),
    props.map(p => { const list = 'vl' + p.replace(/\W/g, '') + d.id; return el('div', { class: 'propriete' },
      el('input', { class: 'texte', value: p, 'aria-label': `Nom de la propriété ${p}`, onchange: e => { const nw = e.target.value.trim(); if (!nw || nw === p || props.includes(nw)) { e.target.value = p; return; } setProp(q => { q.props = q.props.map(x => x === p ? nw : x); varsOf(q).forEach(v => { const o = v.id ? v : q; o.vals = Object.fromEntries(Object.entries(o.vals || {}).map(([k, x]) => [k === p ? nw : k, x])); }); }, 'Renommer une propriété'); } }),
      el('input', { class: 'texte', value: vals[p] ?? '', list, 'aria-label': `Valeur de ${p} pour cette variante`, onchange: e => { const x = e.target.value.trim() || 'Défaut'; setProp(q => { const o = E.vid ? varOf(q, E.vid) : q; o.vals = { ...o.vals, [p]: x }; }, 'Valeur de propriété'); } }),
      el('datalist', { id: list }, valuesOf(d, p).map(x => el('option', { value: x }))),
      ib('minus', `Retirer la propriété ${p}`, () => setProp(q => { q.props = q.props.filter(x => x !== p); varsOf(q).forEach(v => { const o = v.id ? v : q; if (o.vals) delete o.vals[p]; }); }, 'Retirer une propriété'))); }),
    el('div', { class: 'propriete' }, add, ib('plus', 'Ajouter la propriété', addProp)),
    el('div', { class: 'grille' }, el('button', { class: 'btn' + (E.vid ? '' : ' large'), onclick: addVariant }, 'Nouvelle variante'), E.vid ? el('button', { class: 'btn', onclick: removeVariant }, 'Supprimer') : null));
}

// ---------- Sur une instance ----------
function instanceVariants(n, set) {
  const d = symDef(n.ref), props = d.props || [], cur = varOf(d, n.var), vals = (cur ? cur.vals : d.vals) || {}, out = [];
  if (props.length && d.variants?.length) out.push(...props.map(p => el('div', { class: 'large' }, el('span', { class: 'vide' }, p), pick(p, vals[p] ?? '', valuesOf(d, p).map(x => [x, x]), x => edit('Changer de variante', q => { const v = bestVariant(d, { ...vals, [p]: x }, p); if (v.id) q.var = v.id; else delete q.var; }, q => q.id === n.id)))));
  const top = symNodes(n.ref, n.var), o = n.over || {};
  if (top.length > 1) out.push(el('div', { class: 'large calques-instance' }, el('p', { class: 'vide' }, 'Calques de cette copie'), [...top].reverse().map(q => { const k = okey(q), shown = o.h?.[k] !== undefined ? !o.h[k] : !q.hidden; return el('label', { class: 'case' }, el('input', { type: 'checkbox', checked: shown, onchange: e => set('h', z => { if (e.target.checked === !q.hidden) delete z[k]; else z[k] = !e.target.checked; }) }), q.name); })));
  return out;
}
