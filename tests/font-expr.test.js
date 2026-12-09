// Font variabili ed Espressioni con l'After Effects finto: le funzioni vere, nella sequenza del pannello.
const makeAE = require('./support/fakeae.js');

const AXES = [
  { tag: 'wght', name: 'Weight', minValue: 100, maxValue: 1000, defaultValue: 400 },
  { tag: 'wdth', name: 'Width', minValue: 25, maxValue: 151, defaultValue: 100 },
];

function setup() {
  const ae = makeAE();
  const { ctx, makeComp, makeLayer, project } = ae;
  const comp = makeComp('Main'); project.activeItem = comp;
  const L = makeLayer(comp, 'Titolo', 'text'); comp._layers.push(L); L.selected = true;
  const T = L.property('ADBE Text Properties');
  T.property('ADBE Text Document').value = { text: 'Nuova collezione', font: 'RobotoFlex-Regular', fontObject: { familyName: 'Roboto Flex', designAxesData: AXES } };
  // Come After Effects: addVariableFontAxis aggiunge all'animatore la proprieta' dell'asse.
  const AG = T.property('ADBE Text Animators');
  const orig = AG.addProperty.bind(AG);
  AG.addProperty = (mn) => {
    const a = orig(mn);
    // Come After Effects: l'animatore ha gia' tutte le proprieta', con otto posti vuoti per gli assi.
    // addVariableFontAxis riempie il primo posto libero e lo chiama "Font Axis <nome>".
    const g = a.property('ADBE Text Animator Properties');
    ['ADBE Text Position 3D', 'ADBE Text Opacity', 'ADBE Text Blur'].forEach((mn) => g.addProperty(mn));
    for (let i = 1; i <= 8; i++) { const k = g.addProperty('ADBE Text VF Axis ' + i); k.name = ''; }
    g.addVariableFontAxis = (tag) => { const k = g._kids.find((x) => x.matchName.startsWith('ADBE Text VF Axis') && !x.name); k.name = 'Font Axis ' + AXES.find((x) => x.tag === tag).name; k.value = 0; };
    return a;
  };
  const U = ctx.app._undo;
  const call = (fn, ...a) => { const r = JSON.parse(ctx[fn](...a)); ctx.mt_flushUndo(); assert(r.ok, fn + ': ' + r.error); assert(U.depth === 0 && !U.errors.length, fn + ': gruppi di annullamento ' + U.errors.join(', ')); return r; };
  return { ...ae, comp, L, T, AG, call };
}

test('Font: legge gli assi, imposta un valore, crea e toglie un keyframe', () => {
  const { ctx, comp, AG, call } = setup();
  let st = ctx.mt_fontState(comp);
  assert(st.font === 'Roboto Flex', 'nome del font');
  assert(st.axes.length === 2 && st.axes[0].value === 400 && !st.axes[0].anim, 'assi al default');
  call('inflect_fontSet', 'wght', 820);
  st = ctx.mt_fontState(comp);
  assert(st.axes[0].value === 820, 'valore scritto: ' + st.axes[0].value);
  assert(AG.numProperties === 1 && AG.property(1).name === 'Motion Tools · Assi (wght)', 'un solo animatore');
  call('inflect_fontSet', 'wdth', 120);
  st = ctx.mt_fontState(comp);
  assert(st.axes[1].value === 120 && st.axes[0].value === 820, 'due assi, ognuno al suo posto');
  assert(AG.property(1).name === 'Motion Tools \u00b7 Assi (wght, wdth)', 'tag nel nome: ' + AG.property(1).name);
  call('inflect_fontSet', 'wght', 5000);
  assert(ctx.mt_fontState(comp).axes[0].value === 1000, 'valore dentro il massimo');
  call('inflect_fontKey', 'wght');
  st = ctx.mt_fontState(comp);
  assert(st.axes[0].anim && st.axes[0].at, 'keyframe al tempo corrente');
  comp.time = 2;
  call('inflect_fontSet', 'wght', 300);
  st = ctx.mt_fontState(comp);
  assert(st.axes[0].at && st.axes[0].value === 300, 'con keyframe, il valore crea un keyframe nuovo');
  call('inflect_fontKey', 'wght');
  assert(!ctx.mt_fontState(comp).axes[0].at, 'keyframe tolto');
});

test('Font: onda su piu\' assi, da sinistra, al centro, avanti e indietro, e tolta', () => {
  const { ctx, comp, L, call } = setup();
  comp.time = 1;
  call('inflect_fontWave', JSON.stringify({ values: { wght: 900, wdth: 130 }, width: 4, dur: 1, origin: 'left', loop: 'once' }));
  let w = ctx.mt_fontState(comp).wave;
  assert(w && w.values.wght === 900 && w.values.wdth === 130 && w.width === 4 && w.dur === 1 && w.origin === 'left' && w.loop === 'once', 'onda riletta: ' + JSON.stringify(w));
  const off = ctx.mt_fvSelectors(ctx.mt_fvFindAnimator(L, 'Motion Tools \u00b7 Onda')).property(1).property('ADBE Text Index Offset');
  assert(off.keyTime(1) === 1 && off.keyValue(1) === -4 && off.keyValue(2) === 15, 'offset da -4 a 15 lettere');
  call('inflect_fontWave', JSON.stringify({ values: { wght: 700 }, valuesOnly: true }));
  w = ctx.mt_fontState(comp).wave;
  assert(w.values.wght === 700 && w.dur === 1, 'solo i valori: ' + JSON.stringify(w));
  comp.time = 3;
  call('inflect_fontWave', JSON.stringify({ values: { wght: 700 }, width: 3, dur: 2, origin: 'center', loop: 'pingpong' }));
  w = ctx.mt_fontState(comp).wave;
  assert(w.origin === 'center' && w.loop === 'pingpong' && w.width === 3 && w.dur === 2, 'onda rifatta: ' + JSON.stringify(w));
  const an = ctx.mt_fvFindAnimator(L, 'Motion Tools \u00b7 Onda');
  const o1 = ctx.mt_fvSelectors(an).property(1).property('ADBE Text Index Offset');
  assert(o1.keyTime(1) === 1 && /pingpong/.test(o1.expression), 'stesso tempo, loopOut pingpong');
  call('inflect_fontWave', JSON.stringify({ values: { wght: 700 }, width: 3, dur: 2, origin: 'right', loop: 'loop' }));
  w = ctx.mt_fontState(comp).wave;
  assert(w.origin === 'right' && w.loop === 'loop', 'da destra in loop');
  call('inflect_fontWaveOff');
  assert(ctx.mt_fontState(comp).wave === null, 'onda tolta');
});

test('Font: font non variabile e After Effects senza assi', () => {
  const { ctx, comp, T } = setup();
  T.property('ADBE Text Document').value = { text: 'Ciao', fontObject: { familyName: 'Manrope', designAxesData: [] } };
  let st = ctx.mt_fontState(comp);
  assert(st.axes.length === 0 && !st.unsupported, 'nessun asse');
  T.property('ADBE Text Document').value = { text: 'Ciao', font: 'Manrope' };
  st = ctx.mt_fontState(comp);
  assert(st.unsupported, 'versione senza fontObject');
  const r = JSON.parse(ctx.inflect_fontSet('wght', 500)); ctx.mt_flushUndo();
  assert(!r.ok, 'niente da impostare');
});

// Proprieta' con il layer come proprietario, come in After Effects.
function realTree(L) {
  const fix = (g, depth, owner) => {
    g.propertyDepth = depth;
    if (g._kids.length) g.propertyType = 6214;
    g.propertyGroup = (n) => { let q = g; for (let i = 0; i < (n || 1); i++) q = q === L ? L : (q._parentRef || L); return q; };
    for (const k of g._kids) { k._parentRef = g; fix(k, depth + 1, owner); }
  };
  for (const k of L._root._kids) { k._parentRef = L; fix(k, 1, L); }
  L.propertyDepth = 0;
  Object.defineProperty(L, 'numProperties', { get: () => L._root._kids.length, configurable: true });
  const origProp = L.property.bind(L);
  L.property = (x) => typeof x === 'number' ? L._root._kids[x - 1] : origProp(x);
}

test('Espressioni: leggi dalla proprieta\', applica con i controlli, cambia un valore, togli', () => {
  const { ctx, comp, makeLayer, call } = setup();
  const B = makeLayer(comp, 'Palla', 'shape'); comp._layers.push(B); B.selected = true;
  const rotA = comp._layers[0].property('ADBE Transform Group').property('ADBE Rotate Z');
  const rotB = B.property('ADBE Transform Group').property('ADBE Rotate Z');
  comp._layers.forEach((x) => { x.property('ADBE Effect Parade'); realTree(x); });
  rotA.expression = 'wiggle(2, 30)';
  let selected = [rotA];
  Object.defineProperty(comp, 'selectedProperties', { get: () => selected, configurable: true });
  let st = ctx.mt_exprState(comp);
  assert(st.capture && st.capture.code === 'wiggle(2, 30)' && st.capture.prop === 'ADBE Rotate Z', 'espressione da salvare: ' + JSON.stringify(st.capture));
  assert(st.capture.path.join('/') === 'ADBE Transform Group/ADBE Rotate Z', 'percorso: ' + st.capture.path);
  selected = [];
  const mark = '// Motion Tools: {"id":"tremolio","v":{}}';
  const code = mark + '\nwiggle(effect("Tremolio · Frequenza")(1), 30)';
  const r = call('inflect_exprApply', JSON.stringify({ name: 'Tremolio', code, path: ['ADBE Transform Group', 'ADBE Rotate Z'], controls: [{ name: 'Tremolio · Frequenza', value: 3 }] }));
  assert(r.layers === 2, 'su due layer');
  const rotA2 = comp._layers[0].property('ADBE Transform Group').property('ADBE Rotate Z');
  assert(rotA2.expression === code && rotB.expression === code, 'espressione scritta');
  st = ctx.mt_exprState(comp);
  assert(st.marks.length === 2 && st.fx['Tremolio · Frequenza'] === 3, 'riconosciuta e letta: ' + JSON.stringify(st));
  call('inflect_exprSetValue', 'Tremolio · Frequenza', 5);
  assert(ctx.mt_exprState(comp).fx['Tremolio · Frequenza'] === 5, 'valore cambiato');
  call('inflect_exprRemove', 'tremolio', 'Tremolio · ');
  st = ctx.mt_exprState(comp);
  assert(!st.marks.length && !Object.keys(st.fx).length && rotB.expression === '', 'tolta con i controlli');
});

test('Espressioni: senza la proprieta\' giusta dice cosa fare', () => {
  const { ctx, comp, call } = setup();
  const r = JSON.parse(ctx.inflect_exprApply(JSON.stringify({ name: 'X', code: 'value', path: [], controls: [] }))); ctx.mt_flushUndo();
  assert(!r.ok && /Seleziona/.test(r.error), r.error);
  call('inflect_state', 'expr'); call('inflect_state', 'font');
});

test('Font: ritrova l\'asse aggiunto da una versione precedente (animatore senza tag nel nome)', () => {
  const { ctx, comp, AG, call } = setup();
  // Come sul layer di Vin dopo la 2.39.1: animatore col nome semplice, Width gia' nel primo posto.
  const a = AG.addProperty('ADBE Text Animator'); a.name = 'Motion Tools · Assi';
  a.property('ADBE Text Animator Properties').addVariableFontAxis('wdth');
  call('inflect_fontSet', 'wdth', 120);
  call('inflect_fontSet', 'wght', 700);
  const st = ctx.mt_fontState(comp);
  assert(st.axes[0].value === 700 && st.axes[1].value === 120, 'valori: ' + st.axes.map((x) => x.value));
  assert(AG.numProperties === 1, 'nessun animatore in piu\'');
});

test('Font: piu\' falloff sul testo, valori dentro il raggio, togli, spento', () => {
  const { ctx, comp, L, call } = setup();
  // Il Controllo livello vero segue il layer anche quando cambia indice; quello finto no:
  // i due falloff si creano prima di collegarli, cosi' gli indici non si spostano piu'.
  const r = call('inflect_fontFall', JSON.stringify({ on: true, add: 0, values: { wght: 900 } }));
  assert(r.created && r.index > 0, 'falloff creato');
  call('inflect_fontFall', JSON.stringify({ on: true, remove: r.index }));
  const f2 = JSON.parse(ctx.inflect_falloffCreate(1, 0)); ctx.mt_flushUndo();
  const ids = ctx.mt_fvFalloffs(comp).map((x) => x.index);
  r.index = ids[1]; const r2 = { index: ids[0] };
  call('inflect_fontFall', JSON.stringify({ on: true, add: r.index, values: { wght: 900 } }));
  let st = ctx.mt_fontState(comp);
  assert(st.fall && st.fall.list.length === 1 && st.fall.list[0].index === r.index && st.fall.values.wght === 900, 'falloff letto: ' + JSON.stringify(st.fall));
  const amt = () => ctx.mt_fvSelectors(ctx.mt_fvFindAnimator(L, 'Motion Tools \u00b7 Falloff')).property(1).property('ADBE Text Expressible Amount');
  assert(/Math\.max\(w, mtFall\(F, wp, k\)\)/.test(amt().expression) && /textIndex/.test(amt().expression), 'espressione con piu\' falloff');
  assert(!/sourceRectAtTime/.test(amt().expression) && /var r = \{ left: 0, top: 0, width: 200, height: 100 \}/.test(amt().expression), 'misura scritta come numeri: niente riferimento circolare');
  call('inflect_fontFall', JSON.stringify({ on: true, add: r2.index, values: { wght: 800, wdth: 130 } }));
  st = ctx.mt_fontState(comp);
  assert(st.fall.list.length === 2 && st.falloffs.length === 2, 'due falloff: ' + JSON.stringify(st.fall.list));
  assert(st.fall.values.wght === 800 && st.fall.values.wdth === 130, 'due assi: ' + JSON.stringify(st.fall.values));
  call('inflect_fontFall', JSON.stringify({ on: true, add: r.index }));
  assert(ctx.mt_fontState(comp).fall.list.length === 2, 'lo stesso falloff non si collega due volte');
  assert(ctx.mt_fvSelectors(ctx.mt_fvFindAnimator(L, 'Motion Tools \u00b7 Falloff')).numProperties === 1, 'un solo selettore');
  call('inflect_fontFall', JSON.stringify({ on: true, remove: r.index }));
  st = ctx.mt_fontState(comp);
  assert(st.fall.list.length === 1 && st.fall.list[0].index === r2.index, 'tolto il primo: ' + JSON.stringify(st.fall.list));
  call('inflect_fontFallSelect', r2.index);
  L.selected = true; comp.layer(r2.index).selected = false;
  call('inflect_fontFall', JSON.stringify({ on: false }));
  st = ctx.mt_fontState(comp);
  assert(st.fall === null && !ctx.mt_fvFallEffects(L).length, 'falloff tolto dal testo');
});


test('Font: se After Effects non prende il valore, il messaggio dice cosa ha letto', () => {
  const { ctx, comp, L, call } = setup();
  call('inflect_fontSet', 'wght', 500);
  const p = ctx.mt_fvAxisProp(ctx.mt_fvFindAnimator(L, 'Motion Tools · Assi'), { tag: 'wght', name: 'Weight' });
  p.setValue = function () { this.value = 100; };
  const r = call('inflect_fontSet', 'wght', 820);
  assert(/ho scritto 820/.test(r.warn) && /dice 100/.test(r.warn) && /Font Axis Weight/.test(r.warn), r.warn);
  const ok = (p.setValue = function (v) { this.value = v; }, call('inflect_fontSet', 'wght', 700));
  assert(!ok.warn, 'nessun avviso quando il valore torna');
});

test('Font: assi con altri nomi dei campi, o senza limiti (presi dalla proprieta\')', () => {
  const { ctx, comp, T, AG, call } = setup();
  // Come sul Mac di Vin: minValue e maxValue non ci sono.
  T.property('ADBE Text Document').value = { text: 'Ciao', fontObject: { familyName: 'Team Sans', designAxesData: [{ tag: 'wght', name: 'Weight', min: 10, max: 900, default: 400 }, { tag: 'wdth', name: 'Width' }] } };
  let st = ctx.mt_fontState(comp);
  assert(st.axes[0].min === 10 && st.axes[0].max === 900 && st.axes[0].def === 400, 'nomi diversi: ' + JSON.stringify(st.axes[0]));
  assert(st.axes[1].guess, 'senza limiti: provvisori');
  // La proprieta' vera ha i limiti del font: si usano appena esiste.
  const orig = AG.addProperty; AG.addProperty = (mn) => { const a = orig(mn); const g = a.property('ADBE Text Animator Properties'); const add = g.addVariableFontAxis; g.addVariableFontAxis = (tag) => { add(tag); g._kids.forEach((k) => { if (k.name === 'Font Axis Width') { k.hasMin = true; k.minValue = 10; k.hasMax = true; k.maxValue = 900; } }); }; return a; };
  const r = call('inflect_fontSet', 'wdth', 500);
  st = ctx.mt_fontState(comp);
  assert(st.axes[1].min === 10 && st.axes[1].max === 900 && !st.axes[1].guess && st.axes[1].value === 500 && !r.warn, 'limiti dalla proprieta\': ' + JSON.stringify(st.axes[1]) + ' ' + r.warn);
});

test('Font: con il falloff selezionato si lavora sui testi collegati, e si leggono i suoi parametri', () => {
  const { ctx, comp, L, call } = setup();
  const r = call('inflect_fontFall', JSON.stringify({ on: true, add: 0, values: { wght: 900 } }));
  // Selezionato solo il falloff.
  L.selected = false; const F = ctx.mt_fvFalloffs(comp)[0]; comp.layer(F.index).selected = true;
  // Il Controllo livello vero segue il layer; quello finto ha l'indice di quando e' stato creato.
  ctx.mt_fvFallEffects(L)[0].property(1).value = F.index;
  const st = ctx.mt_fontState(comp);
  assert(st.n === 1 && st.layer === 'Titolo' && st.via, 'testo dal falloff: ' + JSON.stringify([st.n, st.layer, st.via]));
  assert(st.fall.list[0]['Morbidezza'] !== undefined && st.fall.list[0]['Dimensione'], 'parametri del falloff: ' + JSON.stringify(st.fall.list[0]));
  call('inflect_fontSet', 'wght', 500);
  assert(ctx.mt_fontState(comp).axes[0].value === 500, 'modifica senza selezionare il testo');
  const s = JSON.parse(ctx.inflect_state('curve')); ctx.mt_flushUndo();
  assert(s.fallText === 1, 'lo stato dice che il falloff muove un testo');
});
