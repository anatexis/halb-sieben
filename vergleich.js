"use strict";
/* Bildpunkte in Einheiten der Bildflächenbreite, unabhängig von der Fenstergröße.
   Zwei gemeinsame Landmarken bestimmen eine Ähnlichkeitstransformation B → A. */
(function (root) {
  function ausrichten(ziel, quelle) {
    const p = {x: quelle[1].x - quelle[0].x, y: quelle[1].y - quelle[0].y};
    const q = {x: ziel[1].x - ziel[0].x, y: ziel[1].y - ziel[0].y};
    const lp = Math.hypot(p.x, p.y), lq = Math.hypot(q.x, q.y);
    if (lp < .05 || lq < .05) return null;
    const scale = lq / lp;
    const rad = Math.atan2(p.x*q.y - p.y*q.x, p.x*q.x + p.y*q.y);
    const winkel = rad * 180 / Math.PI;
    if (scale < .5 || scale > 2 || Math.abs(winkel) > 20) return null;
    const a = scale * Math.cos(rad), b = scale * Math.sin(rad);
    return {scale, winkel, x: ziel[0].x - a*quelle[0].x + b*quelle[0].y,
      y: ziel[0].y - b*quelle[0].x - a*quelle[0].y};
  }

  function ausLandmarken(a, b, pa, pb) {
    if (!a || !b || !pa || !pb) return null;
    const ratio = a.hoehe_px / a.breite_px;
    const punkte = (foto, marken) => {
      const r = foto.hoehe_px / foto.breite_px, s = Math.min(1, ratio / r);
      return [marken.baum, marken.lampe].map(p => ({
        x: (1-s)/2 + s*p.x, y: (ratio-s*r)/2 + s*p.y
      }));
    };
    return ausrichten(punkte(a, pa), punkte(b, pb));
  }

  function zeitrafferAusrichten(fotos, landmarken = {}) {
    const identitaet = () => ({x:0,y:0,scale:1,winkel:0});
    const vorbereitet = fotos.filter(f => landmarken[f.id]);
    // Eine Aufnahme nahe der übrigen Bildlagen verhindert, dass ein Ausreißer
    // das gesamte Jahr bestimmt. Die Referenz bleibt für die ganze Serie fest.
    const abstand = (a,b) => ["baum","lampe"].reduce((sum,name) => sum
      + (landmarken[a.id][name].x-landmarken[b.id][name].x)**2
      + (landmarken[a.id][name].y-landmarken[b.id][name].y)**2, 0);
    let referenz = vorbereitet[0] || fotos[0];
    let minimum = Infinity;
    for (const f of vorbereitet) {
      const summe = vorbereitet.reduce((sum,g) => sum + abstand(f,g), 0);
      if (summe < minimum) { minimum = summe; referenz = f; }
    }
    const ratio = referenz ? referenz.hoehe_px/referenz.breite_px : .75;
    const ausrichtungen = Object.fromEntries(fotos.map(f => [f.id,
      ausLandmarken(referenz,f,landmarken[referenz.id],landmarken[f.id]) || identitaet()]));
    // Größtes zentriertes Rechteck im gemeinsamen Ausschnitt. Seine Ecken
    // werden zurück ins jeweilige Foto gerechnet; Rotation zählt dabei mit.
    let anteil = 1;
    for (const f of fotos) {
      const t = ausrichtungen[f.id], rad = t.winkel*Math.PI/180;
      const c = Math.cos(rad)/t.scale, s = Math.sin(rad)/t.scale;
      const x = c*(.5-t.x) + s*(ratio/2-t.y);
      const y = -s*(.5-t.x) + c*(ratio/2-t.y);
      const r = f.hoehe_px/f.breite_px, breite = Math.min(1,ratio/r), hoehe = breite*r;
      const randX = Math.min(x-(1-breite)/2,(1+breite)/2-x);
      const randY = Math.min(y-(ratio-hoehe)/2,(ratio+hoehe)/2-y);
      anteil = Math.min(anteil, randX/(Math.abs(c)*.5+Math.abs(s)*ratio/2),
        randY/(Math.abs(s)*.5+Math.abs(c)*ratio/2));
    }
    // Bei fehlender gemeinsamer Bildmitte bleibt die Ausrichtung nutzbar;
    // ein gemeinsamer Ausschnitt ist in diesem Sonderfall nicht möglich.
    const zoom = anteil > 0 ? 1/anteil * (anteil < 1 ? 1.002 : 1) : 1;
    for (const t of Object.values(ausrichtungen)) {
      t.x = (1-zoom)/2 + zoom*t.x;
      t.y = ratio*(1-zoom)/2 + zoom*t.y;
      t.scale *= zoom;
    }
    return {referenz:referenz?.id || null,ratio,zoom,ausrichtungen};
  }

  function initialisiere() {
    const $ = s => document.querySelector(s);
    const flaeche = $("#vergleich-flaeche"), bildB = $("#vergleich-bild-b");
    const regler = $("#vergleich-regler"), status = $("#ausrichtung-status");
    const anleitung = $("#vergleich-anleitung");
    const marken = $("#vergleich-marken");
    const identitaet = () => ({x:0, y:0, scale:1, winkel:0});
    const standard = new Map(window.DATEN.fotos.filter(f=>f.art === "standard").map(f=>[f.id,f]));
    const sammlung = new Map(), entfernt = new Set(), lokalePaare = new Set();
    const sammlungKey = "halb-sieben:vergleiche:v1";
    const speicherstatus = $("#vergleich-speicherstatus");
    const paarKey = (a,b) => JSON.stringify([a,b]);
    const projekt = window.PROJEKT_SPEICHER;
    const projektOffen = new Map();
    let projektKette = Promise.resolve();
    function projektStatus() {
      const offen = [...projektOffen.values()];
      const laeuft = offen.some(op => !op.fehler);
      $("#vergleich-projektstatus").textContent = laeuft
        ? "Ausrichtung wird im Projekt gespeichert …"
        : offen.length ? "Speichern im Projekt fehlgeschlagen. Die Änderung ist noch nicht im Projekt gespeichert; bitte erneut versuchen."
        : "Automatisch im Projekt gespeichert. Beim nächsten Bauen und Hochladen wird diese Ausrichtung übernommen.";
      $("#vergleich-projekt-wiederholen").hidden = laeuft || !offen.length;
    }
    function imProjektSpeichern(eintrag, entfernen = false) {
      if (!projekt) return;
      // Kopie und Bildpaar beim Ereignis festhalten, auch wenn danach andere Fotos gewählt werden.
      const op = {eintrag: structuredClone(eintrag), entfernen, fehler:false};
      const key = paarKey(eintrag.a, eintrag.b);
      projektOffen.set(key, op);
      projektStatus();
      projektKette = projektKette.then(async () => {
        // Mehrere noch nicht gesendete Reglerwerte desselben Paars zusammenfassen.
        if (projektOffen.get(key) !== op) return;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        try {
          const antwort = await fetch(projekt.url, {
            method: entfernen ? "DELETE" : "POST",
            headers: {"Content-Type":"application/json", "X-Projekt-Token":projekt.token},
            body: JSON.stringify(op.eintrag), signal:controller.signal
          });
          if (!antwort.ok || (await antwort.json()).gespeichert !== true) throw new Error("Speichern fehlgeschlagen");
          if (projektOffen.get(key) === op) projektOffen.delete(key);
        } catch {
          op.fehler = true;
        } finally {
          clearTimeout(timeout);
          projektStatus();
        }
      });
    }
    if (projekt) {
      $("#vergleich-projekt").hidden = false;
      $("#vergleich-projektstatus").textContent = "Bearbeitungsmodus: Ausrichtungen werden automatisch direkt im Projekt gespeichert.";
      $("#vergleich-projekt-wiederholen").addEventListener("click", () => {
        for (const op of [...projektOffen.values()]) imProjektSpeichern(op.eintrag, op.entfernen);
      });
      window.addEventListener("beforeunload", e => {
        if (projektOffen.size) { e.preventDefault(); e.returnValue = ""; }
      });
    }

    const gueltig = (wert, r) => wert && [wert.x,wert.y,wert.scale,wert.winkel].every(Number.isFinite)
      && Math.abs(wert.x)<=1 && Math.abs(wert.y/r)<=1 && wert.scale>=.5 && wert.scale<=2 && Math.abs(wert.winkel)<=20;
    function uebernehmen(eintrag) {
      if (!eintrag || !standard.has(eintrag.a) || !standard.has(eintrag.b) || eintrag.a===eintrag.b) return;
      const foto = standard.get(eintrag.a);
      if (gueltig(eintrag.ausrichtung, foto.hoehe_px/foto.breite_px)) sammlung.set(paarKey(eintrag.a,eintrag.b),eintrag);
    }
    for (const e of window.DATEN.vergleiche || []) uebernehmen(e);
    try {
      const lokal = JSON.parse(localStorage.getItem(sammlungKey));
      if (lokal?.version===1 && Array.isArray(lokal.vergleiche)) {
        for (const e of lokal.vergleiche) {
          uebernehmen(e);
          if (e && sammlung.has(paarKey(e.a,e.b))) lokalePaare.add(paarKey(e.a,e.b));
        }
        for (const k of Array.isArray(lokal.entfernt) ? lokal.entfernt : []) {
          if (typeof k === "string") { entfernt.add(k); sammlung.delete(k); }
        }
      }
    } catch { /* Eine veröffentlichte Sammlung funktioniert auch ohne Browser-Speicher. */ }
    let t = identitaet(), ratio = .75, schluessel = "", aktuellesPaar = null, punkte = null, verfuegbar = false;
    function speicherWerkzeugeAktualisieren() {
      $("#vergleich-entfernen").disabled = !sammlung.has(aktuellesPaar) || !!punkte;
    }
    function sammlungSpeichern() {
      try {
        localStorage.setItem(sammlungKey,JSON.stringify({version:1,vergleiche:[...sammlung.values()],entfernt:[...entfernt]}));
        return true;
      } catch { return false; }
    }
    $("#vergleich-entfernen").addEventListener("click", () => {
      const [a,b] = JSON.parse(aktuellesPaar);
      sammlung.delete(aktuellesPaar); entfernt.add(aktuellesPaar); lokalePaare.delete(aktuellesPaar);
      try { localStorage.removeItem(schluessel); } catch { /* Für diese Sitzung bleibt die Entfernung wirksam. */ }
      t = ausLandmarken(standard.get(a), standard.get(b), window.DATEN.landmarken?.[a], window.DATEN.landmarken?.[b]) || identitaet();
      anwenden();
      sammlungSpeichern(); speicherWerkzeugeAktualisieren();
      speicherstatus.textContent = projekt ? "Gespeicherte Feinjustage entfernt."
        : "Gespeicherte Feinjustage entfernt. Auch diese Änderung wird erst nach Export, Neubau und Veröffentlichung für andere sichtbar.";
      imProjektSpeichern({a,b}, true);
    });
    $("#vergleiche-export").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify({version:1,vergleiche:[...sammlung.values()]},null,2)+"\n"],{type:"application/json"});
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href=url; a.download="vergleiche.json"; document.body.append(a); a.click(); a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
      speicherstatus.textContent = "Sammlung exportiert. vergleiche.json im Projektordner ablegen, die Website neu bauen und veröffentlichen.";
    });
    function speichern() {
      if (!verfuegbar || punkte) return;
      const [a,b] = JSON.parse(aktuellesPaar);
      sammlung.set(aktuellesPaar, {a,b,ausrichtung:{...t}});
      entfernt.delete(aktuellesPaar); lokalePaare.add(aktuellesPaar);
      const dauerhaft = sammlungSpeichern();
      // Alten Feinjustage-Speicher für bestehende Browser weiterführen.
      try { localStorage.setItem(schluessel, JSON.stringify(t)); } catch { /* Sammlung meldet Speicherfehler. */ }
      speicherWerkzeugeAktualisieren();
      imProjektSpeichern(sammlung.get(aktuellesPaar));
      speicherstatus.textContent = projekt
        ? dauerhaft ? "Vergleich automatisch in diesem Browser gespeichert." : "Der Browser-Speicher ist nicht verfügbar. Den Stand im Projekt zeigt die Anzeige darunter."
        : dauerhaft ? "Vergleich automatisch in diesem Browser gespeichert. Für andere Besucher die Ausrichtungen exportieren und mit der Website veröffentlichen."
        : "Vergleich nur für diese Sitzung gespeichert. Der Browser-Speicher ist nicht verfügbar; bitte die Sammlung exportieren.";
    }
    function anwenden() {
      bildB.style.transform = `translate(${t.x*100}%, ${t.y/ratio*100}%) rotate(${t.winkel}deg) scale(${t.scale})`;
      const werte = {x:t.x*100, y:t.y/ratio*100, scale:t.scale*100, winkel:t.winkel};
      for (const [name, wert] of Object.entries(werte)) {
        $("#ausrichtung-"+name).value = wert;
        $("#ausrichtung-"+name+"-wert").textContent = `${Number(wert.toFixed(1)).toLocaleString("de-AT")}${name === "winkel" ? "°" : " %"}`;
      }
    }
    function ende() {
      punkte = null;
      flaeche.classList.remove("markiert-a", "markiert-b");
      marken.replaceChildren();
      anleitung.hidden = true;
      $("#ausrichtung-abbrechen").hidden = true;
      regler.disabled = !verfuegbar;
      for (const name of ["x", "y", "scale", "winkel"]) $("#ausrichtung-"+name).disabled = !verfuegbar;
      speicherWerkzeugeAktualisieren();
    }
    function teilung() {
      flaeche.style.setProperty("--teilung", regler.value + "%");
      regler.setAttribute("aria-valuetext", `${regler.value} Prozent erster Morgen, ${100-Number(regler.value)} Prozent zweiter Morgen`);
    }
    regler.addEventListener("input", teilung);
    teilung();
    $("#ausrichtung-start").addEventListener("click", () => {
      if (!verfuegbar) return;
      punkte = [];
      speicherWerkzeugeAktualisieren();
      marken.replaceChildren();
      flaeche.classList.add("markiert-a"); flaeche.classList.remove("markiert-b");
      regler.disabled = true;
      for (const name of ["x", "y", "scale", "winkel"]) $("#ausrichtung-"+name).disabled = true;
      $("#ausrichtung-abbrechen").hidden = false;
      status.textContent = "Erster Morgen: Punkt 1 anklicken, zum Beispiel eine feste Stelle am Baumstamm.";
      anleitung.textContent = status.textContent; anleitung.hidden = false;
      flaeche.scrollIntoView({block:"center", behavior:"instant"});
    });
    $("#ausrichtung-abbrechen").addEventListener("click", () => { ende(); status.textContent = "Abgebrochen. Die bisherige Ausrichtung bleibt erhalten."; });
    $("#ausrichtung-zurueck").addEventListener("click", () => {
      ende(); t = identitaet(); anwenden(); speichern(); status.textContent = "Ausrichtung zurückgesetzt.";
    });
    flaeche.addEventListener("click", e => {
      if (!punkte) return;
      const box = flaeche.getBoundingClientRect();
      const p = {x:(e.clientX-box.left)/box.width, y:(e.clientY-box.top)/box.width};
      // Bei anderem Bildformat liegen schwarze Balken außerhalb des Fotos.
      const img = punkte.length < 2 ? $("#vergleich-bild-a") : bildB;
      const bildRatio = img.naturalHeight / img.naturalWidth;
      const w = Math.min(1, ratio / bildRatio), h = Math.min(ratio, bildRatio);
      if (!img.complete || !img.naturalWidth || p.x < (1-w)/2 || p.x > (1+w)/2 || p.y < (ratio-h)/2 || p.y > (ratio+h)/2) {
        status.textContent = "Bitte eine Stelle innerhalb des geladenen Fotos markieren.";
        anleitung.textContent = status.textContent; return;
      }
      punkte.push(p);
      if (punkte.length === 2) {
        flaeche.classList.remove("markiert-a"); flaeche.classList.add("markiert-b");
        marken.replaceChildren();
        status.textContent = "Zweiter Morgen: dieselbe Stelle wie Punkt 1 anklicken.";
      } else if (punkte.length === 4) {
        const berechnet = ausrichten(punkte.slice(0,2), punkte.slice(2));
        ende();
        if (!berechnet || Math.abs(berechnet.x) > 1 || Math.abs(berechnet.y/ratio) > 1) {
          status.textContent = "Die Punkte passen nicht gut zusammen. Wähle zwei weiter auseinanderliegende Stellen in derselben Reihenfolge. Die bisherige Ausrichtung bleibt erhalten.";
        } else {
          t = berechnet; anwenden();
          status.textContent = "An zwei Punkten ausgerichtet. Ziehe die Trennlinie zum Prüfen; mit den Reglern kannst du nachjustieren.";
          speichern();
        }
      } else {
        const punkt = document.createElement("span"); punkt.className = "vergleich-punkt";
        punkt.style.left = p.x*100+"%"; punkt.style.top = p.y/ratio*100+"%"; punkt.textContent = "1";
        marken.append(punkt);
        status.textContent = punkte.length === 1
          ? "Erster Morgen: Punkt 2 anklicken, möglichst weit von Punkt 1 entfernt."
          : "Zweiter Morgen: dieselbe Stelle wie Punkt 2 anklicken.";
      }
      if (punkte) anleitung.textContent = status.textContent;
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && punkte) {
        ende(); status.textContent = "Abgebrochen. Die bisherige Ausrichtung bleibt erhalten.";
        $("#ausrichtung-start").focus();
      }
    });
    for (const name of ["x", "y", "scale", "winkel"]) {
      $("#ausrichtung-"+name).addEventListener("input", e => {
        const v = Number(e.target.value);
        t[name] = name === "winkel" ? v : name === "y" ? v/100*ratio : v/100;
        anwenden(); status.textContent = "Ausrichtung manuell angepasst."; speichern();
      });
    }
    return {
      setzePaar(a, b) {
        verfuegbar = !!a && !!b && a.id !== b.id;
        ratio = a?.hoehe_px && a?.breite_px ? a.hoehe_px/a.breite_px : .75;
        flaeche.style.aspectRatio = `1 / ${ratio}`;
        flaeche.hidden = !a || !b;
        aktuellesPaar = paarKey(a?.id,b?.id);
        schluessel = "halb-sieben:ausrichtung:v1:"+aktuellesPaar;
        const vorlage = ausLandmarken(a, b, window.DATEN.landmarken?.[a?.id], window.DATEN.landmarken?.[b?.id]);
        t = {...(sammlung.get(aktuellesPaar)?.ausrichtung || vorlage || identitaet())};
        try {
          const alt = JSON.parse(localStorage.getItem(schluessel));
          if (!lokalePaare.has(aktuellesPaar) && gueltig(alt,ratio)) t = alt;
        } catch { /* Ohne Browser-Speicher bleibt die Feinjustage für diese Sitzung nutzbar. */ }
        ende(); anwenden();
        $("#ausrichtung-start").disabled = $("#ausrichtung-zurueck").disabled = !verfuegbar;
        status.textContent = verfuegbar && sammlung.has(aktuellesPaar) ? "Gespeicherte Ausrichtung geladen. Änderungen werden automatisch gespeichert." : verfuegbar && vorlage ? "An Baum und Lampe vorausgerichtet. Bei Bedarf mit den Reglern nachjustieren oder eigene Punkte markieren." : verfuegbar ? "Bei Bedarf feste Bildpunkte markieren oder das rechte Bild mit den Reglern ausrichten." : "Wähle zwei unterschiedliche Fotos zum Ausrichten.";
        speicherstatus.textContent = sammlung.has(aktuellesPaar)
          ? "Für dieses Bildpaar gibt es eine gespeicherte Ausrichtung. Änderungen werden automatisch in diesem Browser gespeichert."
          : "Ausrichtungen und Regleränderungen werden automatisch in diesem Browser gespeichert.";
      }
    };
  }
  if (typeof module !== "undefined" && module.exports) module.exports = {ausrichten, ausLandmarken, zeitrafferAusrichten};
  else root.Vergleich = {ausrichten, ausLandmarken, zeitrafferAusrichten, initialisiere};
})(typeof window !== "undefined" ? window : globalThis);
