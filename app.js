"use strict";
/* Halb sieben über Wien – zeichnet alles aus window.DATEN (erzeugt von baue.py).
   Hier wird nichts berechnet, was die Sonne betrifft: Das macht sonne.py. */
(function () {
  const D = window.DATEN;
  const $ = (s) => document.querySelector(s);
  if (!D) {
    const p = document.createElement("p");
    p.className = "fehlt";
    p.textContent = "Keine Daten gefunden. Bitte zuerst „python baue.py“ ausführen und dann site/index.html öffnen.";
    $("main").replaceChildren(p);
    return;
  }

  // --- Farben ----------------------------------------------------------------

  const css = getComputedStyle(document.documentElement);
  const F = Object.fromEntries(["gold", "rosa", "text", "akzent", "nacht", "nacht-2"]
    .map((n) => [n, css.getPropertyValue("--" + n).trim()]));

  // Himmelsfarbe nach Sonnenhöhe (Grad). Dieselbe Skala für Karte, Legende und Kapitel 3.
  const HIMMEL = [
    { hoehe: -18, farbe: "#0e1528", name: "Nacht" },
    { hoehe: -12, farbe: "#18244a", name: "Astronomische Dämmerung" },
    { hoehe: -6, farbe: "#283d72", name: "Nautische Dämmerung" },
    { hoehe: -3, farbe: "#4c5b96", name: "Bürgerliche Dämmerung" },
    { hoehe: -0.83, farbe: "#d39a80", name: "Sonne am Horizont" },
    { hoehe: 6, farbe: "#5f7499", name: "Tag" },
  ];
  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const HR = HIMMEL.map((s) => hexRgb(s.farbe));
  const mische = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);

  function stopFarbe(stops, x) {
    if (x <= stops[0][0]) return stops[0][1];
    for (let k = 1; k < stops.length; k++) {
      if (x < stops[k][0]) {
        const [x0, c0] = stops[k - 1];
        const [x1, c1] = stops[k];
        return mische(c0, c1, (x - x0) / (x1 - x0));
      }
    }
    return stops[stops.length - 1][1];
  }

  // Farbstopps über die Uhrzeit eines Tages: wann die Sonne −18°, −12°, −6°, Horizont und +6° erreicht.
  function himmelStopps(t) {
    const [nacht, astro, naut, buerg, glut, tag] = HR;
    const s = [];
    const dazu = (m, c) => { if (m != null && (!s.length || m > s[s.length - 1][0])) s.push([m, c]); };
    const mitte = (a, b) => (a != null && b != null ? (a + b) / 2 : null);
    dazu(t.astronomisch_beginn, nacht);
    dazu(t.nautisch_beginn, astro);
    dazu(t.buergerlich_beginn, naut);
    dazu(mitte(t.buergerlich_beginn, t.aufgang), buerg);
    dazu(t.aufgang, glut);
    dazu(t.gold_morgen, tag);
    dazu(t.gold_abend, tag);
    dazu(t.untergang, glut);
    dazu(mitte(t.untergang, t.buergerlich_ende), buerg);
    dazu(t.buergerlich_ende, naut);
    dazu(t.nautisch_ende, astro);
    dazu(t.astronomisch_ende, nacht);
    return s.length ? s : [[0, tag]];
  }

  // --- Daten und Formate -------------------------------------------------------

  const TAG_MS = 864e5;
  const alsDatum = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const start = alsDatum(D.projekt.start);
  const tagNr = (iso) => Math.round((alsDatum(iso) - start) / TAG_MS);
  const tage = D.tage;
  const N = tage.length;
  const fotos = D.fotos;
  const fotoMitId = new Map(fotos.map((f) => [f.id, f]));
  const imJahr = (f) => { const i = tagNr(f.datum); return i >= 0 && i < N; };

  const format = (optionen) => new Intl.DateTimeFormat("de-AT", { timeZone: "UTC", ...optionen });
  const fLang = format({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const fDatum = format({ day: "numeric", month: "long", year: "numeric" });
  const fKurz = format({ day: "numeric", month: "short" });
  const fMonat = format({ month: "short" });
  const lang = (iso) => fLang.format(alsDatum(iso));
  const datum = (iso) => fDatum.format(alsDatum(iso));
  const kurz = (iso) => fKurz.format(alsDatum(iso));
  const monat = (iso) => fMonat.format(alsDatum(iso));

  const pad = (n) => String(n).padStart(2, "0");
  function uhr(min) {
    if (min == null) return "–";
    const m = Math.round(min);
    return `${Math.floor(m / 60)}:${pad(m % 60)}`;
  }
  const zahl = (x, stellen = 1) => x.toLocaleString("de-AT", { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
  const dauer = (min) => { const m = Math.round(min); return `${Math.floor(m / 60)} h ${m % 60} min`; };
  const RICHTUNGEN = ["Nord", "Nordnordost", "Nordost", "Ostnordost", "Ost", "Ostsüdost", "Südost", "Südsüdost",
    "Süd", "Südsüdwest", "Südwest", "Westsüdwest", "West", "Westnordwest", "Nordwest", "Nordnordwest"];
  const richtung = (az) => RICHTUNGEN[Math.round(az / 22.5) % 16];
  // Zwischen −0,83° und +0,5° sieht man die Sonnenscheibe auf dem Horizont sitzen (Lichtbrechung).
  function hoeheText(h) {
    if (h >= -0.83 && h < 0.5) return "genau am Horizont";
    return h >= 0 ? `${zahl(h)}° über dem Horizont` : `${zahl(-h)}° unter dem Horizont`;
  }
  function phase(h) {
    if (h >= -0.83) return "Die Sonne ist aufgegangen";
    if (h >= -6) return "Bürgerliche Dämmerung";
    if (h >= -12) return "Nautische Dämmerung";
    if (h >= -18) return "Astronomische Dämmerung";
    return "Nacht";
  }
  const bild = (f, groesse) => `bilder/${groesse}/${f.id}.jpg`;
  const [spStd, spMin] = D.spaziergang.split(":").map(Number);
  const spaziergang = spStd * 60 + spMin;

  function heuteNr() {
    const teile = new Intl.DateTimeFormat("en-CA", { timeZone: D.zeitzone || "Europe/Vienna",
      year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const p = Object.fromEntries(teile.map(t => [t.type, t.value]));
    return tagNr(`${p.year}-${p.month}-${p.day}`);
  }
  const monatsAnfaenge = () => tage.map((t, i) => (i === 0 || t.datum.endsWith("-01") ? i : -1)).filter((i) => i >= 0);

  // --- DOM-Helfer ------------------------------------------------------------------

  const SVGNS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs, eltern) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (eltern) eltern.appendChild(e);
    return e;
  }
  function svgText(eltern, x, y, text, attrs = {}) {
    const t = svg("text", { x, y, ...attrs }, eltern);
    t.textContent = text;
    return t;
  }
  function html(tag, attrs, eltern, text) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    if (eltern) eltern.appendChild(e);
    return e;
  }
  function neuesSvg(alt, W, H, attrs = {}) {
    const s = document.createElementNS(SVGNS, "svg");
    for (const k in attrs) s.setAttribute(k, attrs[k]);
    s.setAttribute("viewBox", `0 0 ${W} ${H}`);
    s.setAttribute("width", W);
    s.setAttribute("height", H);
    if (alt) alt.replaceWith(s);
    return s;
  }
  function pfad(punkte, sprung) {
    let d = "";
    let vorher = null;
    for (const p of punkte) {
      if (!p) { vorher = null; continue; }
      const neu = vorher == null || (sprung && sprung(vorher, p));
      d += `${neu ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      vorher = p;
    }
    return d;
  }
  function vorbereiten(canvas, W, H) {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  // --- Tooltip ---------------------------------------------------------------------

  const tip = $("#tooltip");
  function zeigeTip(x, y, bauen) {
    tip.replaceChildren();
    bauen(tip);
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    let links = x + 14;
    let oben = y + 14;
    if (links + r.width > innerWidth - 8) links = x - r.width - 14;
    if (oben + r.height > innerHeight - 8) oben = y - r.height - 14;
    tip.style.left = Math.max(8, links) + "px";
    tip.style.top = Math.max(8, oben) + "px";
  }
  const versteckeTip = () => { tip.hidden = true; };
  const tipFoto = (f) => (t) => {
    html("img", { src: bild(f, "klein"), alt: "" }, t);
    html("strong", {}, t, `${uhr(f.minute)} Uhr`);
    html("span", {}, t, datum(f.datum));
    html("span", { class: "leise" }, t, `Sonne ${hoeheText(f.sonne.hoehe)}`);
  };
  const tipText = (fett, ...zeilen) => (t) => {
    html("strong", {}, t, fett);
    zeilen.forEach((z) => html("span", {}, t, z));
  };

  // Punkte (Fotos) in einem Diagramm: Standard gefüllt, frei hohl, Highlight mit Ring.
  function zeichnePunkt(eltern, f, x, y) {
    const g = svg("g", {
      class: "punkt", tabindex: 0, role: "button",
      "aria-label": `Foto vom ${datum(f.datum)}, ${uhr(f.minute)} Uhr öffnen`,
      transform: `translate(${x.toFixed(1)},${y.toFixed(1)})`,
    }, eltern);
    if (f.highlight) svg("circle", { r: 10, class: "punkt-highlight" }, g);
    svg("circle", { r: 7, class: "punkt-ring" }, g);
    if (f.art === "standard") svg("circle", { r: 5, fill: f.farbe }, g);
    else svg("circle", { r: 4, fill: F.nacht, stroke: f.farbe, "stroke-width": 2.5 }, g);
    g.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); oeffne(f.id); }
    });
    g.addEventListener("focus", () => { const r = g.getBoundingClientRect(); zeigeTip(r.right, r.bottom, tipFoto(f)); });
    g.addEventListener("blur", versteckeTip);
    return { f, x, y, g };
  }

  // Maus und Finger: nächstes Foto im Umkreis von 16 px, sonst Fadenkreuz für den Tag.
  function interaktiv(s, W, punkte, tagBei, tagTip, fadenkreuz) {
    let aktiv = null;
    function lage(e) {
      const r = s.getBoundingClientRect();
      const k = W / r.width;
      return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
    }
    function naechster(mx, my) {
      let best = null;
      let bestD = 16 * 16;
      for (const p of punkte) {
        const d = (p.x - mx) ** 2 + (p.y - my) ** 2;
        if (d < bestD) { bestD = d; best = p; }
      }
      return best;
    }
    function markiere(p) {
      if (aktiv && aktiv !== p) aktiv.g.classList.remove("aktiv");
      aktiv = p;
      if (p) p.g.classList.add("aktiv");
    }
    s.addEventListener("pointermove", (e) => {
      const [mx, my] = lage(e);
      const p = naechster(mx, my);
      markiere(p);
      if (p) {
        fadenkreuz(null);
        s.style.cursor = "pointer";
        zeigeTip(e.clientX, e.clientY, tipFoto(p.f));
        return;
      }
      s.style.cursor = "";
      const i = tagBei(mx, my);
      fadenkreuz(i);
      if (i == null) versteckeTip();
      else zeigeTip(e.clientX, e.clientY, tagTip(i));
    });
    s.addEventListener("pointerleave", () => { markiere(null); fadenkreuz(null); versteckeTip(); });
    s.addEventListener("click", (e) => {
      const p = naechster(...lage(e));
      if (p) oeffne(p.f.id);
    });
  }

  // --- Einstieg --------------------------------------------------------------------------

  function einstieg() {
    const rueckwaerts = [...fotos].reverse();
    const f = rueckwaerts.find((x) => x.art === "standard") || rueckwaerts.find((x) => x.highlight) || rueckwaerts[0];
    const img = $("#held-bild");
    if (f) {
      img.addEventListener("load", () => img.classList.add("da"), { once: true });
      img.src = bild(f, "gross");
      img.alt = `Morgenhimmel über Wien am ${datum(f.datum)} um ${uhr(f.minute)} Uhr`;
      $("#held-quelle").textContent = `Foto vom ${datum(f.datum)}, ${uhr(f.minute)} Uhr`;
    }
    const i = heuteNr();
    const anzahl = fotos.length === 1 ? "1 Foto" : `${fotos.length} Fotos`;
    if (i >= 0 && i < N) {
      const t = tage[i];
      const abw = t.azimut_aufgang - 90;
      const lage = Math.abs(abw) < 2 ? "fast genau im Osten"
        : Math.abs(abw) < 15 ? `etwas ${abw < 0 ? "nördlich" : "südlich"} von Osten`
        : Math.abs(abw) < 22.5 ? `deutlich ${abw < 0 ? "nördlich" : "südlich"} von Osten`
        : abw < 0 ? "im Nordosten" : "im Südosten";
      $("#heute").textContent = `Heute geht die Sonne um ${uhr(t.aufgang)} Uhr auf, bei ${zahl(t.azimut_aufgang, 0)}°, ` +
        `${lage}. Um ${uhr(spaziergang)} Uhr steht sie ${hoeheText(t.hoehe_spaziergang)}. ` +
        `Tag ${i + 1} von ${N}, bisher ${anzahl}.`;
    } else {
      $("#heute").textContent = `Bisher ${anzahl}.`;
    }
    const erstellt = new Date(D.erstellt);
    $("#stand").textContent = "Stand: " + erstellt.toLocaleString("de-AT", { dateStyle: "long", timeStyle: "short" });
  }

  function beitraege() {
    const texte = D.texte || [];
    $("#beitraege").hidden = !texte.length;
    for (const text of texte) {
      const artikel = html("article", {}, $("#beitraege-liste"));
      html("time", {datetime:text.datum}, artikel, datum(text.datum));
      html("h3", {}, artikel, text.titel);
      html("p", {class:"beitragstext"}, artikel, text.text);
    }
  }

  // --- Jahresband und Zeitraffer ----------------------------------------------------------

  const alleBandTage = Object.keys(D.jahresband).filter((d) => { const i = tagNr(d); return i >= 0 && i < N; }).sort();
  let bandTage = [...alleBandTage];
  // Der Zeitraffer ist immer die Standardserie, unabhängig vom Filter des Farbbandes.
  const laufTage = alleBandTage.filter(d => fotoMitId.get(D.jahresband[d])?.art === "standard");
  const laufAusrichtung = window.Vergleich.zeitrafferAusrichten(
    laufTage.map(d => fotoMitId.get(D.jahresband[d])), D.landmarken);
  let auswahl = Math.max(0, laufTage.length - 1);

  function zeichneBand() {
    const W = $("#band-innen").clientWidth;
    const H = 160;
    const ctx = vorbereiten($("#band"), W, H);
    const breite = W / N;
    const x0 = (i) => Math.floor(i * breite);
    const x1 = (i) => Math.max(x0(i) + 1, Math.floor((i + 1) * breite));
    ctx.fillStyle = F["nacht-2"];
    ctx.fillRect(0, 0, W, H);
    for (const d of bandTage) {
      const f = fotoMitId.get(D.jahresband[d]);
      const i = tagNr(d);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      f.verlauf.forEach((c, k) => g.addColorStop(k / (f.verlauf.length - 1), c));
      ctx.globalAlpha = f.art === "standard" ? 1 : 0.8;
      ctx.fillStyle = g;
      ctx.fillRect(x0(i), 0, x1(i) - x0(i), H);
      if (f.art !== "standard") {
        ctx.fillStyle = F.text;
        ctx.fillRect(x0(i), H - 5, x1(i) - x0(i), 3);
      }
    }
    ctx.globalAlpha = 1;
    if (laufTage.length) {
      const i = tagNr(laufTage[auswahl]);
      ctx.strokeStyle = F.text;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x0(i) - 2.25, 0.75, x1(i) - x0(i) + 4.5, H - 1.5);
    }

    const w = vorbereiten($("#wolken"), W, 10);
    w.fillStyle = F["nacht-2"];
    w.fillRect(0, 0, W, 10);
    for (const d of bandTage) {
      const f = fotoMitId.get(D.jahresband[d]);
      if (!f.wetter) continue;
      const [r, g, b] = mische([28, 37, 64], [176, 184, 204], f.wetter.bewoelkung / 100);
      w.fillStyle = `rgb(${r},${g},${b})`;
      const i = tagNr(d);
      w.fillRect(x0(i), 0, x1(i) - x0(i), 10);
    }

    const monate = $("#band-monate");
    monate.replaceChildren();
    for (const i of monatsAnfaenge()) html("span", { style: `left:${x0(i)}px` }, monate, monat(tage[i].datum));
    const h = heuteNr();
    if (h >= 0 && h < N) html("span", { class: "heute", style: `left:${x0(h)}px` }, monate, "heute");
  }

  function bandInteraktion() {
    const c = $("#band");
    const tagAn = (e) => {
      const r = c.getBoundingClientRect();
      return tage[Math.floor(((e.clientX - r.left) / r.width) * N)];
    };
    c.addEventListener("pointermove", (e) => {
      const t = tagAn(e);
      if (!t) return versteckeTip();
      const id = bandTage.includes(t.datum) && D.jahresband[t.datum];
      c.style.cursor = id ? "pointer" : "";
      zeigeTip(e.clientX, e.clientY, id ? tipFoto(fotoMitId.get(id))
        : tipText(kurz(t.datum), `kein passendes Foto, Aufgang ${uhr(t.aufgang)} Uhr`));
    });
    c.addEventListener("pointerleave", versteckeTip);
    c.addEventListener("click", (e) => {
      const t = tagAn(e);
      const id = t && bandTage.includes(t.datum) && D.jahresband[t.datum];
      if (!id) return;
      const laufIndex = laufTage.indexOf(t.datum);
      if (laufIndex >= 0) {
        auswahl = laufIndex;
        $("#regler").value = auswahl;
        zeigeBuehne();
        zeichneBand();
      }
      oeffne(id);
    });
  }

  let vorne = $("#buehne-a");
  let hinten = $("#buehne-b");
  function zeigeBuehne() {
    const text = $("#buehne-text");
    if (!laufTage.length) {
      text.textContent = "Noch keine Standardfotos für den Zeitraffer.";
      for (const img of [vorne, hinten]) { img.onload = null; img.removeAttribute("src"); img.alt = ""; img.style.transform = ""; }
      $("#buehne").setAttribute("aria-disabled", "true");
      return;
    }
    $("#buehne").setAttribute("aria-disabled", "false");
    const d = laufTage[auswahl];
    const f = fotoMitId.get(D.jahresband[d]);
    text.textContent = `${lang(d)}, ${uhr(f.minute)} Uhr · Standardfoto`;
    $("#regler").setAttribute("aria-valuetext", `${datum(d)}, ${uhr(f.minute)} Uhr`);
    const ziel = bild(f, "gross");
    if (vorne.getAttribute("src") === ziel) { hinten.onload = null; return; }
    const naechstes = hinten;
    naechstes.onload = () => {
      if (laufTage[auswahl] !== d || naechstes !== hinten) return;
      const t = laufAusrichtung.ausrichtungen[f.id];
      naechstes.style.transform = `translate(${t.x*100}%, ${t.y/laufAusrichtung.ratio*100}%) rotate(${t.winkel}deg) scale(${t.scale})`;
      naechstes.classList.remove("versteckt");
      vorne.classList.add("versteckt");
      [vorne, hinten] = [naechstes, vorne];
    };
    naechstes.alt = `Morgenhimmel am ${datum(d)}`;
    naechstes.src = ziel;
  }

  let timer = null;
  function zeitraffer() {
    $("#buehne").style.aspectRatio = `1 / ${laufAusrichtung.ratio}`;
    const regler = $("#regler");
    const knopf = $("#abspielen");
    regler.max = Math.max(0, laufTage.length - 1);
    regler.value = auswahl;
    regler.disabled = laufTage.length < 2;
    knopf.disabled = laufTage.length < 2;
    const zeige = () => { regler.value = auswahl; zeigeBuehne(); zeichneBand(); };
    regler.addEventListener("input", () => { auswahl = Number(regler.value); zeigeBuehne(); zeichneBand(); });
    const stoppe = () => {
      clearInterval(timer);
      timer = null;
      knopf.setAttribute("aria-pressed", "false");
      knopf.textContent = "Abspielen";
    };
    $("#nur-standard").addEventListener("change", () => {
      bandTage = alleBandTage.filter(d => !$("#nur-standard").checked || fotoMitId.get(D.jahresband[d]).art === "standard");
      zeichneBand();
    });
    knopf.addEventListener("click", () => {
      if (timer) return stoppe();
      if (auswahl >= laufTage.length - 1) { auswahl = 0; zeige(); }
      knopf.setAttribute("aria-pressed", "true");
      knopf.textContent = "Anhalten";
      timer = setInterval(() => {
        if (auswahl >= laufTage.length - 1) return stoppe();
        auswahl += 1;
        zeige();
      }, 1100);
    });
    $("#buehne").addEventListener("click", () => {
      stoppe();
      if (laufTage.length) oeffne(D.jahresband[laufTage[auswahl]]);
    });
    $("#buehne").addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#buehne").click(); }
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) stoppe(); });
    zeigeBuehne();
  }

  // --- Karte: Tag × Uhrzeit ----------------------------------------------------------------

  const BEREICHE = { morgen: [180, 600, 60], tag: [0, 1440, 180], relativ: [-180, 180, 60] };
  let bereich = "morgen";

  function zeichneKarte() {
    const box = $("#karte");
    const W = box.clientWidth;
    const H = W < 640 ? 360 : 470;
    const R = { l: 44, r: 12, t: 16, b: 30 };
    const pw = W - R.l - R.r;
    const ph = H - R.t - R.b;
    const [y0, y1, schritt] = BEREICHE[bereich];
    const relativ = bereich === "relativ";
    const versatz = t => relativ ? t.aufgang : 0;
    const minutenText = m => m === 0 ? "0" : `${m < 0 ? "−" : "+"}${Math.abs(m)}`;
    $("#karte-hinweis").textContent = relativ
      ? "Minuten zum Sonnenaufgang: negative Werte liegen davor, positive danach. Die goldene Linie ist Minute 0."
      : "Uhrzeit vor Ort. Die goldene Linie zeigt den berechneten Sonnenaufgang.";
    const x = (i) => R.l + ((i + 0.5) / N) * pw;
    const y = (m) => R.t + ((m - y0) / (y1 - y0)) * ph;
    box.style.height = H + "px";

    // Himmel als Pixelbild: pro Tag eine Spalte, Farbe nach Sonnenhöhe zur jeweiligen Uhrzeit
    const c = $("#karte-himmel");
    const dpr = window.devicePixelRatio || 1;
    const iw = Math.round(pw * dpr);
    const ih = Math.round(ph * dpr);
    Object.assign(c, { width: iw, height: ih });
    Object.assign(c.style, { width: pw + "px", height: ph + "px", left: R.l + "px", top: R.t + "px" });
    const ctx = c.getContext("2d");
    const bildDaten = ctx.createImageData(iw, ih);
    const px = bildDaten.data;
    const spalte = new Uint8ClampedArray(ih * 3);
    let letzter = -1;
    for (let cx = 0; cx < iw; cx++) {
      const i = Math.min(N - 1, Math.floor((cx / iw) * N));
      if (i !== letzter) {
        const stopps = himmelStopps(tage[i]);
        for (let cy = 0; cy < ih; cy++) {
          const farbe = stopFarbe(stopps, y0 + ((cy + 0.5) / ih) * (y1 - y0) + versatz(tage[i]));
          spalte.set(farbe, cy * 3);
        }
        letzter = i;
      }
      for (let cy = 0; cy < ih; cy++) {
        const o = (cy * iw + cx) * 4;
        px[o] = spalte[cy * 3];
        px[o + 1] = spalte[cy * 3 + 1];
        px[o + 2] = spalte[cy * 3 + 2];
        px[o + 3] = 255;
      }
    }
    ctx.putImageData(bildDaten, 0, 0);

    const s = neuesSvg($("#karte-svg"), W, H, { id: "karte-svg", role: "img", "aria-labelledby": "karte-titel" });
    const clip = svg("clipPath", { id: "karte-clip" }, svg("defs", {}, s));
    svg("rect", { x: R.l, y: R.t, width: pw, height: ph }, clip);

    for (let m = Math.ceil(y0 / schritt) * schritt; m <= y1; m += schritt) {
      svg("line", { x1: R.l, x2: W - R.r, y1: y(m), y2: y(m), class: "gitter" }, s);
      svgText(s, R.l - 8, y(m) + 4, relativ ? minutenText(m) : uhr(m), { class: "achse-text", "text-anchor": "end" });
    }
    for (const i of monatsAnfaenge()) {
      const xm = R.l + (i / N) * pw;
      svg("line", { x1: xm, x2: xm, y1: R.t + ph, y2: R.t + ph + 6, class: "gitter-stark" }, s);
      svgText(s, xm + 3, H - 8, monat(tage[i].datum), { class: "achse-text" });
    }

    const inhalt = svg("g", { "clip-path": "url(#karte-clip)" }, s);
    if (!relativ && spaziergang > y0 && spaziergang < y1) {
      svg("line", { x1: R.l, x2: W - R.r, y1: y(spaziergang), y2: y(spaziergang), class: "spaziergang" }, inhalt);
      svgText(s, W - R.r - 4, y(spaziergang) + 16, `${uhr(spaziergang)} Uhr`, { class: "marke-text dunkel", "text-anchor": "end" });
    }
    const sprung = (a, b) => Math.abs(a.m - b.m) > 30;
    const linie = (schluessel, klasse) => {
      const punkte = tage.map((t, i) => (t[schluessel] == null || versatz(t) == null ? null
        : { x: x(i), y: y(t[schluessel] - versatz(t)), m: t[schluessel] - versatz(t) }));
      svg("path", { d: pfad(punkte, sprung), class: klasse }, inhalt);
    };
    linie("aufgang", "linie-gold");
    if (bereich === "tag") linie("untergang", "linie-rosa");

    // Zeitumstellung beschriften
    for (let i = 1; i < N; i++) {
      const a = tage[i - 1].aufgang;
      const b = tage[i].aufgang;
      if (relativ || a == null || b == null || Math.abs(a - b) < 30) continue;
      const ym = y((a + b) / 2);
      if (W >= 640 && ym > R.t + 10 && ym < R.t + ph - 4) {  // schmal: kein Platz, Kapitel 3 erklärt den Sprung
        svgText(s, x(i) + 6, ym + 4, "Zeitumstellung", { class: "marke-text dunkel" });
      }
    }

    const h = heuteNr();
    if (h >= 0 && h < N) {
      svg("line", { x1: x(h), x2: x(h), y1: R.t, y2: R.t + ph, class: "heute-linie" }, s);
      svgText(s, x(h) + 4, R.t + 12, "heute", { class: "marke-text dunkel" });
    }

    const kreuz = svg("line", { class: "fadenkreuz", y1: R.t, y2: R.t + ph, visibility: "hidden" }, s);
    const punkteG = svg("g", {}, s);
    const fotoMinute = f => f.minute - versatz(tage[tagNr(f.datum)]);
    const punkte = fotos.filter((f) => imJahr(f) && versatz(tage[tagNr(f.datum)]) != null && fotoMinute(f) >= y0 && fotoMinute(f) <= y1)
      .map((f) => zeichnePunkt(punkteG, f, x(tagNr(f.datum)), y(fotoMinute(f))));

    interaktiv(s, W, punkte,
      (mx, my) => (mx < R.l || mx > W - R.r || my < R.t || my > R.t + ph ? null
        : Math.min(N - 1, Math.max(0, Math.floor(((mx - R.l) / pw) * N)))),
      (i) => {
        const t = tage[i];
        return tipText(kurz(t.datum), `Aufgang ${uhr(t.aufgang)} Uhr`,
          `Dämmerung ab ${uhr(t.buergerlich_beginn)} Uhr`, `Untergang ${uhr(t.untergang)} Uhr`);
      },
      (i) => {
        if (i == null) return kreuz.setAttribute("visibility", "hidden");
        kreuz.setAttribute("x1", x(i));
        kreuz.setAttribute("x2", x(i));
        kreuz.setAttribute("visibility", "visible");
      });
  }

  function legende() {
    const ul = $("#karte-legende");
    ul.replaceChildren();
    for (const s of HIMMEL) {
      const li = html("li", {}, ul);
      html("span", { class: "feld", style: `background:${s.farbe}` }, li);
      li.append(s.name);
    }
    const strich = html("li", {}, ul);
    html("span", { class: "strich", style: `background:${F.gold}` }, strich);
    strich.append("Sonnenaufgang");
    const muster = [
      ["Standardfoto", (g) => svg("circle", { cx: 8, cy: 8, r: 5, fill: F.akzent }, g)],
      ["Freies Foto", (g) => svg("circle", { cx: 8, cy: 8, r: 4, fill: "none", stroke: F.akzent, "stroke-width": 2.5 }, g)],
      ["Highlight", (g) => { svg("circle", { cx: 8, cy: 8, r: 7, class: "punkt-highlight" }, g); svg("circle", { cx: 8, cy: 8, r: 3.5, fill: F.text }, g); }],
    ];
    for (const [name, zeichne] of muster) {
      const li = html("li", {}, ul);
      zeichne(svg("svg", { width: 16, height: 16, "aria-hidden": "true" }, li));
      li.append(name);
    }
  }

  function tabelle() {
    const rahmen = $("#foto-tabelle");
    rahmen.replaceChildren();
    const t = html("table", {}, rahmen);
    const kopf = html("tr", {}, html("thead", {}, t));
    for (const k of ["Datum", "Uhrzeit", "Foto", "Sonne", "Richtung", "Wetter", ""]) html("th", { scope: "col" }, kopf, k);
    const koerper = html("tbody", {}, t);
    for (const f of fotos) {
      const tr = html("tr", {}, koerper);
      html("td", {}, tr, datum(f.datum));
      html("td", {}, tr, `${uhr(f.minute)} Uhr`);
      html("td", {}, tr, (f.art === "standard" ? "Standard" : "frei") + (f.highlight ? ", Highlight" : ""));
      html("td", {}, tr, hoeheText(f.sonne.hoehe));
      html("td", {}, tr, `${zahl(f.sonne.azimut, 0)}° (${richtung(f.sonne.azimut)})`);
      html("td", {}, tr, f.wetter ? `${f.wetter.bewoelkung} % bewölkt, ${zahl(f.wetter.temperatur)} °C` : "–");
      const knopf = html("button", { type: "button", class: "knopf" }, html("td", {}, tr), "Ansehen");
      knopf.addEventListener("click", () => oeffne(f.id));
    }
  }

  // --- Kapitel 1: Aufgangsrichtung übers Jahr --------------------------------------------------

  function legendeUnter(fig, eintraege) {
    const ul = html("ul", { class: "legende" }, html("figcaption", {}, fig));
    for (const [art, farbe, text] of eintraege) {
      const li = html("li", {}, ul);
      if (art === "strich") html("span", { class: "strich", style: `background:${farbe}` }, li);
      else {
        const g = svg("svg", { width: 16, height: 16, "aria-hidden": "true" }, li);
        svg("circle", { cx: 8, cy: 8, r: 4, fill: "none", stroke: farbe, "stroke-width": 2.5 }, g);
      }
      li.append(text);
    }
  }

  function kapitel1() {
    const fig = $("#k1");
    fig.replaceChildren();
    const W = Math.min(fig.clientWidth, 620);
    const H = 420;
    const R = { l: 48, r: 16, t: 36, b: 12 };
    const pw = W - R.l - R.r;
    const ph = H - R.t - R.b;
    const x = (az) => R.l + ((az - 40) / 100) * pw;
    const y = (i) => R.t + (i / (N - 1)) * ph;
    const s = neuesSvg(null, W, H, { role: "img", "aria-label": "Richtung des Sonnenaufgangs für jeden Tag des Jahres" });
    fig.appendChild(s);

    for (const [az, name] of [[45, "Nordost"], [67.5, ""], [90, "Ost"], [112.5, ""], [135, "Südost"]]) {
      svg("line", { x1: x(az), x2: x(az), y1: R.t, y2: R.t + ph, class: az === 90 ? "gitter-stark" : "gitter" }, s);
      if (name) svgText(s, x(az), R.t - 20, name, { class: "achse-text", "text-anchor": "middle" });
      svgText(s, x(az), R.t - 6, `${zahl(az, az % 1 ? 1 : 0)}°`, { class: "achse-text", "text-anchor": "middle" });
    }
    for (const i of monatsAnfaenge()) {
      svg("line", { x1: R.l - 4, x2: R.l, y1: y(i), y2: y(i), class: "gitter-stark" }, s);
      svgText(s, R.l - 8, y(i) + 4, monat(tage[i].datum), { class: "achse-text", "text-anchor": "end" });
    }

    const punkte = tage.map((t, i) => (t.azimut_aufgang == null ? null : { x: x(t.azimut_aufgang), y: y(i) }));
    svg("path", { d: pfad(punkte), class: "linie-gold" }, s);

    let iMin = 0;
    let iMax = 0;
    tage.forEach((t, i) => {
      if (t.azimut_aufgang < tage[iMin].azimut_aufgang) iMin = i;
      if (t.azimut_aufgang > tage[iMax].azimut_aufgang) iMax = i;
    });
    for (const [i, rechts] of [[iMin, true], [iMax, false]]) {
      const t = tage[i];
      svg("circle", { cx: x(t.azimut_aufgang), cy: y(i), r: 4.5, fill: F.gold, class: "extrem" }, s);
      svgText(s, x(t.azimut_aufgang) + (rechts ? 10 : -10), y(i) + 4, `${kurz(t.datum)}: ${zahl(t.azimut_aufgang, 0)}°`,
        { class: "marke-text", "text-anchor": rechts ? "start" : "end" });
    }

    const kreuz = svg("line", { class: "fadenkreuz", x1: R.l, x2: R.l + pw, visibility: "hidden" }, s);
    const g = svg("g", {}, s);
    const imProjektjahr = fotos.filter(imJahr);
    const amHorizont = imProjektjahr.filter(f => f.sonne.hoehe > -1.5 && f.sonne.hoehe < 4);
    const fotoPunkte = amHorizont.map((f) => zeichnePunkt(g, f, x(f.sonne.azimut), y(tagNr(f.datum))));

    interaktiv(s, W, fotoPunkte,
      (mx, my) => (my < R.t || my > R.t + ph ? null : Math.round(((my - R.t) / ph) * (N - 1))),
      (i) => tipText(`${zahl(tage[i].azimut_aufgang, 0)}°, ${richtung(tage[i].azimut_aufgang)}`,
        `Aufgang am ${kurz(tage[i].datum)} um ${uhr(tage[i].aufgang)} Uhr`),
      (i) => {
        if (i == null) return kreuz.setAttribute("visibility", "hidden");
        kreuz.setAttribute("y1", y(i));
        kreuz.setAttribute("y2", y(i));
        kreuz.setAttribute("visibility", "visible");
      });

    legendeUnter(fig, [
      ["strich", F.gold, "Richtung des Sonnenaufgangs, berechnet"],
      ["punkt", F.text, `${amHorizont.length} von ${imProjektjahr.length} Fotos · Sonnenhöhe bei der Aufnahme zwischen −1,5° und +4°`],
    ]);
  }

  // --- Kapitel 2: Aufgang und Untergang um die Wintersonnenwende --------------------------------

  function kapitel2() {
    const fig = $("#k2");
    fig.replaceChildren();
    const iRef = tage.findIndex((t) => t.datum.endsWith("-12-21"));
    if (iRef < 0) { fig.hidden = true; return; }
    const von = Math.max(0, iRef - 31);
    const bis = Math.min(N - 1, iRef + 31);
    const ref = tage[iRef];
    const auf = (i) => tage[i].aufgang - ref.aufgang;
    const unter = (i) => tage[i].untergang - ref.untergang;

    const bereichTage = Array.from({ length: bis - von + 1 }, (_, k) => von + k);
    const werte = bereichTage.flatMap((i) => [auf(i), unter(i)]);
    const yMin = Math.floor(Math.min(...werte) / 10) * 10;
    const yMax = Math.ceil(Math.max(...werte) / 10) * 10;

    const W = Math.min(fig.clientWidth, 620);
    const H = 340;
    const R = { l: 56, r: 84, t: 26, b: 30 };
    const pw = W - R.l - R.r;
    const ph = H - R.t - R.b;
    const x = (i) => R.l + ((i - von) / (bis - von)) * pw;
    const y = (v) => R.t + ((yMax - v) / (yMax - yMin)) * ph;
    const s = neuesSvg(null, W, H, { role: "img", "aria-label": "Sonnenaufgang und -untergang rund um den 21. Dezember" });
    fig.appendChild(s);

    for (let v = yMin; v <= yMax; v += 10) {
      svg("line", { x1: R.l, x2: R.l + pw, y1: y(v), y2: y(v), class: v === 0 ? "gitter-stark" : "gitter" }, s);
      const text = v === 0 ? "±0" : `${v > 0 ? "+" : "−"}${Math.abs(v)} min`;
      svgText(s, R.l - 8, y(v) + 4, text, { class: "achse-text", "text-anchor": "end" });
    }
    svg("line", { x1: x(iRef), x2: x(iRef), y1: R.t, y2: R.t + ph, class: "gitter-stark" }, s);
    svgText(s, x(iRef), R.t - 10, "21. Dez.", { class: "achse-text", "text-anchor": "middle" });
    for (const i of bereichTage.filter((i) => tage[i].datum.endsWith("-01"))) {
      svg("line", { x1: x(i), x2: x(i), y1: R.t + ph, y2: R.t + ph + 5, class: "gitter-stark" }, s);
      svgText(s, x(i), H - 8, kurz(tage[i].datum), { class: "achse-text", "text-anchor": "middle" });
    }

    const reihen = [
      { wert: auf, klasse: "linie-gold", farbe: F.gold, name: "Aufgang", schluessel: "aufgang" },
      { wert: unter, klasse: "linie-rosa", farbe: F.rosa, name: "Untergang", schluessel: "untergang" },
    ];
    for (const r of reihen) {
      svg("path", { d: pfad(bereichTage.map((i) => ({ x: x(i), y: y(r.wert(i)) }))), class: r.klasse }, s);
      svgText(s, x(bis) + 8, y(r.wert(bis)) + 4, r.name, { class: "marke-text" });
    }

    const iSpaet = bereichTage.reduce((a, i) => (tage[i].aufgang > tage[a].aufgang ? i : a), von);
    const iFrueh = bereichTage.reduce((a, i) => (tage[i].untergang < tage[a].untergang ? i : a), von);
    for (const [i, r, text, unten] of [
      // Beschriftung jeweils auf die Seite, auf der die andere Linie nicht verläuft
      [iSpaet, reihen[0], `spätester Aufgang, ${kurz(tage[iSpaet].datum)}`, true],
      [iFrueh, reihen[1], `frühester Untergang, ${kurz(tage[iFrueh].datum)}`, false],
    ]) {
      svg("circle", { cx: x(i), cy: y(r.wert(i)), r: 4.5, fill: r.farbe, class: "extrem" }, s);
      svgText(s, x(i), y(r.wert(i)) + (unten ? 20 : -12), text, { class: "marke-text", "text-anchor": "middle" });
    }

    const kreuz = svg("line", { class: "fadenkreuz", y1: R.t, y2: R.t + ph, visibility: "hidden" }, s);
    interaktiv(s, W, [],
      (mx) => (mx < R.l || mx > R.l + pw ? null : Math.round(von + ((mx - R.l) / pw) * (bis - von))),
      (i) => {
        const vz = (v) => (Math.round(v) === 0 ? "±0" : `${v > 0 ? "+" : "−"}${Math.abs(Math.round(v))}`);
        return tipText(kurz(tage[i].datum),
          `Aufgang ${uhr(tage[i].aufgang)} Uhr (${vz(auf(i))} min)`,
          `Untergang ${uhr(tage[i].untergang)} Uhr (${vz(unter(i))} min)`);
      },
      (i) => {
        if (i == null) return kreuz.setAttribute("visibility", "hidden");
        kreuz.setAttribute("x1", x(i));
        kreuz.setAttribute("x2", x(i));
        kreuz.setAttribute("visibility", "visible");
      });

    legendeUnter(fig, [
      ["strich", F.gold, "Sonnenaufgang"],
      ["strich", F.rosa, "Sonnenuntergang, jeweils Minuten später (+) oder früher (−) als am 21. Dezember"],
    ]);

    // Text mit den echten Daten ergänzen, auch für den Sommer
    const sommer = tage.map((t, i) => i).filter((i) => /-0[5-7]-/.test(tage[i].datum));
    let satz = `Am 21. Dezember ist der Tag am kürzesten. Den spätesten Sonnenaufgang gibt es aber erst am ` +
      `${kurz(tage[iSpaet].datum)} um ${uhr(tage[iSpaet].aufgang)} Uhr, den frühesten Untergang schon am ` +
      `${kurz(tage[iFrueh].datum)} um ${uhr(tage[iFrueh].untergang)} Uhr.`;
    if (sommer.length) {
      const iAuf = sommer.reduce((a, i) => (tage[i].aufgang < tage[a].aufgang ? i : a), sommer[0]);
      const iUnt = sommer.reduce((a, i) => (tage[i].untergang > tage[a].untergang ? i : a), sommer[0]);
      satz += ` Im Sommer ist es spiegelverkehrt: Der früheste Aufgang ist am ${kurz(tage[iAuf].datum)} ` +
        `(${uhr(tage[iAuf].aufgang)} Uhr), der späteste Untergang am ${kurz(tage[iUnt].datum)} (${uhr(tage[iUnt].untergang)} Uhr).`;
    }
    $("#k2-text").textContent = satz;
  }

  // --- Kapitel 3: Sonnenhöhe um halb sieben ---------------------------------------------------

  function kapitel3() {
    const fig = $("#k3");
    fig.replaceChildren();
    const W = Math.min(fig.clientWidth, 680);
    const schmal = W < 560;
    const H = 380;
    const R = { l: 44, r: schmal ? 96 : 176, t: 12, b: 30 };
    const pw = W - R.l - R.r;
    const ph = H - R.t - R.b;
    const [hMax, hMin] = [20, -22];
    const x = (i) => R.l + ((i + 0.5) / N) * pw;
    const y = (h) => R.t + ((hMax - h) / (hMax - hMin)) * ph;
    const s = neuesSvg(null, W, H, { role: "img", "aria-label": `Sonnenhöhe um ${uhr(spaziergang)} Uhr für jeden Tag des Jahres` });
    fig.appendChild(s);

    // Hintergrund: dieselben Himmelsfarben wie in der Karte, nach Höhe
    const verlauf = svg("linearGradient", { id: "k3-himmel", x1: 0, x2: 0, y1: 0, y2: 1 }, svg("defs", {}, s));
    for (const stufe of [...HIMMEL].reverse()) {
      svg("stop", { offset: (hMax - stufe.hoehe) / (hMax - hMin), "stop-color": stufe.farbe }, verlauf);
    }
    svg("rect", { x: R.l, y: R.t, width: pw, height: ph, fill: "url(#k3-himmel)", rx: 2 }, s);

    const grenzen = [
      [-0.83, hMax, schmal ? "Sonne oben" : "Sonne über dem Horizont"],
      [-6, -0.83, schmal ? "bürgerlich" : "Bürgerliche Dämmerung"],
      [-12, -6, schmal ? "nautisch" : "Nautische Dämmerung"],
      [-18, -12, schmal ? "astronomisch" : "Astronomische Dämmerung"],
      [hMin, -18, "Nacht"],
    ];
    for (const [unten, oben, name] of grenzen) {
      if (unten > hMin) svg("line", { x1: R.l, x2: R.l + pw + 6, y1: y(unten), y2: y(unten), class: "gitter-stark" }, s);
      svgText(s, R.l + pw + 10, y((unten + oben) / 2) + 4, name, { class: "marke-text" });
    }
    for (const h of [20, 10, 0, -10, -20]) {
      svgText(s, R.l - 8, y(h) + 4, `${h > 0 ? "+" : h < 0 ? "−" : ""}${Math.abs(h)}°`, { class: "achse-text", "text-anchor": "end" });
    }
    for (const i of monatsAnfaenge()) {
      const xm = R.l + (i / N) * pw;
      svg("line", { x1: xm, x2: xm, y1: R.t + ph, y2: R.t + ph + 6, class: "gitter-stark" }, s);
      if (!schmal || tage[i].datum.slice(5, 7) % 2 === 1) svgText(s, xm + 3, H - 8, monat(tage[i].datum), { class: "achse-text" });
    }

    const punkteLinie = tage.map((t, i) => ({ x: x(i), y: y(t.hoehe_spaziergang), h: t.hoehe_spaziergang }));
    svg("path", { d: pfad(punkteLinie, (a, b) => Math.abs(a.h - b.h) > 4), class: "linie-hell" }, s);
    for (let i = 1; i < N; i++) {
      const a = tage[i - 1].hoehe_spaziergang;
      const b = tage[i].hoehe_spaziergang;
      if (Math.abs(a - b) > 4) svgText(s, x(i) + 6, y(Math.max(a, b)) - 6, "Zeitumstellung", { class: "marke-text dunkel" });
    }

    const h = heuteNr();
    if (h >= 0 && h < N) svg("line", { x1: x(h), x2: x(h), y1: R.t, y2: R.t + ph, class: "heute-linie" }, s);

    const kreuz = svg("line", { class: "fadenkreuz", y1: R.t, y2: R.t + ph, visibility: "hidden" }, s);
    const g = svg("g", {}, s);
    const punkte = fotos.filter((f) => imJahr(f) && f.sonne.hoehe <= hMax && f.sonne.hoehe >= hMin)
      .map((f) => zeichnePunkt(g, f, x(tagNr(f.datum)), y(f.sonne.hoehe)));

    interaktiv(s, W, punkte,
      (mx, my) => (mx < R.l || mx > R.l + pw || my < R.t || my > R.t + ph ? null
        : Math.min(N - 1, Math.max(0, Math.floor(((mx - R.l) / pw) * N)))),
      (i) => tipText(kurz(tage[i].datum), `um ${uhr(spaziergang)} Uhr ${hoeheText(tage[i].hoehe_spaziergang)}`,
        phase(tage[i].hoehe_spaziergang)),
      (i) => {
        if (i == null) return kreuz.setAttribute("visibility", "hidden");
        kreuz.setAttribute("x1", x(i));
        kreuz.setAttribute("x2", x(i));
        kreuz.setAttribute("visibility", "visible");
      });

    legendeUnter(fig, [
      ["strich", F.text, `Sonnenhöhe um ${uhr(spaziergang)} Uhr, berechnet`],
      ["punkt", F.text, "Fotos, mit der Sonnenhöhe im Moment der Aufnahme"],
    ]);
  }

  // --- Vergleich und druckbares Jahresband ----------------------------------------------------------

  function vergleich() {
    const aufnahmeDatum = f => {
      const [jahr, monat, tag] = f.datum.split('-').map(Number);
      return `${tag}.${monat}.${jahr}`;
    };
    const aufnahmeUhrzeit = f => uhr(f.minute).replace(/^0/, '');
    const a = $("#vergleich-a"), b = $("#vergleich-b");
    const standard = fotos.filter(f => f.art === "standard");
    const schieber = window.Vergleich.initialisiere();
    for (const select of [a, b]) {
      for (const f of standard) html("option", { value: f.id }, select,
        `${aufnahmeDatum(f)} · ${aufnahmeUhrzeit(f)}`);
      select.disabled = standard.length < 2;
    }
    const startFotos = standard;
    if (startFotos.length) {
      a.value = startFotos[0].id;
      b.value = startFotos[startFotos.length - 1].id;
    }
    const mitVorzeichen = (x, stellen = 0) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${zahl(Math.abs(x), stellen)}`;
    function zeigen() {
      const links = fotoMitId.get(a.value), rechts = fotoMitId.get(b.value);
      schieber.setzePaar(links, rechts);
      for (const [seite, f] of [["a", links], ["b", rechts]]) {
        const img = $("#vergleich-bild-" + seite);
        const etikett = $('#vergleich-etikett-' + seite);
        etikett.replaceChildren();
        img.hidden = !f;
        if (!f) continue;
        html('strong', {}, etikett, aufnahmeDatum(f));
        html('span', {}, etikett, aufnahmeUhrzeit(f));
        img.src = bild(f, "gross");
        img.alt = `Himmel am ${datum(f.datum)} um ${uhr(f.minute)} Uhr`;
        $("#vergleich-text-" + seite).textContent = `${aufnahmeDatum(f)} · ${aufnahmeUhrzeit(f)} Uhr · ${f.art === "standard" ? "Standardfoto" : "Freies Foto"}${f.notiz ? "\n" + f.notiz : ""}`;
      }
      const daten = $("#vergleich-daten");
      daten.replaceChildren();
      $("#vergleich-status").textContent = standard.length < 2 ? "Für einen Vergleich braucht es mindestens zwei Standardfotos. Freie Fotos findest du weiterhin in der Galerie und der Karte."
        : links.id === rechts.id ? "Du vergleichst dasselbe Foto. Wähle einen anderen Morgen."
        : "Die Differenz beschreibt das rechte Foto gegenüber dem linken.";
      if (!links || !rechts) return;
      const t1 = tage[tagNr(links.datum)], t2 = tage[tagNr(rechts.datum)];
      const table = html("table", {}, daten);
      html("caption", { class: "nur-vorleser" }, table, "Vergleich der beiden Morgen");
      const kopf = html("tr", {}, html("thead", {}, table));
      html('th', {scope: 'col'}, kopf, '');
      for (const f of [links, rechts]) {
        const th = html('th', {scope: 'col'}, kopf, aufnahmeDatum(f));
        html('br', {}, th);
        html('span', {}, th, aufnahmeUhrzeit(f));
      }
      html('th', {scope: 'col'}, kopf, 'Differenz');
      const body = html("tbody", {}, table);
      const zeile = (name, x, y, formatieren, differenz, stellen = 0) => {
        const tr = html("tr", {}, body);
        html("th", { scope: "row" }, tr, name);
        html("td", {}, tr, x == null ? "–" : formatieren(x));
        html("td", {}, tr, y == null ? "–" : formatieren(y));
        const faktor = 10 ** stellen;
        html("td", {}, tr, x == null || y == null ? "–" : differenz((Math.round(y * faktor) - Math.round(x * faktor)) / faktor));
      };
      zeile("Aufnahmezeit", links.minute, rechts.minute, x => uhr(x) + " Uhr", x => mitVorzeichen(x) + " min");
      zeile("Sonnenhöhe", links.sonne.hoehe, rechts.sonne.hoehe, x => zahl(x) + "°", x => mitVorzeichen(x, 1) + "°", 1);
      zeile("Sonnenaufgang", t1?.aufgang, t2?.aufgang, x => uhr(x) + " Uhr", x => mitVorzeichen(x) + " min");
      zeile("Tageslänge", t1?.tageslaenge, t2?.tageslaenge, dauer, x => mitVorzeichen(x) + " min");
    }
    a.addEventListener("change", zeigen);
    b.addEventListener("change", zeigen);
    zeigen();
  }

  $("#poster-export").addEventListener("click", async () => {
    const knopf = $("#poster-export"), status = $("#poster-status");
    knopf.disabled = true;
    status.textContent = "Das Jahresposter wird vorbereitet …";
    try {
      await document.fonts.ready;
      const canvas = document.createElement("canvas");
      canvas.width = 3600; canvas.height = 1800;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = F.nacht; ctx.fillRect(0, 0, 3600, 1800);
      ctx.fillStyle = F.text; ctx.font = '110px "Newsreader", Georgia';
      ctx.fillText("Halb sieben über Wien", 140, 225);
      ctx.fillStyle = F.akzent; ctx.font = '32px "Hanken Grotesk", sans-serif';
      ctx.fillText(`${datum(tage[0].datum)} – ${datum(tage[N - 1].datum)}`, 145, 300);
      const links = 145, oben = 430, W = 3310, H = 900;
      ctx.fillStyle = F["nacht-2"]; ctx.fillRect(links, oben, W, H);
      for (const d of bandTage) {
        const f = fotoMitId.get(D.jahresband[d]), i = tagNr(d);
        const x0 = Math.floor(i * W / N), x1 = Math.floor((i + 1) * W / N);
        const g = ctx.createLinearGradient(0, oben, 0, oben + H);
        f.verlauf.forEach((c, k) => g.addColorStop(k / (f.verlauf.length - 1), c));
        ctx.fillStyle = g; ctx.fillRect(links + x0, oben, x1 - x0, H);
        if (f.art !== "standard") {
          ctx.fillStyle = F.text; ctx.fillRect(links + x0, oben + H - 15, x1 - x0, 9);
        }
      }
      ctx.fillStyle = F.text; ctx.font = '30px "Hanken Grotesk", sans-serif';
      // Erste Teilmonatsmarke auslassen, wenn sie mit dem nächsten Monatsbeginn kollidiert.
      for (const i of monatsAnfaenge()) {
        if (i === 0 && N > 1 && !tage[0].datum.endsWith("-01") && monatsAnfaenge()[1] < 15) continue;
        ctx.fillText(monat(tage[i].datum), links + i * W / N, oben + H + 65);
      }
      ctx.font = '32px "Hanken Grotesk", sans-serif';
      const freieImBand = bandTage.some(d => fotoMitId.get(D.jahresband[d]).art === "frei");
      ctx.fillText(`${bandTage.length} fotografierte Tage · ${freieImBand ? "Standardserie mit freien Ersatzfotos" : "Standardserie"}`, links, 1520);
      ctx.font = '27px "Hanken Grotesk", sans-serif';
      ctx.fillText("Farben aus den Fotos · Dunkle Lücken: kein passendes Foto" + (freieImBand ? " · Helle Marken: freie Fotos" : ""), links, 1580);
      ctx.fillText(`Fotoauswahl nahe ${D.spaziergang} Uhr · Stand ${datum(D.erstellt.slice(0, 10))}`, links, 1650);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("PNG konnte nicht erstellt werden");
      const url = URL.createObjectURL(blob);
      const a = html("a", { href: url, download: `halb-sieben-${D.projekt.start}.png` }, document.body);
      a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
      status.textContent = "Jahresposter heruntergeladen. Es zeigt die aktuelle Auswahl des Jahresbands.";
    } catch (fehler) { status.textContent = "Der Export hat nicht funktioniert. Bitte noch einmal versuchen."; }
    finally { knopf.disabled = false; }
  });

  // --- Fotoansicht ----------------------------------------------------------------------------------

  const ansicht = $("#ansicht");
  let aktuell = -1;
  let vorherFokus = null;
  let vorherHash = "";
  const fotoHash = id => "#foto=" + encodeURIComponent(id);
  const sperreHintergrund = wert => document.querySelectorAll("body > header, body > main, body > footer")
    .forEach(e => { e.inert = wert; });

  function oeffne(id, adresse = true) {
    aktuell = fotos.findIndex((f) => f.id === id);
    if (aktuell < 0) return;
    if (ansicht.hidden) {
      vorherFokus = document.activeElement;
      vorherHash = location.hash.startsWith("#foto=") ? "" : location.hash;
    }
    if (adresse && location.hash !== fotoHash(id)) history.pushState(null, "", fotoHash(id));
    versteckeTip();
    fuelleAnsicht();
    ansicht.hidden = false;
    document.body.classList.add("gesperrt");
    sperreHintergrund(true);
    $("#ansicht-zu").focus();
  }
  function schliesse(adresse = true) {
    ansicht.hidden = true;
    document.body.classList.remove("gesperrt");
    sperreHintergrund(false);
    if (adresse && location.hash.startsWith("#foto=")) history.replaceState(null, "", location.pathname + location.search + vorherHash);
    if (vorherFokus && document.contains(vorherFokus)) vorherFokus.focus();
  }
  function blaettern(richtung_) {
    aktuell = (aktuell + richtung_ + fotos.length) % fotos.length;
    history.pushState(null, "", fotoHash(fotos[aktuell].id));
    fuelleAnsicht();
  }
  function zeigeWetterbericht(wetter, zeile) {
    if (!wetter) {
      zeile("Wetterbericht", "Für diese Aufnahme liegen noch keine Archivdaten vor.");
      return;
    }
    const wolken = wetter.bewoelkung;
    let himmel = "bedeckt";
    if (wolken === 0) himmel = "wolkenlos";
    else if (wolken <= 12) himmel = "fast wolkenlos";
    else if (wolken <= 37) himmel = "leicht bewölkt";
    else if (wolken <= 62) himmel = "teils bewölkt";
    else if (wolken <= 87) himmel = "stark bewölkt";
    else if (wolken < 100) himmel = "fast bedeckt";
    const modellzeit = wetter.modellzeit ? `um ${wetter.modellzeit} Uhr` : "zur nächsten vollen Stunde";
    zeile("Wetterbericht", `Laut Open-Meteo war es ${modellzeit} ${himmel} (${wolken} % Bewölkung im Modell).`);
    const m = wetter.messung;
    if (m) {
      const regen = m.niederschlag === 0 ? "Die Station registrierte keinen Niederschlag"
        : `Die Station registrierte ${zahl(m.niederschlag)} mm Niederschlag`;
      zeile(`Wien Mariabrunn · ${m.uhrzeit} Uhr`,
        `${zahl(m.temperatur)} °C bei ${m.feuchte} % relativer Luftfeuchte und ${zahl(m.wind * 3.6)} km/h Wind. ${regen} im Zehnminutenintervall.`);
    } else {
      zeile("Modelltemperatur", `${zahl(wetter.temperatur)} °C`);
    }
    if (wetter.tag) {
      const t = wetter.tag;
      const regen = t.niederschlag < 0 ? "kein Niederschlag" : t.niederschlag === 0
        ? "weniger als 0,1 mm Niederschlag" : `${zahl(t.niederschlag)} mm Niederschlag`;
      zeile("Tageswerte · Wien Mariabrunn", `${zahl(t.minimum)} bis ${zahl(t.maximum)} °C, ${regen} im 24-Stunden-Messzeitraum.`);
    }
  }

  function fuelleAnsicht() {
    const f = fotos[aktuell];
    const img = $("#ansicht-bild");
    img.src = bild(f, "gross");
    img.alt = `Himmel über Wien am ${datum(f.datum)} um ${uhr(f.minute)} Uhr`;
    $("#ansicht-titel").textContent = lang(f.datum);
    $("#ansicht-zeit").textContent = `${uhr(f.minute)} Uhr, Foto ${aktuell + 1} von ${fotos.length}`;
    $("#ansicht-notiz").textContent = f.notiz || "";
    $("#ansicht-notiz").hidden = !f.notiz;
    $("#ansicht-link").value = location.href.split("#")[0] + fotoHash(f.id);
    $("#link-status").textContent = "";
    const dl = $("#ansicht-daten");
    dl.replaceChildren();
    const zeile = (name, wert) => { html("dt", {}, dl, name); html("dd", {}, dl, wert); };
    zeigeWetterbericht(f.wetter, zeile);
    zeile("Sonne", hoeheText(f.sonne.hoehe));
    zeile("Licht", phase(f.sonne.hoehe));
    zeile("Richtung der Sonne", `${zahl(f.sonne.azimut, 0)}° (${richtung(f.sonne.azimut)})`);
    const t = tage[tagNr(f.datum)];
    if (t) {
      zeile("Sonnenaufgang an diesem Tag", `${uhr(t.aufgang)} Uhr, bei ${zahl(t.azimut_aufgang, 0)}°`);
      zeile("Tageslänge", dauer(t.tageslaenge));
    }
    zeile("Foto", [f.art === "standard" ? "Standardfoto" : "Freies Foto", f.objektiv, f.highlight ? "Highlight" : null]
      .filter(Boolean).join(", "));
    const einzeln = fotos.length < 2;
    $("#ansicht-zurueck").disabled = einzeln;
    $("#ansicht-weiter").disabled = einzeln;
  }

  $("#ansicht-zu").addEventListener("click", () => schliesse());
  $("#link-kopieren").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("#ansicht-link").value);
      $("#link-status").textContent = "Link kopiert.";
    } catch {
      $("#ansicht-link").focus(); $("#ansicht-link").select();
      $("#link-status").textContent = "Link markiert. Mit Strg+C oder ⌘C kopieren.";
    }
  });
  $("#ansicht-zurueck").addEventListener("click", () => blaettern(-1));
  $("#ansicht-weiter").addEventListener("click", () => blaettern(1));
  document.addEventListener("keydown", (e) => {
    if (ansicht.hidden) return;
    if (e.key === "Escape") schliesse();
    else if (e.key === "ArrowLeft" && e.target.tagName !== "INPUT") blaettern(-1);
    else if (e.key === "ArrowRight" && e.target.tagName !== "INPUT") blaettern(1);
    else if (e.key === "Tab") {
      const knoepfe = [...ansicht.querySelectorAll("button:not(:disabled), input")];
      const i = knoepfe.indexOf(document.activeElement);
      e.preventDefault();
      knoepfe[(i + (e.shiftKey ? -1 : 1) + knoepfe.length) % knoepfe.length].focus();
    }
  });
  function ausAdresse() {
    let id;
    try { id = location.hash.startsWith("#foto=") ? decodeURIComponent(location.hash.slice(6)) : null; }
    catch { id = null; }
    if (fotoMitId.has(id)) oeffne(id, false);
    else if (!ansicht.hidden) schliesse(false);
  }
  window.addEventListener("hashchange", ausAdresse);

  function freieGalerie() {
    const galerie = $('#freie-galerie');
    const frei = fotos.filter(f => f.art === 'frei').slice().sort((a, b) =>
      b.datum.localeCompare(a.datum) || b.minute - a.minute || a.id.localeCompare(b.id));
    for (const element of document.querySelectorAll("[data-freie-fotos]")) element.hidden = !frei.length;
    for (const f of frei) {
      const text = `${datum(f.datum)} · ${uhr(f.minute)} Uhr`;
      const knopf = html('button', {type: 'button', class: 'freie-karte', 'data-id': f.id,
        'aria-label': `Freies Foto vom ${text} öffnen`}, galerie);
      html('img', {src: bild(f, 'klein'), alt: '', loading: 'lazy', decoding: 'async'}, knopf);
      html('span', {}, knopf, text);
      knopf.addEventListener('click', () => oeffne(f.id));
    }
  }

  // --- Start -------------------------------------------------------------------------------------------

  document.querySelectorAll("[data-bereich]").forEach((knopf) => {
    knopf.addEventListener("click", () => {
      bereich = knopf.dataset.bereich;
      document.querySelectorAll("[data-bereich]").forEach((k) => k.setAttribute("aria-pressed", String(k === knopf)));
      zeichneKarte();
    });
  });

  function allesZeichnen() {
    zeichneBand();
    zeichneKarte();
    kapitel1();
    kapitel2();
    kapitel3();
  }

  einstieg();
  legende();
  tabelle();
  freieGalerie();
  bandInteraktion();
  beitraege();
  zeitraffer();
  vergleich();
  allesZeichnen();
  ausAdresse();

  let breiteVorher = document.documentElement.clientWidth;
  let wartet = false;
  window.addEventListener("resize", () => {
    const breite = document.documentElement.clientWidth;
    if (breite === breiteVorher || wartet) return;
    wartet = true;
    requestAnimationFrame(() => { wartet = false; breiteVorher = breite; allesZeichnen(); });
  });
})();
