/* ------------------------------------------------------ font variabili -- */
/*
 * Gli assi si leggono da TextDocument.fontObject.designAxesData (nome, tag, minimo, massimo, default)
 * e si animano con un animatore di testo: AnimatorProperties.addVariableFontAxis(tag) crea la proprieta'
 * dell'asse, con i keyframe come qualsiasi altra. Il pannello usa due animatori con un nome fisso:
 *   "Motion Tools · Assi"  i valori degli slider, su tutto il testo (nessun selettore)
 *   "Motion Tools · Onda"  un asse che passa sulle lettere, mosso dall'Offset del selettore di intervallo
 * Dopo ogni addProperty le proprieta' lette prima possono non valere piu': si rileggono sempre.
 */

var MT_FV_AXES = "Motion Tools · Assi";
var MT_FV_WAVE = "Motion Tools · Onda";

function mt_fvTextLayers(comp) {
    var out = [], sel = comp ? comp.selectedLayers : [];
    for (var i = 0; i < sel.length; i++) if (sel[i] instanceof TextLayer) out.push(sel[i]);
    return out;
}

function mt_fvDoc(layer) {
    try { return layer.property("ADBE Text Properties").property("ADBE Text Document").value; } catch (e) { return null; }
}

/* Assi del font del layer: null se After Effects non li espone, [] se il font non e' variabile. */
function mt_fvAxes(layer) {
    var td = mt_fvDoc(layer);
    if (!td) return null;
    var fo = null;
    try { fo = td.fontObject; } catch (e) { fo = null; }
    if (fo === undefined || fo === null) return null;
    var data = null;
    try { data = fo.designAxesData; } catch (e2) { data = null; }
    var out = [];
    if (!data) return out;
    for (var i = 0; i < data.length; i++) {
        var a = data[i];
        out.push({ tag: String(a.tag).replace(/^\s+|\s+$/g, ""), name: String(a.name || a.tag), min: Number(a.minValue), max: Number(a.maxValue), def: Number(a.defaultValue) });
    }
    return out;
}

function mt_fvFontName(layer) {
    var td = mt_fvDoc(layer);
    if (!td) return "";
    try { if (td.fontObject && td.fontObject.familyName) return String(td.fontObject.familyName); } catch (e) {}
    try { if (td.fontFamily) return String(td.fontFamily); } catch (e2) {}
    try { return String(td.font); } catch (e3) { return ""; }
}

function mt_fvAnimators(layer) {
    try { return layer.property("ADBE Text Properties").property("ADBE Text Animators"); } catch (e) { return null; }
}

/*
 * Gli animatori si chiamano "Motion Tools · Assi (wght, wdth)": tra parentesi ci sono i tag nell'ordine
 * in cui sono state aggiunte le proprieta' degli assi. Cosi' la proprieta' giusta si trova per posizione,
 * qualunque nome le dia After Effects (dipende dalla lingua e dal font).
 */
function mt_fvFindAnimator(layer, name) {
    var g = mt_fvAnimators(layer);
    if (!g) return null;
    for (var i = 1; i <= g.numProperties; i++) {
        var n = String(g.property(i).name);
        if (n === name || n.indexOf(name + " (") === 0) return g.property(i);
    }
    return null;
}

function mt_fvGetAnimator(layer, name) {
    var a = mt_fvFindAnimator(layer, name);
    if (a) return a;
    var g = mt_fvAnimators(layer);
    a = g.addProperty("ADBE Text Animator");
    a.name = name;
    return mt_fvFindAnimator(layer, name);
}

function mt_fvTags(animator) {
    var m = /\(([^)]*)\)\s*$/.exec(String(animator.name));
    if (!m) return [];
    var parts = m[1].split(","), out = [];
    for (var i = 0; i < parts.length; i++) out.push(parts[i].replace(/^\s+|\s+$/g, ""));
    return out;
}

function mt_fvBaseName(animator) {
    return String(animator.name).replace(/\s*\([^)]*\)\s*$/, "");
}

/* La proprieta' dell'asse dentro un animatore: per posizione (dai tag nel nome), poi per nome o matchName. */
function mt_fvAxisProp(animator, axis) {
    if (!animator) return null;
    var g = animator.property("ADBE Text Animator Properties");
    if (!g) return null;
    var tags = mt_fvTags(animator);
    for (var t = 0; t < tags.length; t++) if (tags[t] === axis.tag && t + 1 <= g.numProperties) return g.property(t + 1);
    var tag = String(axis.tag).toLowerCase(), nm = String(axis.name).toLowerCase();
    for (var i = 1; i <= g.numProperties; i++) {
        var p = g.property(i), pn = String(p.name).toLowerCase();
        if (pn === nm || pn === tag || pn.indexOf("(" + tag + ")") >= 0) return p;
    }
    return null;
}

/* Elenco delle proprieta' di un animatore, per i messaggi d'errore: aiuta a capire cosa ha creato After Effects. */
function mt_fvDescribe(animator) {
    var out = [];
    try {
        var g = animator.property("ADBE Text Animator Properties");
        for (var i = 1; i <= g.numProperties; i++) out.push(g.property(i).name + " [" + g.property(i).matchName + "]");
    } catch (e) {}
    return out.length ? out.join(", ") : "nessuna";
}

function mt_fvGetAxisProp(layer, animName, axis) {
    var an = mt_fvGetAnimator(layer, animName);
    var p = mt_fvAxisProp(an, axis);
    if (p) return p;
    var g = an.property("ADBE Text Animator Properties");
    var before = g.numProperties;
    var tags = mt_fvTags(an);
    while (tags.length < before) tags.push("-");
    tags.length = before;
    g.addVariableFontAxis(axis.tag);
    an = mt_fvFindAnimator(layer, animName);
    g = an.property("ADBE Text Animator Properties");
    if (g.numProperties !== before + 1) throw new Error("After Effects non ha aggiunto l'asse " + axis.tag + " all'animatore. Propriet\u00e0 nell'animatore: " + mt_fvDescribe(an));
    tags.push(axis.tag);
    an.name = mt_fvBaseName(an) + " (" + tags.join(", ") + ")";
    an = mt_fvFindAnimator(layer, animName);
    return an.property("ADBE Text Animator Properties").property(before + 1);
}

function mt_fvKeyAt(p, t, fd) {
    if (!p || p.numKeys < 1) return 0;
    var k = p.nearestKeyIndex(t);
    return Math.abs(p.keyTime(k) - t) < fd / 2 ? k : 0;
}

function mt_fvAxisFind(axes, tag) {
    var t = String(tag).replace(/^\s+|\s+$/g, "").toLowerCase();
    for (var i = 0; i < axes.length; i++) if (axes[i].tag.toLowerCase() === t) return axes[i];
    return null;
}

/* Messaggio quando nessun layer ha l'asse: dice quali assi ha letto, per capire subito cosa non torna. */
function mt_fvMissing(L, tag) {
    var lay = L[0], axes = mt_fvAxes(lay), tags = [];
    if (axes) for (var i = 0; i < axes.length; i++) tags.push(axes[i].tag);
    return "Il font di " + lay.name + " (" + mt_fvFontName(lay) + ") non ha l'asse " + tag + ". Assi letti: " + (tags.length ? tags.join(", ") : "nessuno") + ".";
}

/* Stato per la scheda Font: assi del primo layer di testo selezionato, valori al tempo corrente, onda. */
function mt_fontState(comp) {
    var L = mt_fvTextLayers(comp);
    var o = { n: L.length, layer: L.length ? L[0].name : "", font: "", axes: null, wave: null };
    if (!L.length) return o;
    var lay = L[0];
    o.font = mt_fvFontName(lay);
    var axes = mt_fvAxes(lay);
    if (axes === null) { o.unsupported = true; return o; }
    // Con piu' layer si mostrano solo gli assi che hanno tutti i loro font.
    for (var l = 1; l < L.length && l < 20; l++) {
        var other = mt_fvAxes(L[l]) || [], keep = [];
        if (mt_fvFontName(L[l]) !== o.font) o.mixed = true;
        for (var q = 0; q < axes.length; q++) if (mt_fvAxisFind(other, axes[q].tag)) keep.push(axes[q]);
        axes = keep;
    }
    var an = mt_fvFindAnimator(lay, MT_FV_AXES), t = comp.time, fd = comp.frameDuration;
    for (var i = 0; i < axes.length; i++) {
        var a = axes[i], p = mt_fvAxisProp(an, a);
        a.value = a.def;
        a.anim = false; a.at = false;
        if (p) {
            try { a.value = Number(p.valueAtTime(t, false)); } catch (eV) {}
            a.anim = p.numKeys > 0;
            a.at = mt_fvKeyAt(p, t, fd) > 0;
        }
    }
    o.axes = axes;
    try { o.wave = mt_fvWaveRead(lay, axes); } catch (eW) { o.wave = null; }
    return o;
}

/* Imposta un asse sui layer di testo selezionati che lo hanno. Se l'asse ha keyframe, scrive quello al tempo corrente. */
function inflect_fontSet(tag, value) {
    try {
        var comp = inflect_activeComp();
        var L = mt_fvTextLayers(comp), n = 0;
        if (!L.length) return inflect_err("Seleziona un layer di testo.");
        mt_begin("Asse del font");
        for (var i = 0; i < L.length; i++) {
            var axes = mt_fvAxes(L[i]);
            var a = axes ? mt_fvAxisFind(axes, tag) : null;
            if (!a) continue;
            var v = inflect_clamp(Number(value), a.min, a.max);
            var p = mt_fvGetAxisProp(L[i], MT_FV_AXES, a);
            if (!p) continue;
            if (p.numKeys > 0) p.setValueAtTime(comp.time, v); else p.setValue(v);
            n++;
        }
        mt_end();
        if (!n) return inflect_err(mt_fvMissing(L, tag));
        return inflect_ok({ layers: n });
    } catch (e) { mt_end(); return inflect_err(e); }
}

/*
 * Il rombo accanto all'asse, come il cronometro di After Effects:
 * senza keyframe ne crea uno al tempo corrente, con keyframe altrove ne aggiunge uno,
 * su un keyframe lo toglie.
 */
function inflect_fontKey(tag) {
    try {
        var comp = inflect_activeComp();
        var L = mt_fvTextLayers(comp), n = 0, removed = false;
        if (!L.length) return inflect_err("Seleziona un layer di testo.");
        mt_begin("Keyframe dell'asse");
        for (var i = 0; i < L.length; i++) {
            var axes = mt_fvAxes(L[i]);
            var a = axes ? mt_fvAxisFind(axes, tag) : null;
            if (!a) continue;
            var p = mt_fvGetAxisProp(L[i], MT_FV_AXES, a);
            if (!p) continue;
            var k = mt_fvKeyAt(p, comp.time, comp.frameDuration);
            if (k) { p.removeKey(k); removed = true; }
            else {
                var v = p.numKeys > 0 ? Number(p.valueAtTime(comp.time, false)) : Number(p.value);
                if (!p.numKeys && p.value === 0 && a.def !== 0 && !(a.min <= 0 && a.max >= 0)) v = a.def;
                p.setValueAtTime(comp.time, v);
            }
            n++;
        }
        mt_end();
        if (!n) return inflect_err(mt_fvMissing(L, tag));
        return inflect_ok({ layers: n, removed: removed });
    } catch (e) { mt_end(); return inflect_err(e); }
}

/* ------------------------------------------------------------ onda -- */

function mt_fvSelectors(animator) {
    try { return animator.property("ADBE Text Selectors"); } catch (e) { return null; }
}

function mt_fvTextLength(layer) {
    var td = mt_fvDoc(layer), s = td ? String(td.text) : "", n = 0;
    for (var i = 0; i < s.length; i++) if (!/\s/.test(s.charAt(i))) n++;
    return Math.max(1, n);
}

/* Imposta un selettore di intervallo: caratteri senza spazi, unita' Indice, forma Triangolo. */
function mt_fvSetupSelector(sel, width) {
    var adv = sel.property("ADBE Text Range Advanced");
    adv.property("ADBE Text Range Units").setValue(2);
    adv.property("ADBE Text Range Type2").setValue(2);
    adv.property("ADBE Text Range Shape").setValue(4);
    sel.property("ADBE Text Index Start").setValue(0);
    sel.property("ADBE Text Index End").setValue(width);
}

function inflect_fontWaveOff() {
    try {
        var comp = inflect_activeComp();
        var L = mt_fvTextLayers(comp), n = 0;
        mt_begin("Togli l'onda");
        for (var i = 0; i < L.length; i++) {
            var a = mt_fvFindAnimator(L[i], MT_FV_WAVE);
            if (a) { a.remove(); n++; }
        }
        mt_end();
        return inflect_ok({ layers: n });
    } catch (e) { mt_end(); return inflect_err(e); }
}

/*
 * Crea (o rifa) l'onda. P: { tag, from, to, width, dur, origin: "left"|"center"|"right", loop }.
 * Il valore di partenza va nell'animatore Assi, quello d'arrivo nell'animatore Onda: le lettere fuori
 * dall'onda restano a "from", quelle dentro arrivano a "to". Centro usa due selettori che si allontanano.
 * Se l'onda c'era gia', i keyframe ripartono dallo stesso tempo.
 */
function inflect_fontWave(json) {
    try {
        var P = inflect_parse(json);
        var comp = inflect_activeComp();
        var L = mt_fvTextLayers(comp), n = 0;
        if (!L.length) return inflect_err("Seleziona un layer di testo.");
        var width = Math.max(1, Math.round(Number(P.width) || 4));
        var dur = Math.max(comp.frameDuration, Number(P.dur) || 1);
        mt_begin("Onda sulle lettere");
        for (var i = 0; i < L.length; i++) {
            var lay = L[i];
            var axes = mt_fvAxes(lay);
            var a = axes ? mt_fvAxisFind(axes, P.tag) : null;
            if (!a) continue;
            var t0 = comp.time, old = mt_fvFindAnimator(lay, MT_FV_WAVE);
            if (old) {
                try { var s0 = mt_fvSelectors(old).property(1).property("ADBE Text Index Offset"); if (s0.numKeys) t0 = s0.keyTime(1); } catch (eT) {}
                old.remove();
            }
            var base = mt_fvGetAxisProp(lay, MT_FV_AXES, a);
            var from = inflect_clamp(Number(P.from), a.min, a.max), to = inflect_clamp(Number(P.to), a.min, a.max);
            if (base.numKeys > 0) base.setValueAtTime(comp.time, from); else base.setValue(from);
            var wp = mt_fvGetAxisProp(lay, MT_FV_WAVE, a);
            wp.setValue(to);
            var N = mt_fvTextLength(lay);
            var two = P.origin === "center";
            var count = two ? 2 : 1;
            for (var s = 0; s < count; s++) {
                mt_fvSelectors(mt_fvFindAnimator(lay, MT_FV_WAVE)).addProperty("ADBE Text Selector");
                var sel = mt_fvSelectors(mt_fvFindAnimator(lay, MT_FV_WAVE)).property(s + 1);
                mt_fvSetupSelector(sel, width);
                if (s === 1) sel.property("ADBE Text Range Advanced").property("ADBE Text Selector Mode").setValue(1);
                var off = sel.property("ADBE Text Index Offset");
                var c = Math.round(N / 2 - width / 2);
                var a0, a1;
                if (P.origin === "right") { a0 = N; a1 = -width; }
                else if (two) { a0 = c; a1 = s === 0 ? -width : N; }
                else { a0 = -width; a1 = N; }
                off.setValueAtTime(t0, a0);
                off.setValueAtTime(t0 + dur, a1);
                off.expression = P.loop ? 'loopOut("cycle")' : "";
            }
            n++;
        }
        mt_end();
        if (!n) return inflect_err(mt_fvMissing(L, P.tag));
        return inflect_ok({ layers: n });
    } catch (e) { mt_end(); return inflect_err(e); }
}

/* Rilegge l'onda dalle proprieta' dell'animatore, cosi' il pannello mostra quella vera. */
function mt_fvWaveRead(layer, axes) {
    var an = mt_fvFindAnimator(layer, MT_FV_WAVE);
    if (!an) return null;
    var base = mt_fvFindAnimator(layer, MT_FV_AXES), axis = null, wp = null;
    for (var i = 0; i < axes.length; i++) { wp = mt_fvAxisProp(an, axes[i]); if (wp) { axis = axes[i]; break; } }
    if (!axis) return null;
    var bp = mt_fvAxisProp(base, axis);
    var sels = mt_fvSelectors(an);
    var o = { tag: axis.tag, to: Number(wp.value), from: bp ? Number(bp.valueAtTime(0, false)) : axis.def, width: 4, dur: 1, origin: "left", loop: false };
    if (sels && sels.numProperties > 0) {
        var s1 = sels.property(1);
        o.width = Math.round(Number(s1.property("ADBE Text Index End").value) - Number(s1.property("ADBE Text Index Start").value));
        var off = s1.property("ADBE Text Index Offset");
        if (off.numKeys >= 2) {
            o.dur = Math.round((off.keyTime(2) - off.keyTime(1)) * 1000) / 1000;
            o.origin = sels.numProperties > 1 ? "center" : (off.keyValue(1) > off.keyValue(2) ? "right" : "left");
        }
        o.loop = !!off.expression;
    }
    return o;
}
