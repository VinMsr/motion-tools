/* -------------------------------------------------- colori del progetto -- */
/*
 * Legge i colori di solidi, testi, forme, effetti e stili dei livelli, e lo sfondo delle comp.
 * Colori uguali (stesso esadecimale a 8 bit) diventano una voce sola. Sostituire rilegge lo stesso
 * ambito e cambia ogni punto con quel colore, compresi i keyframe che lo hanno, in un solo Cmd+Z.
 * Ambito: "sel" (layer selezionati), "comp" (comp attiva), "project" (tutte le comp e tutti i solidi).
 */

function mt_colHex(c) {
    var s = "#";
    for (var i = 0; i < 3; i++) {
        var v = Math.max(0, Math.min(255, Math.round(Number(c[i]) * 255)));
        s += (v < 16 ? "0" : "") + v.toString(16).toUpperCase();
    }
    return s;
}

function mt_colFromHex(hex, alpha) {
    var h = String(hex).replace(/^#/, "");
    if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new Error("Colore non valido: " + hex);
    return [parseInt(h.substr(0, 2), 16) / 255, parseInt(h.substr(2, 2), 16) / 255, parseInt(h.substr(4, 2), 16) / 255, alpha === undefined ? 1 : alpha];
}

/* Che cosa e' una proprieta' colore, dal percorso: forma, effetto, stile, testo. */
function mt_colKind(p) {
    var q = p, guard = 0;
    while (q && q.propertyDepth > 0 && guard++ < 30) {
        var mn = String(q.matchName);
        if (mn === "ADBE Root Vectors Group") return "shape";
        if (mn === "ADBE Effect Parade") return "effect";
        if (mn === "ADBE Layer Styles") return "style";
        if (mn === "ADBE Text Properties") return "text";
        q = q.propertyGroup(1);
    }
    return "other";
}

/*
 * Un colore conta solo se si vede: niente effetti, forme o stili spenti (un gruppo con enabled false
 * lungo il percorso), niente proprieta' degli animatori di testo e degli stili del livello mai usate
 * (After Effects le tiene tutte pronte, con i loro colori di partenza).
 */
function mt_colVisible(p, kind) {
    var q = p, guard = 0;
    while (q && q.propertyDepth > 0 && guard++ < 30) {
        try { if (q.canSetEnabled && q.enabled === false) return false; } catch (e) {}
        q = q.propertyGroup(1);
    }
    if (kind === "text" || kind === "style") {
        var used = false;
        try { used = p.isModified || p.numKeys > 0 || !!p.expression; } catch (e2) { used = false; }
        if (!used) return false;
    }
    return true;
}

/* Layer che non fanno parte del lavoro: livelli guida e i layer di servizio di Motion Tools (falloff, controlli). */
function mt_colSkipLayer(lay) {
    try { if (lay.guideLayer) return true; } catch (e) {}
    try { if (mt_isFalloff(lay) || mt_isCtrl(lay)) return true; } catch (e2) {}
    return false;
}

function mt_colWhat(p, kind) {
    var g = "";
    try { g = p.propertyGroup(1).name; } catch (e) {}
    var k = { shape: "Forma", effect: "Effetto", style: "Stile", text: "Testo", other: "" }[kind] || "";
    var parts = [];
    if (k) parts.push(k);
    if (g && g !== p.name) parts.push(g);
    parts.push(p.name);
    return parts.join(", ");
}

function mt_colScope(scope) {
    var comp = inflect_activeComp(), out = { comps: [], solids: [] };
    if (scope === "project") {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem) out.comps.push({ comp: it, layers: null });
            else { try { if (it.mainSource instanceof SolidSource) out.solids.push(it); } catch (e) {} }
        }
    } else if (comp) {
        out.comps.push({ comp: comp, layers: scope === "sel" ? comp.selectedLayers : null, bg: scope !== "sel" });
    }
    return out;
}

/*
 * Visita ogni colore dell'ambito. fn(hex, use) riceve, per ogni punto:
 * { kind, layer, comp, what, anim, expr, set(newRGB) }. set cambia solo il valore che ha quel colore.
 */
function mt_colEach(scope, fn) {
    var S = mt_colScope(scope), seenSolid = {};
    var solid = function (item, layer, comp) {
        if (seenSolid[item.id]) return;
        seenSolid[item.id] = true;
        var c = item.mainSource.color;
        fn(mt_colHex(c), { kind: "solid", layer: layer ? layer.name : item.name, idx: layer ? layer.index : 0, comp: comp ? comp.name : "", what: "Solido", anim: false, expr: false,
            set: function (rgb) { item.mainSource.color = [rgb[0], rgb[1], rgb[2]]; } });
    };
    for (var s = 0; s < S.solids.length; s++) solid(S.solids[s], null, null);
    for (var ci = 0; ci < S.comps.length; ci++) {
        var comp = S.comps[ci].comp, L = S.comps[ci].layers;
        if (S.comps[ci].bg || L === null) {
            (function (cc) {
                fn(mt_colHex(cc.bgColor), { kind: "comp", layer: cc.name, comp: cc.name, what: "Sfondo della comp", anim: false, expr: false,
                    set: function (rgb) { cc.bgColor = [rgb[0], rgb[1], rgb[2]]; } });
            })(comp);
        }
        var layers = [];
        if (L === null) { for (var li = 1; li <= comp.numLayers; li++) layers.push(comp.layer(li)); }
        else for (var lj = 0; lj < L.length; lj++) layers.push(L[lj]);
        for (var k = 0; k < layers.length; k++) mt_colLayer(layers[k], comp, fn, solid);
    }
}

function mt_colLayer(lay, comp, fn, solid) {
    if (mt_colSkipLayer(lay)) return;
    try { if (lay.source && lay.source.mainSource instanceof SolidSource) solid(lay.source, lay, comp); } catch (eS) {}
    if (lay instanceof TextLayer) mt_colText(lay, comp, fn);
    mt_exWalk(lay, function (p) {
        if (p.propertyValueType !== PropertyValueType.COLOR) return;
        var kind = mt_colKind(p);
        if (!mt_colVisible(p, kind)) return;
        var what = mt_colWhat(p, kind), expr = false;
        try { expr = !!(p.expressionEnabled && p.expression); } catch (eE) {}
        if (p.numKeys > 0) {
            var seen = {};
            for (var q = 1; q <= p.numKeys; q++) {
                var hx = mt_colHex(p.keyValue(q));
                if (seen[hx]) continue;
                seen[hx] = true;
                (function (prop, hex0) {
                    fn(hex0, { kind: kind, layer: lay.name, idx: lay.index, comp: comp.name, what: what, anim: true, expr: expr,
                        set: function (rgb) {
                            for (var z = 1; z <= prop.numKeys; z++) {
                                var kv = prop.keyValue(z);
                                if (mt_colHex(kv) === hex0) prop.setValueAtKey(z, [rgb[0], rgb[1], rgb[2], kv.length > 3 ? kv[3] : 1]);
                            }
                        } });
                })(p, hx);
            }
        } else {
            var v = p.value;
            (function (prop, v0) {
                fn(mt_colHex(v0), { kind: kind, layer: lay.name, idx: lay.index, comp: comp.name, what: what, anim: false, expr: expr,
                    set: function (rgb) { prop.setValue([rgb[0], rgb[1], rgb[2], v0.length > 3 ? v0[3] : 1]); } });
            })(p, v);
        }
    }, { n: 4000 });
}

/* Riempimento e traccia del testo, anche nei keyframe di Testo sorgente. */
function mt_colText(lay, comp, fn) {
    var st = null;
    try { st = lay.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) { return; }
    if (!st) return;
    var docs = [];
    if (st.numKeys > 0) { for (var k = 1; k <= st.numKeys; k++) docs.push({ k: k, d: st.keyValue(k) }); }
    else docs.push({ k: 0, d: st.value });
    var parts = [["fillColor", "applyFill", "Testo, riempimento"], ["strokeColor", "applyStroke", "Testo, traccia"]];
    for (var p = 0; p < parts.length; p++) {
        var seen = {};
        for (var i = 0; i < docs.length; i++) {
            var d = docs[i].d, on = true;
            try { on = d[parts[p][1]] !== false; } catch (eA) {}
            if (!on) continue;
            var c = null;
            try { c = d[parts[p][0]]; } catch (eC) { c = null; }
            if (!c) continue;
            var hx = mt_colHex(c);
            if (seen[hx]) continue;
            seen[hx] = true;
            (function (field, hex0) {
                fn(hex0, { kind: "text", layer: lay.name, idx: lay.index, comp: comp.name, what: parts[p][2], anim: st.numKeys > 0, expr: !!st.expression,
                    set: function (rgb) {
                        if (st.numKeys > 0) {
                            for (var z = 1; z <= st.numKeys; z++) {
                                var dz = st.keyValue(z);
                                if (dz[field] && mt_colHex(dz[field]) === hex0) { dz[field] = [rgb[0], rgb[1], rgb[2]]; st.setValueAtKey(z, dz); }
                            }
                        } else {
                            var d0 = st.value;
                            d0[field] = [rgb[0], rgb[1], rgb[2]];
                            st.setValue(d0);
                        }
                    } });
            })(parts[p][0], hx);
        }
    }
}

/* L'elenco: un colore per voce, con i punti in cui si trova. */
function inflect_colorsRead(scope) {
    try {
        var comp = inflect_activeComp();
        if (scope !== "project" && !comp) return inflect_ok({ colors: [], total: 0, comp: "" });
        var map = {}, order = [], total = 0;
        mt_colEach(scope, function (hex, u) {
            var c = map[hex];
            if (!c) { c = map[hex] = { hex: hex, n: 0, kinds: {}, anim: false, expr: false, uses: [] }; order.push(c); }
            c.n++; total++;
            c.kinds[u.kind] = (c.kinds[u.kind] || 0) + 1;
            if (u.anim) c.anim = true;
            if (u.expr) c.expr = true;
            if (c.uses.length < 40) c.uses.push({ layer: u.layer, comp: u.comp, what: u.what, anim: u.anim });
        });
        order.sort(function (a, b) { return b.n - a.n; });
        return inflect_ok({ colors: order, total: total, comp: comp ? comp.name : "" });
    } catch (e) { return inflect_err(e + (e.line ? " (riga " + e.line + " di host.jsx)" : "")); }
}

/* Cambia un colore in ogni punto dell'ambito, in un solo passo da annullare. */
function inflect_colorsReplace(scope, fromHex, toHex) {
    try {
        var rgb = mt_colFromHex(toHex), n = 0, err = "";
        fromHex = String(fromHex).toUpperCase();
        mt_begin("Cambia il colore " + fromHex);
        var todo = [];
        mt_colEach(scope, function (hex, u) { if (hex === fromHex) todo.push(u); });
        for (var i = 0; i < todo.length; i++) {
            try { todo[i].set(rgb); n++; } catch (e1) { if (!err) err = todo[i].layer + ", " + todo[i].what + ": " + e1 + (e1.line ? " (riga " + e1.line + ")" : ""); }
        }
        mt_end();
        return inflect_ok({ changed: n, skipped: todo.length - n, error: err });
    } catch (e) { mt_end(); return inflect_err(e + (e.line ? " (riga " + e.line + " di host.jsx)" : "")); }
}

/* Seleziona nella comp attiva i layer che usano il colore. */
function inflect_colorsSelect(scope, hex) {
    try {
        var comp = inflect_activeComp();
        if (!comp) return inflect_err("Apri una composizione.");
        var idx = {}, n = 0;
        hex = String(hex).toUpperCase();
        mt_colEach(scope === "project" ? "comp" : scope, function (h, u) { if (h === hex && u.idx) idx[u.idx] = true; });
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i), on = !!idx[i];
            L.selected = on;
            if (on) n++;
        }
        return inflect_ok({ layers: n });
    } catch (e) { return inflect_err(e); }
}
