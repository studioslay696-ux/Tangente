// Vérifications automatiques du déplacement à l'outil Sélection. Se lancent avec ?tests à la fin de l'adresse.
// Le document ouvert est mis de côté puis rendu tel quel ; rien n'est enregistré pendant les tests.
'use strict';
(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  await wait(600);
  const keep = { hist: clone(histData()), last: { ...lastCommit }, view: { ...S.view }, saveSoon: globalThis.saveSoon, saveNow: globalThis.saveNow }; // vraie copie : les tests ajoutent des états
  globalThis.saveSoon = () => {}; globalThis.saveNow = async () => {};
  if (globalThis.planche && document.body.classList.contains('mode-planche')) await planche.setMode(false);
  const results = [];
  const fire = (t, p) => { const s = toScr(p), r = dessus.getBoundingClientRect(); dessus.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: r.left + s.x, clientY: r.top + s.y, pointerId: 1, button: 0, buttons: t === 'pointerup' ? 0 : 1, isPrimary: true })); };
  const geo = () => JSON.stringify(doc.nodes.map(n => [n.m, n.subs, n.children && JSON.stringify(n.children)]));
  const wave = y => P(0, y + 100, 'a', 0, 0, 330, -170);
  const waveEnd = y => P(1000, y, 'a', -330, 170, 0, 0);
  const line = (y, extra = {}) => ({ ...mkPath([{ closed: false, pts: [wave(y), waveEnd(y)] }], [], [{ ...newStroke(), width: 34, cap: 'round' }]), ...extra });
  async function check(name, build, at) {
    doc.nodes = []; doc.boards = [{ id: 't', name: 'Test', x: -100, y: -100, w: 1300, h: 1200, bg: '#FFFFFF' }];
    const sel = build(); S.sel = new Set(sel); S.scope = null; setTool('select'); fitAll(); refresh();
    await wait(400); // pas de double-clic entre deux essais
    const g0 = geo(), p = at; fire('pointerdown', p); fire('pointermove', { x: p.x + 20, y: p.y + 30 }); fire('pointermove', { x: p.x + 40, y: p.y + 60 }); fire('pointerup', { x: p.x + 40, y: p.y + 60 });
    results.push([name, geo() !== g0]);
  }
  const copies = n => { n.lpe = [{ type: 'copies', on: true, ...clone(LPE.copies.d), count: 4, angle: 0, dy: 227, dx: 0 }]; return n; };
  await check('Ligne seule, sur le trait', () => [addNode(line(0)).id], { x: 500, y: 50 });
  await check('Ligne et ses copies, dans le vide du cadre', () => [addNode(copies(line(0))).id], { x: 500, y: 330 });
  await check('Ligne et ses copies, sur le bord du cadre', () => { const n = addNode(copies(line(0))); return [n.id]; }, { x: 0, y: 400 });
  await check('Tracé à 4 sous-tracés, dans le vide', () => [addNode(mkPath([0, 1, 2, 3].map(i => ({ closed: false, pts: [wave(i * 227), waveEnd(i * 227)] })), [], [{ ...newStroke(), width: 34 }])).id], { x: 500, y: 330 });
  await check('Quatre lignes choisies, dans le vide', () => [0, 1, 2, 3].map(i => addNode(line(i * 227)).id), { x: 500, y: 330 });
  await check('Groupe, dans le vide', () => { const g = addNode(mkGroup([0, 1, 2, 3].map(i => line(i * 227)), 'G')); return [g.id]; }, { x: 500, y: 330 });
  await check('Rectangle tourné, dans son cadre', () => { const r = addNode({ ...mkPath([{ closed: true, pts: [P(0, 0), P(600, 0), P(600, 300), P(0, 300)] }], [], [newStroke()]) }); transform(r, mRot(30, { x: 300, y: 150 })); return [r.id]; }, { x: 300, y: 150 });
  // remise en place du document
  hist = keep.hist; await goTo(hist.cur); lastCommit = keep.last; S.view = keep.view; S.sel = new Set(); globalThis.saveSoon = keep.saveSoon; globalThis.saveNow = keep.saveNow; refresh();
  const bad = results.filter(r => !r[1]);
  console.table(results.map(([n, ok]) => ({ test: n, resultat: ok ? 'déplacé' : 'BLOQUÉ' })));
  toast(bad.length ? `Tests : ${bad.length} échec(s) — ${bad.map(r => r[0]).join(', ')}` : `Tests : ${results.length} déplacements, tous bons`);
  globalThis.testResults = results;
})();
