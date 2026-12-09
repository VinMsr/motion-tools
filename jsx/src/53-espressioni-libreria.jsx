/* ------------------------------------------- libreria delle espressioni -- */
/*
 * Il pannello prepara il codice: i valori da cambiare diventano effect("Nome · Campo")(1) e in cima
 * c'e' una riga di riconoscimento, "// Motion Tools: {...}", con l'id dell'espressione e le scelte di testo.
 * Qui si creano i controlli (Controllo cursore), si scrive l'espressione e si rilegge cosa c'e' sui layer.
 */

var MT_EX_MARK = "// Motion Tools: ";

function mt_exOwner(p) {
    try { return p.propertyGroup(p.propertyDepth); } catch (e) { return null; }
}

/* Percorso di matchName dal layer alla proprieta', per ritrovarla su altri layer. */
function mt_exPath(p) {
    var out = [], q = p, guard = 0;
    while (q && q.propertyDepth > 0 && guard++ < 20) { out.unshift(q.matchName); q = q.propertyGroup(1); }
    return out;
}

function mt_exResolve(layer, path) {
    var p = layer;
    for (var i = 0; i < path.length; i++) {
        try { p = p.property(path[i]); } catch (e) { return null; }
        if (!p) return null;
    }
    return (p && p.propertyType === PropertyType.PROPERTY && p.canSetExpression) ? p : null;
}

/* Visita le proprieta' di un layer, con un tetto: i layer forma possono averne migliaia. */
function mt_exWalk(group, fn, budget) {
    for (var i = 1; i <= group.numProperties; i++) {
        if (budget.n-- <= 0) return;
        var p = null;
        try { p = group.property(i); } catch (e) { p = null; }
        if (!p) continue;
        if (p.propertyType === PropertyType.PROPERTY) fn(p);
        else mt_exWalk(p, fn, budget);
    }
}

function mt_exEffect(layer, name) {
    var fx = layer.property("ADBE Effect Parade");
    if (!fx) return null;
    for (var i = 1; i <= fx.numProperties; i++) if (fx.property(i).name === name) return fx.property(i);
    return null;
}

/* Le proprieta' selezionate di un layer che accettano un'espressione. */
function mt_exSelectedOn(comp, layer) {
    var out = [], ps = comp.selectedProperties;
    for (var i = 0; i < ps.length; i++) {
        var p = ps[i];
        if (p.propertyType !== PropertyType.PROPERTY || !p.canSetExpression) continue;
        if (mt_exOwner(p) === layer) out.push(p);
    }
    return out;
}

/* Stato per la scheda Espressioni. */
function mt_exprState(comp) {
    var o = { n: 0, names: [], capture: null, prop: null, marks: [], fx: {} };
    if (!comp) return o;
    var L = comp.selectedLayers;
    o.n = L.length;
    for (var a = 0; a < L.length && a < 3; a++) o.names.push(L[a].name);
    var ps = comp.selectedProperties;
    for (var i = 0; i < ps.length; i++) {
        var p = ps[i];
        if (p.propertyType !== PropertyType.PROPERTY || !p.canSetExpression) continue;
        var ly = mt_exOwner(p);
        if (!o.prop) o.prop = { name: p.name, layer: ly ? ly.name : "", path: mt_exPath(p) };
        var ex = String(p.expression || "");
        if (!o.capture && ex && ex.indexOf(MT_EX_MARK) !== 0) o.capture = { prop: p.name, layer: ly ? ly.name : "", code: ex, path: mt_exPath(p) };
    }
    for (var j = 0; j < L.length && j < 12; j++) {
        var lay = L[j];
        mt_exWalk(lay, function (q) {
            var s = String(q.expression || "");
            if (s.indexOf(MT_EX_MARK) === 0) o.marks.push({ layer: j, raw: s.split(/\r?\n/)[0].substring(MT_EX_MARK.length), prop: q.name });
        }, { n: 1500 });
        var fx = lay.property("ADBE Effect Parade");
        if (fx) {
            for (var k = 1; k <= fx.numProperties; k++) {
                var e = fx.property(k), nm = String(e.name);
                if (nm.indexOf(" · ") < 0 || o.fx.hasOwnProperty(nm)) continue;
                try { o.fx[nm] = Number(e.property(1).valueAtTime(comp.time, false)); } catch (eV) {}
            }
        }
    }
    return o;
}

/*
 * Applica un'espressione della libreria ai layer selezionati.
 * P: { name, code, path, controls: [{ name, value }] }
 * Se su un layer e' selezionata una proprieta', va li'; altrimenti sulla proprieta' del percorso.
 * Prima i controlli, poi l'espressione: aggiungere un effetto puo' invalidare le proprieta' gia' lette.
 */
function inflect_exprApply(json) {
    try {
        var P = inflect_parse(json);
        var comp = inflect_activeComp();
        if (!comp) return inflect_err("Apri una composizione.");
        var L = comp.selectedLayers;
        if (!L.length) return inflect_err("Seleziona uno o più layer.");
        var n = 0, skipped = 0, err = "";
        mt_begin("Espressione: " + P.name);
        for (var i = 0; i < L.length; i++) {
            var lay = L[i];
            var sel = mt_exSelectedOn(comp, lay);
            var path = sel.length ? mt_exPath(sel[0]) : (P.path || []);
            if (!path.length || !mt_exResolve(lay, path)) { skipped++; continue; }
            var ctrls = P.controls || [];
            for (var c = 0; c < ctrls.length; c++) {
                var e = mt_exEffect(lay, ctrls[c].name);
                if (!e) {
                    var added = lay.property("ADBE Effect Parade").addProperty("ADBE Slider Control");
                    added.name = ctrls[c].name;
                    e = mt_exEffect(lay, ctrls[c].name);
                }
                var v = e.property(1);
                if (v.numKeys > 0) v.setValueAtTime(comp.time, Number(ctrls[c].value)); else v.setValue(Number(ctrls[c].value));
            }
            var prop = mt_exResolve(lay, path);
            prop.expression = P.code;
            try { if (!err && prop.expressionError) err = lay.name + ": " + prop.expressionError; } catch (eE) {}
            n++;
        }
        mt_end();
        if (!n) return inflect_err(P.path && P.path.length ? "Nessun layer selezionato ha la proprietà giusta. Seleziona la proprietà nella timeline." : "Seleziona nella timeline la proprietà su cui metterla.");
        return inflect_ok({ layers: n, skipped: skipped, exprError: err });
    } catch (e) { mt_end(); return inflect_err(e); }
}

/* Cambia un controllo sui layer selezionati che lo hanno. */
function inflect_exprSetValue(name, value) {
    try {
        var comp = inflect_activeComp();
        var L = comp ? comp.selectedLayers : [], n = 0;
        mt_begin("Valore dell'espressione");
        for (var i = 0; i < L.length; i++) {
            var e = mt_exEffect(L[i], name);
            if (!e) continue;
            var v = e.property(1);
            if (v.numKeys > 0) v.setValueAtTime(comp.time, Number(value)); else v.setValue(Number(value));
            n++;
        }
        mt_end();
        return inflect_ok({ layers: n });
    } catch (e) { mt_end(); return inflect_err(e); }
}

/* Toglie l'espressione con quell'id dai layer selezionati, e i suoi controlli (nome che inizia con prefix). */
function inflect_exprRemove(id, prefix) {
    try {
        var comp = inflect_activeComp();
        var L = comp ? comp.selectedLayers : [], n = 0;
        var key = '"id":' + inflect_quote(id);
        mt_begin("Togli l'espressione");
        for (var i = 0; i < L.length; i++) {
            var found = [];
            mt_exWalk(L[i], function (q) {
                var s = String(q.expression || "");
                if (s.indexOf(MT_EX_MARK) === 0 && s.split(/\r?\n/)[0].indexOf(key) >= 0) found.push(mt_exPath(q));
            }, { n: 3000 });
            for (var f = 0; f < found.length; f++) { var p = mt_exResolve(L[i], found[f]); if (p) { p.expression = ""; n++; } }
            var fx = L[i].property("ADBE Effect Parade");
            if (fx && prefix) for (var k = fx.numProperties; k >= 1; k--) if (String(fx.property(k).name).indexOf(prefix) === 0) fx.property(k).remove();
        }
        mt_end();
        return inflect_ok({ removed: n });
    } catch (e) { mt_end(); return inflect_err(e); }
}
