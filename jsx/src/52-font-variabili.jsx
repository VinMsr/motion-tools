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
    // Nessun testo selezionato ma un falloff si': i testi collegati a quel falloff, come se fossero selezionati.
    if (!out.length) out = mt_fvTextsOfFalloffs(comp, sel);
    return out;
}

/* I layer di testo della comp che hanno un Controllo livello verso uno dei falloff selezionati. */
function mt_fvTextsOfFalloffs(comp, sel) {
    var out = [], want = {}, any = false;
    for (var i = 0; i < sel.length; i++) if (mt_isFalloff(sel[i])) { want[sel[i].index] = true; any = true; }
    if (!any) return out;
    for (var j = 1; j <= comp.numLayers; j++) {
        var L = comp.layer(j);
        if (!(L instanceof TextLayer)) continue;
        var E = mt_fvFallEffects(L);
        for (var e = 0; e < E.length; e++) {
            var v = 0;
            try { v = Number(E[e].property(1).value) || 0; } catch (eV) {}
            if (want[v]) { out.push(L); break; }
        }
    }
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
        out.push({ tag: String(a.tag).replace(/^\s+|\s+$/g, ""), name: String(a.name || a.tag),
            min: mt_fvField(a, ["minValue", "min", "minimum", "axisMin", "minVal"], "min"),
            max: mt_fvField(a, ["maxValue", "max", "maximum", "axisMax", "maxVal"], "max"),
            def: mt_fvField(a, ["defaultValue", "default", "def", "axisDefault", "defaultVal"], "def") });
    }
    return out;
}

/*
 * Un numero da un oggetto di After Effects, provando piu' nomi: in alcune versioni i campi degli assi
 * non si chiamano come nell'esempio di Adobe (minValue, maxValue, defaultValue). Se nessun nome funziona,
 * si cercano tra le proprieta' dell'oggetto quelle che contengono la parola (min, max, def).
 */
function mt_fvField(o, names, word) {
    var v;
    for (var i = 0; i < names.length; i++) {
        try { v = Number(o[names[i]]); } catch (e) { v = NaN; }
        if (!isNaN(v)) return v;
    }
    var keys = [];
    try { var rp = o.reflect.properties; for (var r = 0; r < rp.length; r++) keys.push(String(rp[r].name)); } catch (eR) {}
    try { for (var k in o) keys.push(String(k)); } catch (eK) {}
    for (var j = 0; j < keys.length; j++) {
        if (keys[j].toLowerCase().indexOf(word) < 0) continue;
        try { v = Number(o[keys[j]]); } catch (e2) { v = NaN; }
        if (!isNaN(v)) return v;
    }
    return NaN;
}

/* Limiti e default mancanti: si prendono dalla proprieta' dell'asse nell'animatore, se c'e'. */
function mt_fvFillLimits(axes, an) {
    for (var i = 0; i < axes.length; i++) {
        var a = axes[i];
        if (!isNaN(a.min) && !isNaN(a.max) && !isNaN(a.def)) continue;
        var p = an ? mt_fvAxisProp(an, a) : null;
        try { if (p && isNaN(a.min) && p.hasMin) a.min = Number(p.minValue); } catch (e1) {}
        try { if (p && isNaN(a.max) && p.hasMax) a.max = Number(p.maxValue); } catch (e2) {}
        if (isNaN(a.min) || isNaN(a.max)) { a.guess = true; if (isNaN(a.min)) a.min = 0; if (isNaN(a.max)) a.max = 1000; }
        if (isNaN(a.def)) a.def = a.min;
    }
    return axes;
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

/*
 * Gli assi stanno in otto posti fissi dell'animatore, matchName "ADBE Text VF Axis 1" ... "8".
 * Un posto libero ha il nome vuoto; addVariableFontAxis(tag) riempie il primo libero e gli da' il nome
 * "Font Axis Width" (col nome dell'asse). Il numero di proprieta' dell'animatore non cambia mai.
 * Si cerca per nome; se il nome non basta (lingua, font), i tag nel nome dell'animatore dicono
 * quale posto e' di quale asse, nell'ordine in cui sono stati aggiunti.
 */
function mt_fvSlots(animator) {
    var out = [];
    if (!animator) return out;
    var g = animator.property("ADBE Text Animator Properties");
    if (!g) return out;
    for (var i = 1; i <= g.numProperties; i++) {
        var p = g.property(i);
        if (String(p.matchName).indexOf("ADBE Text VF Axis") === 0) out.push(p);
    }
    return out;
}

function mt_fvAxisProp(animator, axis) {
    if (!animator) return null;
    var slots = mt_fvSlots(animator);
    var tag = String(axis.tag).toLowerCase(), nm = String(axis.name).toLowerCase();
    for (var i = 0; i < slots.length; i++) {
        var pn = String(slots[i].name).toLowerCase();
        if (!pn) continue;
        if (pn === nm || pn === tag || pn.indexOf(" " + nm, pn.length - nm.length - 1) >= 0 || pn.indexOf("(" + tag + ")") >= 0) return slots[i];
    }
    var tags = mt_fvTags(animator), used = [];
    for (var u = 0; u < slots.length; u++) if (String(slots[u].name)) used.push(slots[u]);
    for (var t = 0; t < tags.length; t++) if (tags[t].toLowerCase() === tag && used[t]) return used[t];
    return null;
}

/* Elenco delle proprieta' di un animatore, per i messaggi d'errore. */
function mt_fvDescribe(animator) {
    var slots = mt_fvSlots(animator), out = [];
    for (var i = 0; i < slots.length; i++) out.push((slots[i].name || "(libero)") + " [" + slots[i].matchName + "]");
    return out.length ? out.join(", ") : "nessun posto per gli assi";
}

function mt_fvGetAxisProp(layer, animName, axis) {
    var an = mt_fvGetAnimator(layer, animName);
    // Come gli animatori creati da After Effects: un selettore di intervallo su tutto il testo (0-100%).
    if (animName === MT_FV_AXES) {
        try {
            var sg = mt_fvSelectors(an);
            if (sg && sg.numProperties === 0) { sg.addProperty("ADBE Text Selector"); an = mt_fvFindAnimator(layer, animName); }
        } catch (eS) {}
    }
    var p = mt_fvAxisProp(an, axis);
    if (p) return p;
    var before = [], slots = mt_fvSlots(an), tags = mt_fvTags(an);
    for (var i = 0; i < slots.length; i++) before.push(String(slots[i].name));
    an.property("ADBE Text Animator Properties").addVariableFontAxis(axis.tag);
    an = mt_fvFindAnimator(layer, animName);
    slots = mt_fvSlots(an);
    var hit = -1;
    for (var k = 0; k < slots.length; k++) if (String(slots[k].name) && !before[k]) { hit = k; break; }
    if (hit < 0) throw new Error("After Effects non ha aggiunto l'asse " + axis.tag + " all'animatore. Posti degli assi: " + mt_fvDescribe(an));
    // Il tag nel nome dell'animatore, nell'ordine dei posti occupati: serve se il nome del posto non basta.
    var n = 0;
    for (var q = 0; q < hit; q++) if (before[q]) n++;
    while (tags.length < n) tags.push("-");
    tags.splice(n, 0, axis.tag);
    an.name = mt_fvBaseName(an) + " (" + tags.join(", ") + ")";
    an = mt_fvFindAnimator(layer, animName);
    return mt_fvSlots(an)[hit];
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
    if (L.length && comp.selectedLayers.length && !(comp.selectedLayers[0] instanceof TextLayer)) o.via = comp.selectedLayers[0].name;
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
    mt_fvFillLimits(axes, an);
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
    try { o.fall = mt_fvFallRead(lay, axes); } catch (eF) { o.fall = null; }
    try { o.falloffs = mt_fvFalloffs(comp); } catch (eL) { o.falloffs = []; }
    return o;
}

/* Imposta un asse sui layer di testo selezionati che lo hanno. Se l'asse ha keyframe, scrive quello al tempo corrente. */
function inflect_fontSet(tag, value) {
    try {
        var comp = inflect_activeComp();
        var L = mt_fvTextLayers(comp), n = 0, warn = "";
        if (!L.length) return inflect_err("Seleziona un layer di testo.");
        mt_begin("Asse del font");
        for (var i = 0; i < L.length; i++) {
            var axes = mt_fvAxes(L[i]);
            var a = axes ? mt_fvAxisFind(axes, tag) : null;
            if (!a) continue;
            var p = mt_fvGetAxisProp(L[i], MT_FV_AXES, a);
            if (!p) continue;
            mt_fvFillLimits([a], mt_fvFindAnimator(L[i], MT_FV_AXES));
            var v = inflect_clamp(Number(value), a.min, a.max);
            if (p.numKeys > 0) p.setValueAtTime(comp.time, v); else p.setValue(v);
            // Si rilegge subito: se After Effects tiene un altro numero, il pannello deve dirlo con i dati veri.
            if (!warn) warn = mt_fvCheck(L[i], p, a, v, comp.time);
            n++;
        }
        mt_end();
        if (!n) return inflect_err(mt_fvMissing(L, tag));
        return inflect_ok({ layers: n, warn: warn });
    } catch (e) { mt_end(); return inflect_err(e); }
}

/* Valore scritto e valore riletto: se non coincidono, un messaggio con tutto quello che serve per capire. */
function mt_fvCheck(layer, p, a, v, t) {
    var back = NaN;
    try { back = Number(p.valueAtTime(t, false)); } catch (e) {}
    if (!isNaN(back) && Math.abs(back - v) <= 0.5) return "";
    var lim = "";
    try { if (p.hasMin) lim += " min " + p.minValue; if (p.hasMax) lim += " max " + p.maxValue; } catch (eL) {}
    var anims = [], g = mt_fvAnimators(layer);
    try { for (var i = 1; i <= g.numProperties; i++) anims.push(g.property(i).name); } catch (eA) {}
    var slots = mt_fvSlots(mt_fvFindAnimator(layer, MT_FV_AXES)), sl = [];
    for (var k = 0; k < slots.length; k++) if (slots[k].name) { var sv = "?"; try { sv = slots[k].valueAtTime(t, false); } catch (eS) {} sl.push(slots[k].name + " = " + sv); }
    return a.tag + ": ho scritto " + v + " su \"" + p.name + "\" [" + p.matchName + "], After Effects ora dice " + back +
        ". Font da " + a.min + " a " + a.max + " (default " + a.def + ")." + (lim ? " Limiti della propriet\u00e0:" + lim + "." : "") +
        " Animatori: " + anims.join(", ") + ". Assi: " + sl.join(", ") + ".";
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
 * Crea (o rifa) l'onda. P: { values: { wght: 900, ... }, width, dur, origin: "left"|"center"|"right",
 * loop: "once"|"loop"|"pingpong", valuesOnly }.
 * L'animatore Onda tiene il valore sulla cresta di ogni asse; fuori dall'onda le lettere restano come
 * le mettono gli slider. Centro usa due selettori che si allontanano. Se l'onda c'era gia', i keyframe
 * ripartono dallo stesso tempo. Con valuesOnly cambiano solo i valori sulla cresta, i keyframe restano.
 */
function mt_fvSetValues(lay, animName, axes, V, t) {
    var n = 0;
    for (var tag in V) {
        if (!V.hasOwnProperty(tag)) continue;
        var ax = mt_fvAxisFind(axes, tag);
        if (!ax) continue;
        var p = mt_fvGetAxisProp(lay, animName, ax);
        mt_fvFillLimits([ax], mt_fvFindAnimator(lay, animName));
        var v = inflect_clamp(Number(V[tag]), ax.min, ax.max);
        if (p.numKeys > 0) p.setValueAtTime(t, v); else p.setValue(v);
        n++;
    }
    return n;
}

function inflect_fontWave(json) {
    try {
        var P = inflect_parse(json);
        var comp = inflect_activeComp();
        var L = mt_fvTextLayers(comp), n = 0;
        if (!L.length) return inflect_err("Seleziona un layer di testo.");
        var width = Math.max(1, Math.round(Number(P.width) || 4));
        var dur = Math.max(comp.frameDuration, Number(P.dur) || 1);
        var loop = P.loop === "loop" ? "cycle" : P.loop === "pingpong" ? "pingpong" : "";
        mt_begin("Onda sulle lettere");
        for (var i = 0; i < L.length; i++) {
            var lay = L[i];
            var axes = mt_fvAxes(lay);
            if (!axes || !axes.length) continue;
            var old = mt_fvFindAnimator(lay, MT_FV_WAVE);
            if (P.valuesOnly && old) { mt_fvSetValues(lay, MT_FV_WAVE, axes, P.values || {}, comp.time); n++; continue; }
            var t0 = comp.time;
            if (old) {
                try { var s0 = mt_fvSelectors(old).property(1).property("ADBE Text Index Offset"); if (s0.numKeys) t0 = s0.keyTime(1); } catch (eT) {}
                old.remove();
            }
            mt_fvSetValues(lay, MT_FV_WAVE, axes, P.values || {}, comp.time);
            var N = mt_fvTextLength(lay);
            var two = P.origin === "center";
            for (var s = 0; s < (two ? 2 : 1); s++) {
                mt_fvSelectors(mt_fvFindAnimator(lay, MT_FV_WAVE)).addProperty("ADBE Text Selector");
                var sel = mt_fvSelectors(mt_fvFindAnimator(lay, MT_FV_WAVE)).property(s + 1);
                mt_fvSetupSelector(sel, width);
                var off = sel.property("ADBE Text Index Offset");
                var c = Math.round(N / 2 - width / 2), a0, a1;
                if (P.origin === "right") { a0 = N; a1 = -width; }
                else if (two) { a0 = c; a1 = s === 0 ? -width : N; }
                else { a0 = -width; a1 = N; }
                off.setValueAtTime(t0, a0);
                off.setValueAtTime(t0 + dur, a1);
                off.expression = loop ? 'loopOut("' + loop + '")' : "";
            }
            n++;
        }
        mt_end();
        if (!n) return inflect_err("I layer selezionati non hanno un font variabile.");
        return inflect_ok({ layers: n });
    } catch (e) { mt_end(); return inflect_err(e); }
}

/* Rilegge l'onda dalle proprieta' dell'animatore, cosi' il pannello mostra quella vera. */
function mt_fvWaveRead(layer, axes) {
    var an = mt_fvFindAnimator(layer, MT_FV_WAVE);
    if (!an) return null;
    var o = { values: {}, width: 4, dur: 1, origin: "left", loop: "once" };
    for (var i = 0; i < axes.length; i++) { var wp = mt_fvAxisProp(an, axes[i]); if (wp) o.values[axes[i].tag] = Number(wp.value); }
    var sels = mt_fvSelectors(an);
    if (sels && sels.numProperties > 0) {
        var s1 = sels.property(1);
        o.width = Math.round(Number(s1.property("ADBE Text Index End").value) - Number(s1.property("ADBE Text Index Start").value));
        var off = s1.property("ADBE Text Index Offset");
        if (off.numKeys >= 2) {
            o.dur = Math.round((off.keyTime(2) - off.keyTime(1)) * 1000) / 1000;
            o.origin = sels.numProperties > 1 ? "center" : (off.keyValue(1) > off.keyValue(2) ? "right" : "left");
        }
        var ex = String(off.expression || "");
        o.loop = ex.indexOf("pingpong") >= 0 ? "pingpong" : ex ? "loop" : "once";
    }
    return o;
}

/* --------------------------------------------------------- falloff -- */
/*
 * Gli stessi falloff del Cloner (livelli forma con il commento MT_FALLOFF). Sul layer di testo:
 *   - un Controllo livello "Motion Tools · Falloff" che punta al falloff (si puo' rinominare il falloff);
 *   - un animatore "Motion Tools · Falloff" con i valori degli assi dentro il raggio e un selettore
 *     espressione: per ogni lettera la quantita' viene da mtFall, lo stesso calcolo del Cloner.
 * Un'espressione non conosce la posizione vera di ogni lettera: la si stima dividendo la larghezza
 * del testo per il numero di caratteri. Su una riga va bene, su piu' righe e' approssimata.
 */
var MT_FV_FALL = "Motion Tools · Falloff";

function mt_fvFalloffs(comp) {
    var out = [];
    for (var i = 1; i <= comp.numLayers; i++) if (mt_isFalloff(comp.layer(i))) out.push({ index: i, name: comp.layer(i).name });
    return out;
}

/* I Controlli livello del layer che puntano ai falloff: uno per falloff, il nome inizia sempre con MT_FV_FALL. */
function mt_fvFallEffects(layer) {
    var out = [], fx = layer.property("ADBE Effect Parade");
    if (!fx) return out;
    for (var i = 1; i <= fx.numProperties; i++) if (String(fx.property(i).name).indexOf(MT_FV_FALL) === 0) out.push(fx.property(i));
    return out;
}

/*
 * Per ogni lettera: il piu' forte tra i falloff collegati (stesso calcolo del Cloner, mtFall).
 * I falloff si trovano scorrendo gli effetti del layer, cosi' aggiungerne o toglierne non cambia l'espressione.
 */
/*
 * Il rettangolo del testo si misura qui, una volta, con l'animatore del falloff spento, e va nell'espressione
 * come numeri. Misurarlo dentro l'espressione (sourceRectAtTime sul proprio layer) crea un riferimento
 * circolare: After Effects lo ricalcola a sbalzi e il testo, a fotogrammi alterni, torna allo stato di partenza.
 */
function mt_fvMeasure(lay, t) {
    var an = mt_fvFindAnimator(lay, MT_FV_FALL), was = true;
    try { if (an) { was = an.enabled; an.enabled = false; } } catch (e0) {}
    var r = null;
    try { r = lay.sourceRectAtTime(t, false); } catch (e1) { r = null; }
    try { an = mt_fvFindAnimator(lay, MT_FV_FALL); if (an) an.enabled = was; } catch (e2) {}
    if (!r) r = { left: 0, top: 0, width: 100, height: 100 };
    return r;
}

function mt_fvFallExpr(r) {
    var f = function (x) { return String(Math.round(Number(x) * 100) / 100); };
    return ['var i = textIndex - 1;',
        '// Misura del testo fatta da Motion Tools: si aggiorna quando cambi il falloff dal pannello.',
        'var r = { left: ' + f(r.left) + ', top: ' + f(r.top) + ', width: ' + f(r.width) + ', height: ' + f(r.height) + ' };',
        'var n = Math.max(1, textTotal);',
        'var wp = toWorld([r.left + r.width * (textIndex - 0.5) / n, r.top + r.height / 2]);']
        .concat(MT_X.fall, [
        'var w = 0;',
        'for (var k = 1; k <= thisLayer("ADBE Effect Parade").numProperties; k++) {',
        '  var E = effect(k);',
        '  if (E.name.indexOf("' + MT_FV_FALL + '") !== 0) continue;',
        '  var F = null;',
        '  try { F = E(1); } catch (eF) { F = null; }',
        '  if (F) w = Math.max(w, mtFall(F, wp, k));',
        '}',
        'w * 100;']).join("\n");
}

/* Stato del falloff sul layer: i falloff collegati e i valori degli assi dentro il raggio. */
function mt_fvFallRead(layer, axes) {
    var an = mt_fvFindAnimator(layer, MT_FV_FALL);
    if (!an) return null;
    var o = { list: [], values: {} }, E = mt_fvFallEffects(layer), comp = layer.containingComp;
    for (var e = 0; e < E.length; e++) {
        var idx = 0;
        try { idx = Number(E[e].property(1).value) || 0; } catch (eI) {}
        if (!idx) continue;
        var nm = "";
        try { nm = comp.layer(idx).name; } catch (eN) {}
        var f = { index: idx, name: nm };
        // Gli stessi parametri del falloff del Cloner: forma, dimensione, sfumatura, intensita', inverti.
        try { var FL = comp.layer(idx); for (var q = 0; q < MT_FPARAMS.length; q++) f[MT_FPARAMS[q][0]] = mt_get(FL, MT_FPARAMS[q][0]); } catch (eP) {}
        o.list.push(f);
    }
    for (var i = 0; i < axes.length; i++) {
        var p = mt_fvAxisProp(an, axes[i]);
        if (p) o.values[axes[i].tag] = Number(p.value);
    }
    return o;
}

/* Un falloff nuovo, al centro del primo layer di testo e grande circa due volte l'altezza del testo. */
function mt_fvNewFalloff(comp, lay) {
    var res = inflect_parse(inflect_falloffCreate(1, 0));
    if (!res.ok) throw new Error(res.error);
    try {
        var F = comp.layer(res.index), t0 = lay.property("ADBE Transform Group").property("ADBE Position").value;
        F.property("ADBE Transform Group").property("ADBE Position").setValue([t0[0], t0[1], t0.length > 2 ? t0[2] : 0]);
        var sr = lay.sourceRectAtTime(comp.time, false), d = Math.max(80, Math.round(sr.height * 2));
        mt_set(F, "Dimensione", [d, d], comp.time);
    } catch (eP) {}
    return res;
}

/*
 * P: { on, values: { wght: 900, ... }, add, remove }.
 * add: indice di un falloff da collegare, 0 = uno nuovo. remove: indice di un falloff da scollegare.
 * Gli assi senza valore restano come sono; un asse col valore uguale a quello fuori non cambia nulla.
 */
function inflect_fontFall(json) {
    try {
        var P = inflect_parse(json);
        var comp = inflect_activeComp();
        var L = mt_fvTextLayers(comp), n = 0, created = "";
        if (!L.length) return inflect_err("Seleziona un layer di testo.");
        mt_begin("Falloff sul testo");
        if (!P.on) {
            for (var r = 0; r < L.length; r++) {
                var a0 = mt_fvFindAnimator(L[r], MT_FV_FALL); if (a0) a0.remove();
                var E0 = mt_fvFallEffects(L[r]);
                for (var q = E0.length - 1; q >= 0; q--) E0[q].remove();
                n++;
            }
            mt_end();
            return inflect_ok({ layers: n });
        }
        var addIdx = -1;
        if (P.add !== undefined && P.add !== null) {
            addIdx = Math.round(Number(P.add) || 0);
            if (!addIdx || !mt_isFalloff(comp.layer(addIdx))) { var nf = mt_fvNewFalloff(comp, L[0]); addIdx = nf.index; created = nf.name; }
        }
        var remIdx = P.remove ? Math.round(Number(P.remove)) : 0;
        for (var i = 0; i < L.length; i++) {
            var lay = L[i];
            var axes = mt_fvAxes(lay);
            if (!axes || !axes.length) continue;
            var E = mt_fvFallEffects(lay), has = false;
            for (var e = E.length - 1; e >= 0; e--) {
                var v0 = 0;
                try { v0 = Number(E[e].property(1).value) || 0; } catch (eV) {}
                if (remIdx && v0 === remIdx) { E[e].remove(); continue; }
                if (addIdx > 0 && v0 === addIdx) has = true;
            }
            if (addIdx > 0 && !has) {
                var k = mt_fvFallEffects(lay).length + 1;
                var ctl = lay.property("ADBE Effect Parade").addProperty("ADBE Layer Control");
                ctl.name = MT_FV_FALL + " " + k;
                var all = mt_fvFallEffects(lay);
                all[all.length - 1].property(1).setValue(addIdx);
            }
            mt_fvGetAnimator(lay, MT_FV_FALL);
            var sg = mt_fvSelectors(mt_fvFindAnimator(lay, MT_FV_FALL));
            if (sg.numProperties === 0) {
                sg.addProperty("ADBE Text Expressible Selector");
                try { mt_fvSelectors(mt_fvFindAnimator(lay, MT_FV_FALL)).property(1).property("ADBE Text Range Type2").setValue(1); } catch (eB) {}
            }
            // L'espressione si riscrive sempre: cosi' i layer fatti con la 2.39.2 passano a quella con piu' falloff.
            mt_fvSelectors(mt_fvFindAnimator(lay, MT_FV_FALL)).property(1).property("ADBE Text Expressible Amount").expression = mt_fvFallExpr(mt_fvMeasure(lay, comp.time));
            mt_fvSetValues(lay, MT_FV_FALL, axes, P.values || {}, comp.time);
            n++;
        }
        mt_end();
        if (!n) return inflect_err("I layer selezionati non hanno un font variabile.");
        return inflect_ok({ layers: n, index: addIdx, created: created });
    } catch (e) { mt_end(); return inflect_err(e); }
}

/* Seleziona il falloff nella comp, per spostarlo o animarlo. */
function inflect_fontFallSelect(index) {
    try {
        var comp = inflect_activeComp();
        var F = comp ? comp.layer(Math.round(index)) : null;
        if (!F || !mt_isFalloff(F)) return inflect_err("Il falloff non c'è più.");
        var sel = comp.selectedLayers;
        for (var i = 0; i < sel.length; i++) sel[i].selected = false;
        F.selected = true;
        return inflect_ok({ name: F.name });
    } catch (e) { return inflect_err(e); }
}
