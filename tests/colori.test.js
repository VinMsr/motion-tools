// Colori del progetto con l'After Effects finto: lettura, colori uguali uniti, sostituzione anche nei keyframe.
const makeAE = require('./support/fakeae.js');

function tree(L) {
  const fix = (g, depth) => {
    g.propertyDepth = depth;
    if (g._kids.length) g.propertyType = 6214;
    g.propertyGroup = (n) => { let q = g; for (let i = 0; i < (n || 1); i++) q = q === L ? L : (q._parentRef || L); return q; };
    for (const k of g._kids) { k._parentRef = g; fix(k, depth + 1); }
  };
  for (const k of L._root._kids) { k._parentRef = L; fix(k, 1); }
  L.propertyDepth = 0;
  Object.defineProperty(L, 'numProperties', { get: () => L._root._kids.length, configurable: true });
  const orig = L.property.bind(L);
  L.property = (x) => typeof x === 'number' ? L._root._kids[x - 1] : orig(x);
}
const color = (p, v) => { p.propertyValueType = 6416; p.value = v; p.setValueAtKey = function (k, x) { this._keys[k - 1].v = x; }; return p; };

function setup() {
  const ae = makeAE();
  const { ctx, makeComp, makeLayer, project } = ae;
  const comp = makeComp('Hero'); project.activeItem = comp; comp.bgColor = [0, 0, 0];
  const blu = [10 / 255, 28 / 255, 61 / 255, 1], oro = [201 / 255, 164 / 255, 76 / 255, 1];
  // Forma con un riempimento blu.
  const S = makeLayer(comp, 'Barra', 'shape'); comp._layers.push(S);
  color(S.property('ADBE Root Vectors Group').property('ADBE Vector Group').property('ADBE Vectors Group').property('ADBE Vector Graphic - Fill').property('ADBE Vector Fill Color'), blu.slice());
  // Effetto con un colore animato: blu e poi oro.
  const E = makeLayer(comp, 'Logo', 'shape'); comp._layers.push(E);
  const fc = color(E.property('ADBE Effect Parade').addProperty('ADBE Fill').property('ADBE Fill-0002'), blu.slice());
  fc.setValueAtTime(0, blu.slice()); fc.setValueAtTime(1, oro.slice());
  // Testo blu.
  const T = makeLayer(comp, 'Titolo', 'text'); comp._layers.push(T);
  T.property('ADBE Text Properties').property('ADBE Text Document').value = { text: 'Ciao', fillColor: blu.slice(0, 3), applyFill: true, applyStroke: false, strokeColor: [1, 1, 1] };
  // Solido blu.
  const solid = { id: 77, name: 'Sfondo', mainSource: Object.assign(Object.create(ctx.SolidSource.prototype), { color: blu.slice(0, 3) }) };
  const B = makeLayer(comp, 'Sfondo', 'solid'); B.source = solid; comp._layers.push(B);
  comp._layers.forEach(tree);
  const U = ctx.app._undo;
  const call = (fn, ...a) => { const r = JSON.parse(ctx[fn](...a)); ctx.mt_flushUndo(); assert(r.ok, fn + ': ' + r.error); assert(U.depth === 0 && !U.errors.length, fn + ': gruppi ' + U.errors.join(', ')); return r; };
  return { ...ae, comp, S, E, T, B, fc, solid, call };
}

test('Colori: legge solidi, testi, forme, effetti e keyframe, uguali uniti', () => {
  const { call } = setup();
  const r = call('inflect_colorsRead', 'comp');
  const blu = r.colors.find((c) => c.hex === '#0A1C3D');
  assert(blu && blu.n === 4, 'blu in quattro punti: ' + JSON.stringify(r.colors.map((c) => [c.hex, c.n])));
  assert(blu.kinds.shape === 1 && blu.kinds.effect === 1 && blu.kinds.text === 1 && blu.kinds.solid === 1, 'tipi: ' + JSON.stringify(blu.kinds));
  assert(blu.anim, 'anche in keyframe');
  assert(r.colors.find((c) => c.hex === '#C9A44C'), 'oro dal keyframe');
  assert(r.colors.find((c) => c.hex === '#000000').kinds.comp === 1, 'sfondo della comp');
});

test('Colori: cambia un colore ovunque, i keyframe con altri colori restano', () => {
  const { ctx, comp, S, T, fc, solid, call } = setup();
  const r = call('inflect_colorsReplace', 'comp', '#0A1C3D', '#1A3F8F');
  assert(r.changed === 4 && !r.error, 'quattro punti: ' + JSON.stringify(r));
  const hex = (c) => ctx.mt_colHex(c);
  assert(hex(S.property('ADBE Root Vectors Group').property('ADBE Vector Group').property('ADBE Vectors Group').property('ADBE Vector Graphic - Fill').property('ADBE Vector Fill Color').value) === '#1A3F8F', 'forma');
  assert(hex(fc.keyValue(1)) === '#1A3F8F' && hex(fc.keyValue(2)) === '#C9A44C', 'keyframe: solo quello blu');
  assert(hex(T.property('ADBE Text Properties').property('ADBE Text Document').value.fillColor) === '#1A3F8F', 'testo');
  assert(hex(solid.mainSource.color) === '#1A3F8F', 'solido');
  const again = call('inflect_colorsRead', 'comp');
  assert(!again.colors.find((c) => c.hex === '#0A1C3D'), 'il blu vecchio non c\'e\' piu\'');
});

test('Colori: seleziona i layer che usano un colore', () => {
  const { comp, call } = setup();
  const r = call('inflect_colorsSelect', 'comp', '#0A1C3D');
  assert(r.layers === 4 && comp._layers.every((l) => l.selected), 'quattro layer selezionati');
  call('inflect_colorsSelect', 'comp', '#C9A44C');
  assert(comp._layers.filter((l) => l.selected).map((l) => l.name).join() === 'Logo', 'solo Logo');
});

test('Colori: ignora proprieta\' mai usate, effetti spenti, livelli guida e falloff', () => {
  const { ctx, comp, makeLayer, T, call } = setup();
  const rosso = [1, 0, 0, 1];
  // Animatore di testo con tutte le proprieta' pronte, come in After Effects: Fill Color mai toccato.
  const fill = color(T.property('ADBE Text Properties').property('ADBE Text Animators').addProperty('ADBE Text Animator').property('ADBE Text Animator Properties').property('ADBE Text Fill Color'), rosso.slice());
  fill.isModified = false;
  // Effetto spento.
  const X = makeLayer(comp, 'Spento', 'shape'); comp._layers.push(X);
  const fx = X.property('ADBE Effect Parade').addProperty('ADBE Fill'); fx.canSetEnabled = true; fx.enabled = false;
  color(fx.property('ADBE Fill-0002'), rosso.slice());
  // Livello guida e falloff.
  const G = makeLayer(comp, 'Guida', 'shape'); G.guideLayer = true; comp._layers.push(G);
  color(G.property('ADBE Root Vectors Group').property('ADBE Vector Group').property('ADBE Vectors Group').property('ADBE Vector Graphic - Stroke').property('ADBE Vector Stroke Color'), rosso.slice());
  [T, X, G].forEach((l) => { l._root._kids.forEach((k) => { delete k._parentRef; }); });
  const tree = (L) => { const fix = (g, d) => { g.propertyDepth = d; if (g._kids.length) g.propertyType = 6214; g.propertyGroup = (n) => { let q = g; for (let i = 0; i < (n || 1); i++) q = q === L ? L : (q._parentRef || L); return q; }; for (const k of g._kids) { k._parentRef = g; fix(k, d + 1); } }; for (const k of L._root._kids) { k._parentRef = L; fix(k, 1); } L.propertyDepth = 0; Object.defineProperty(L, 'numProperties', { get: () => L._root._kids.length, configurable: true }); const o = L.property.bind(L); L.property = (x) => typeof x === 'number' ? L._root._kids[x - 1] : o(x); };
  [X, G].forEach(tree);
  const fixT = (g, d) => { g.propertyDepth = d; if (g._kids.length) g.propertyType = 6214; g.propertyGroup = (n) => { let q = g; for (let i = 0; i < (n || 1); i++) q = q === T ? T : (q._parentRef || T); return q; }; for (const k of g._kids) { k._parentRef = g; fixT(k, d + 1); } };
  for (const k of T._root._kids) { k._parentRef = T; fixT(k, 1); }
  const r = call('inflect_colorsRead', 'comp');
  assert(!r.colors.find((c) => c.hex === '#FF0000'), 'nessun rosso fantasma: ' + JSON.stringify(r.colors.map((c) => [c.hex, c.kinds])));
  fill.isModified = true;
  assert(call('inflect_colorsRead', 'comp').colors.find((c) => c.hex === '#FF0000'), 'il colore dell\'animatore conta quando e\' usato');
});
