/* M17 · Poste de contrôle chaleur (Sahel). Plain JavaScript + SVG, no library, no server.
   Every number comes from data/*.json, built from the study's results.
   The work-loss maths use the same formulas as the study (see the article, Methods) and are checked live (status bar).
   Souleymane Diouf · Projet de recherche indépendant. */
(() => {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const RAMP = ["#6b7a96", "#b0452a", "#f08a34", "#ffe3a8"];          // validated on #121a28 (dataviz)
  const LOSS_BINS = [10, 30, 60], LOSS_NAMES = ["faible", "modéré", "fort", "extrême"];
  const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const MSHORT = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
  const DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const EFFORT = { hothaps_200w: "effort léger", hothaps_300w: "effort modéré", hothaps_400w: "effort lourd" };
  const COUNTRY = { SEN: "Sénégal", MRT: "Mauritanie", MLI: "Mali", BFA: "Burkina Faso", NER: "Niger" };
  const CLABELS = { MRT: [-11.4, 19.6, "Mauritanie"], MLI: [-3.2, 19.4, "Mali"], NER: [8.2, 17.8, "Niger"], BFA: [-1.6, 10.6, "Burkina Faso"], SEN: [-13.85, 14.85, "Sénégal"] };
  const REF = Array.from({ length: 24 }, (_, h) => h >= 7 && h < 18);   // the study's working window, 7 h-18 h

  let D, B, HR; const S = {}, LOSS = {};
  const st = { mode: "jour", site: "niamey", m: 4, h: 14, y: 2025, effort: "hothaps_400w", expo: "sun", sched: REF.slice() };
  const $ = (q) => document.querySelector(q);
  const fr = (v, d = 0) => v == null || Number.isNaN(v) ? "–" : v.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const sgn = (v, d = 1) => (v > 0 ? "+" : v < 0 ? "−" : "") + fr(Math.abs(v), d);
  const hh = (h) => `${h} h`;
  const binOf = (v, bins) => bins.filter((t) => v >= t).length;
  const nightBin = (v) => (v == null || v < 1 ? -1 : v < 10 ? 1 : v < 30 ? 2 : 3);
  const medOf = (qs) => (qs[4] + qs[5]) / 20;     // median from the 10 quantiles, in °C

  function el(tag, attrs = {}, parent) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  }
  const txt = (p, x, y, s, cls, extra = {}) => { const t = el("text", { x, y, class: cls, ...extra }, p); t.textContent = s; return t; };
  const svgIn = (node, w, h, label) => { node.innerHTML = ""; return el("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: "img", "aria-label": label }, node); };

  /* ---------- work-capacity loss: same formulas as the study (see the article, Methods) ---------- */
  function erf(x) { // Abramowitz-Stegun 7.1.26, |error| < 1.5e-7
    const s = Math.sign(x); x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
  }
  const lossFn = (key) => { const p = HR.erf[key].params; return (w) => 0.5 * (1 + erf((w - p.mean) / (p.sd * Math.SQRT2))); };
  function buildLoss() {           // LOSS[site][m][h] = mean capacity loss (0-1) over the 2007-2026 days
    const f = lossFn(st.effort);
    for (const s of D.sites) LOSS[s.id] = HR.sites[s.id][st.expo].map((mm) => mm.map((qs) => qs.reduce((a, v) => a + f(v / 10), 0) / qs.length));
  }
  const monthLost = (id, sched) => LOSS[id].map((mm, m) => DAYS[m] * mm.reduce((a, v, h) => a + (sched[h] ? v : 0), 0));
  const yearLost = (id, sched) => monthLost(id, sched).reduce((a, v) => a + v, 0);
  const nHours = (sched) => sched.filter(Boolean).length;
  function optimise(id, n, from = 5, to = 21) {   // keep n hours: those with the lowest annual loss between 5 h and 21 h
    const per = Array.from({ length: 24 }, (_, h) => LOSS[id].reduce((a, mm, m) => a + DAYS[m] * mm[h], 0));
    const keep = per.map((v, h) => [v, h]).filter(([, h]) => h >= from && h < to).sort((a, b) => a[0] - b[0]).slice(0, n).map(([, h]) => h);
    return Array.from({ length: 24 }, (_, h) => keep.includes(h));
  }
  function selfCheck() {           // browser maths vs the study's own hour-by-hour computation (400 W, sun, 7-18 h)
    const f = lossFn("hothaps_400w"); let worst = 0;
    for (const c of HR.validation) {
      const q = HR.sites[c.site].sun;
      const lost = q.reduce((a, mm, m) => a + DAYS[m] * mm.reduce((b, qs, h) => b + (REF[h] ? qs.reduce((x, v) => x + f(v / 10), 0) / qs.length : 0), 0), 0);
      worst = Math.max(worst, Math.abs(lost - c.ref_lost_hours) / c.ref_lost_hours);
    }
    $("#check").textContent = `calcul vérifié : écart ≤ ${fr(100 * worst, 1)} % avec l'étude`;
    $("#check-long").textContent = `Les pertes recalculées ici, dans votre navigateur, à partir des profils horaires, retrouvent celles que l'étude calcule heure par heure à ${fr(100 * worst, 1)} % près au plus, sur les 32 villes (effort lourd, soleil, 7 h-18 h).`;
  }

  /* ---------- value shown for each city in the current mode ---------- */
  function value(s) {
    if (st.mode === "jour") { const v = 100 * LOSS[s.id][st.m][st.h]; return { v, bin: binOf(v, LOSS_BINS), text: `${fr(v)} %` }; }
    if (st.mode === "nuits") { const v = s.n30[st.y - 1980]; return { v: v ?? 0, bin: nightBin(v), text: v == null ? "–" : fr(v), est: s.n30_estimated[st.y - 1980] }; }
    const lost = yearLost(s.id, st.sched), n = nHours(st.sched), pct = n ? (100 * lost) / (n * 365.25) : 0;
    return { v: lost, pct, bin: binOf(pct, LOSS_BINS), text: `${fr(lost)} h` };
  }
  const colorOf = (bin) => (bin < 0 ? null : RAMP[Math.min(3, bin)]);

  /* ---------- tooltip ---------- */
  const tip = $("#tip");
  function showTip(ev, html) {
    tip.innerHTML = html; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(ev.clientX + 14, innerWidth - r.width - 8)) + "px";
    tip.style.top = (ev.clientY + 16 + r.height > innerHeight ? ev.clientY - r.height - 12 : ev.clientY + 16) + "px";
  }
  const hideTip = () => { tip.hidden = true; };

  /* ---------- heat map: WBGT field on a 0.25 deg grid ---------- */
  function heatMonthsNote() {     // "Fond continu : janvier-juin ; juillet-décembre : valeurs aux villes."
    const ms = HM.months, n = ms.length, run = ms.every((k, i) => k === i + 1);
    if (run && n < 12) return `Fond continu : ${MONTHS[0]}-${MONTHS[n - 1]} ; ${MONTHS[n]}-${MONTHS[11]} : valeurs aux villes.`;
    return `Fond continu : ${ms.map((k) => MONTHS[k - 1]).join(", ")} ; autres mois : valeurs aux villes.`;
  }
  const heatOn = () => !!HM && st.mode === "jour" && HM.months.includes(st.m + 1);
  let HM = null; const HEAT = {}, HZ = [-1.6449, -1.0364, -0.6745, -0.3853, -0.1257, 0.1257, 0.3853, 0.6745, 1.0364, 1.6449];
  const STOPS = [[0, [107, 122, 150, 0]], [3, [107, 122, 150, 0.35]], [8, [107, 122, 150, 0.75]], [20, [176, 69, 42, 0.9]], [45, [240, 138, 52, 0.95]], [70, [255, 227, 168, 1]]];
  function heatRGBA(p) {          // continuous version of the 4-level ramp; faint below 3 %
    if (p >= STOPS[STOPS.length - 1][0]) return STOPS[STOPS.length - 1][1];
    for (let i = 1; i < STOPS.length; i++) if (p < STOPS[i][0]) {
      const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], t = (p - a) / (b - a);
      return ca.map((v, k) => v + (cb[k] - v) * t);
    }
    return STOPS[0][1];
  }
  function heatCell(m, L, i, j) {  // -> {w, loss} for the current effort/exposure, or null (sea)
    const buf = HEAT[m]; if (!buf || buf === "loading") return null;
    const n = HM.nx * HM.ny, base = L * 4 * n + i * HM.nx + j, lay = st.expo === "sun" ? 0 : 2;
    const wk = buf[base + lay * n], sk = buf[base + (lay + 1) * n];
    if (wk === 255) return null;
    const w = HM.enc.w0 + HM.enc.wstep * wk, sd = HM.enc.sstep * sk, p = HR.erf[st.effort].params;
    let l = 0; for (const z of HZ) l += 0.5 * (1 + erf((w + sd * z - p.mean) / (p.sd * Math.SQRT2)));
    return { w, loss: (100 * l) / HZ.length };
  }
  function loadHeat(m) {
    if (!HM || HEAT[m]) return;
    HEAT[m] = "loading";
    fetch(`data/heat/m${String(m).padStart(2, "0")}.bin`).then((r) => r.arrayBuffer()).then((ab) => { HEAT[m] = new Uint8Array(ab); drawHeat(); }).catch(() => { delete HEAT[m]; });
  }
  let heatCanvas;
  function drawHeat() {
    const img = $("#map")._heat; if (!img) return;
    const show = heatOn();
    img.setAttribute("visibility", show ? "visible" : "hidden");
    if (!show) return;
    const m = st.m + 1; if (!HEAT[m] || HEAT[m] === "loading") return loadHeat(m);
    heatCanvas = heatCanvas || Object.assign(document.createElement("canvas"), { width: HM.nx, height: HM.ny });
    const ctx = heatCanvas.getContext("2d"), id = ctx.createImageData(HM.nx, HM.ny);
    for (let i = 0; i < HM.ny; i++) for (let j = 0; j < HM.nx; j++) {
      const c = heatCell(m, st.h, i, j), o = 4 * (i * HM.nx + j);
      if (!c) { id.data[o + 3] = 0; continue; }
      const [r, g, b, a] = heatRGBA(c.loss), edge = Math.min(1, (i + 0.5) / 6, (HM.nx - j - 0.5) / 6);
      id.data[o] = r; id.data[o + 1] = g; id.data[o + 2] = b; id.data[o + 3] = Math.round(255 * a * edge);
    }
    ctx.putImageData(id, 0, 0);
    img.setAttribute("href", heatCanvas.toDataURL());
  }

  /* ---------- map ---------- */
  let P, Pinv, rk;
  function drawMap() {
    const node = $("#map"), stage = $(".stage"), W = stage.clientWidth, H = stage.clientHeight;
    const lons = D.sites.map((s) => s.lon), lats = D.sites.map((s) => s.lat), small = W < 520;
    const x0 = Math.min(...lons) - (small ? 1.4 : 2.6), x1 = Math.max(...lons) + 1.6, y0 = Math.min(...lats) - 1.6, y1 = Math.max(...lats) + 2.2;
    const k = Math.cos((15 * Math.PI) / 180);
    const top = small ? 58 : 84, bottom = small ? 34 : 56;                     // room for readout and legend
    const sc = Math.min(W / ((x1 - x0) * k), (H - top - bottom) / (y1 - y0));
    const ox = (W - (x1 - x0) * k * sc) / 2, oy = top + (H - top - bottom - (y1 - y0) * sc) / 2;
    P = (lon, lat) => [ox + (lon - x0) * k * sc, oy + (y1 - lat) * sc];
    Pinv = (x, y) => [x0 + (x - ox) / (k * sc), y1 - (y - oy) / sc];
    rk = Math.max(2.2, sc / 9);
    const svg = svgIn(node, W, H, "Carte des 32 villes étudiées"), g = el("g", {}, svg), study = new Set(Object.keys(COUNTRY));
    for (const c of B.countries) {
      const d = c.rings.map((r) => "M" + r.map(([lo, la]) => P(lo, la).map((v) => v.toFixed(1)).join(",")).join("L") + "Z").join("");
      el("path", { d, class: "land" + (study.has(c.iso) ? " study" : "") }, g);
    }
    if (HM) {
      const [hx, hy] = P(HM.west, HM.north), [hx2, hy2] = P(HM.west + HM.nx * HM.res, HM.north - HM.ny * HM.res);
      const cp = el("clipPath", { id: "studyclip" }, el("defs", {}, svg));
      for (const c of B.countries) if (study.has(c.iso)) el("path", { d: c.rings.map((r) => "M" + r.map(([lo, la]) => P(lo, la).map((v) => v.toFixed(1)).join(",")).join("L") + "Z").join("") }, cp);
      node._heat = el("image", { x: hx, y: hy, width: hx2 - hx, height: hy2 - hy, preserveAspectRatio: "none", class: "heat", "clip-path": "url(#studyclip)" }, g);
      for (const c of B.countries) {
        const d = c.rings.map((r) => "M" + r.map(([lo, la]) => P(lo, la).map((v) => v.toFixed(1)).join(",")).join("L") + "Z").join("");
        el("path", { d, class: "border" + (study.has(c.iso) ? " study" : "") }, g);
      }
      g.addEventListener("pointermove", (ev) => {
        if (!heatOn()) return;
        const r = svg.getBoundingClientRect(), [lo, la] = Pinv(ev.clientX - r.left, ev.clientY - r.top);
        const i = Math.floor((HM.north - la) / HM.res), j = Math.floor((lo - HM.west) / HM.res);
        const c = i >= 0 && j >= 0 && i < HM.ny && j < HM.nx ? heatCell(st.m + 1, st.h, i, j) : null;
        if (!c) return hideTip();
        showTip(ev, `<b>${fr(Math.abs(la), 1)}° ${la >= 0 ? "N" : "S"}, ${fr(Math.abs(lo), 1)}° ${lo < 0 ? "O" : "E"}</b><span class="v">${fr(c.loss)} %</span> de capacité perdue · WBGT moyen ${fr(c.w, 1)} °C<br><span style="color:#666">champ approché 2016-2025, carré de 25 km</span>`);
      });
      g.addEventListener("pointerleave", hideTip);
    }
    for (const [iso, [lo, la, name]] of Object.entries(CLABELS)) { if (small && iso === "SEN") continue; const [x, y] = P(lo, la); txt(g, x, y, name, "cname", { "text-anchor": "middle" }); }
    const sb = el("g", { class: "scale" }, svg), km = (500 / 111.2) * sc, bx = W - km - 16, by = H - 14;
    el("line", { x1: bx, y1: by, x2: bx + km, y2: by, "stroke-width": 1.5 }, sb); txt(sb, bx, by - 6, "500 km", "");
    const na = el("g", { class: "north", transform: `translate(${W - 20},${top - 16})` }, svg);
    el("path", { d: "M0,-11 L5,4 L0,0 L-5,4 Z" }, na); txt(na, 0, 15, "N", "", { "text-anchor": "middle" });
    node._cities = el("g", {}, svg); node._labs = el("g", {}, svg); node._W = W;
    drawHeat();
    for (const s of D.sites) {
      const [x, y] = P(s.lon, s.lat);
      const c = el("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: 3, class: "city", tabindex: 0, role: "button" }, node._cities);
      c.dataset.id = s.id;
      c.addEventListener("pointermove", (ev) => showTip(ev, tipFor(S[s.id])));
      c.addEventListener("pointerleave", hideTip);
      c.addEventListener("click", () => select(s.id));
      c.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); select(s.id); } });
    }
  }
  function radius(o) {
    if (o.bin < 0) return 3.2;
    if (st.mode === "nuits") return rk * 0.95 * Math.sqrt(Math.max(o.v, 1));
    if (st.mode === "jour") return heatOn() ? rk * (0.75 + Math.sqrt(o.v) * 0.3) : rk * (0.9 + Math.sqrt(o.v) * 0.62);
    return rk * (0.9 + Math.sqrt(o.pct) * 0.62);
  }
  function drawCities() {
    const node = $("#map"), cg = node._cities, lg = node._labs, W = node._W;
    if (!cg) return;
    const vals = D.sites.map((s) => ({ s, ...value(s) })), R = {};
    for (const c of cg.childNodes) {
      const o = vals.find((x) => x.s.id === c.dataset.id), zero = o.bin < 0, r = radius(o);
      R[o.s.id] = r;
      c.setAttribute("r", r.toFixed(1)); c.setAttribute("class", "city" + (zero ? " zero" : "") + (heatOn() ? " onheat" : ""));
      if (zero) c.removeAttribute("fill"); else c.setAttribute("fill", colorOf(o.bin));
      if (o.est) c.setAttribute("stroke-dasharray", "2 1.6"); else c.removeAttribute("stroke-dasharray");
      c.setAttribute("aria-label", `${o.s.name} : ${o.text}`);
    }
    // big circles drawn first so small ones stay clickable on top
    [...cg.childNodes].sort((a, b) => R[b.dataset.id] - R[a.dataset.id]).forEach((c) => cg.appendChild(c));
    lg.innerHTML = "";
    const n = W < 520 ? 3 : 5, top = [...vals].filter((o) => o.bin >= 0).sort((a, b) => b.v - a.v).slice(0, n).map((o) => o.s.id);
    const boxes = [], hit = (a) => boxes.some((b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height);
    const want = vals.filter((o) => top.includes(o.s.id) || o.s.id === st.site).sort((a, b) => (b.s.id === st.site) - (a.s.id === st.site) || b.v - a.v);
    for (const o of want) {
      const [x, y] = P(o.s.lon, o.s.lat), r = R[o.s.id];
      for (const side of x > W - 150 ? ["end", "start"] : ["start", "end"]) {
        const t = txt(lg, x + (side === "end" ? -r - 5 : r + 5), y + 4, o.s.name + " ", "mlab" + (o.s.id === st.site ? " sel" : ""), { "text-anchor": side });
        el("tspan", { class: "vv" }, t).textContent = o.text;
        const bb = t.getBBox();
        const inside = bb.x > 2 && bb.x + bb.width < W - 2;
        if ((o.s.id === st.site && (inside || side === "end")) || (inside && !hit(bb))) { boxes.push(bb); break; }
        t.remove();
      }
    }
    const [sx, sy] = P(S[st.site].lon, S[st.site].lat);
    el("circle", { cx: sx, cy: sy, r: R[st.site] + 4, class: "ring" }, lg);
  }
  function tipFor(s) {
    const o = value(s);
    if (st.mode === "jour") return `<b>${s.name}</b><span class="v">${o.text}</span> de capacité de travail perdue<br>${MONTHS[st.m]}, ${hh(st.h)}-${hh(st.h + 1)} · WBGT médian ${fr(medOf(HR.sites[s.id][st.expo][st.m][st.h]), 1)} °C`;
    if (st.mode === "nuits") return `<b>${s.name}</b><span class="v">${o.text} nuits</span> à 30 °C ou plus en ${st.y}<br>${o.est ? "estimé (ERA5-Land corrigé)" : "mesuré à la station météo"}`;
    return `<b>${s.name}</b><span class="v">${o.text}</span> de travail perdues par an avec cet horaire<br>avec 7 h-18 h : ${fr(yearLost(s.id, REF))} h`;
  }

  /* ---------- readout, legend, ranking ---------- */
  function drawReadout() {
    const where = st.expo === "sun" ? "au soleil" : "à l'ombre";
    if (st.mode === "jour") { $("#ro-big").textContent = `${String(st.h).padStart(2, "0")}:00`; $("#ro-small").textContent = `${MONTHS[st.m]} · ${EFFORT[st.effort]} ${where} · journée moyenne 2007-2026`; }
    else if (st.mode === "nuits") { $("#ro-big").textContent = String(st.y); $("#ro-small").textContent = "nuits où il fait encore 30 °C ou plus"; }
    else { $("#ro-big").textContent = `${nHours(st.sched)} h/jour`; $("#ro-small").textContent = `${schedText(st.sched)} · ${EFFORT[st.effort]} ${where} · heures perdues par an`; }
  }
  function drawLegend() {
    const L = $("#legend");
    if (st.mode === "nuits") {
      L.innerHTML = `<div class="t">Nuits à 30 °C ou plus dans l'année</div><div class="row"><span class="sw"><i style="border:1.2px solid #55627c"></i>aucune</span>` +
        [[1, "1 à 9"], [2, "10 à 29"], [3, "30 et plus"]].map(([b, t]) => `<span class="sw"><i style="background:${RAMP[b]}"></i>${t}</span>`).join("") + `<span class="sw"><i style="border:1.2px dashed #a3adc0"></i>estimé</span></div>`;
    } else if (heatOn()) {
      const grad = [0, 5, 10, 20, 30, 45, 60, 80].map((p) => { const [r, g, b, a] = heatRGBA(p); return `rgba(${r | 0},${g | 0},${b | 0},${a.toFixed(2)}) ${(100 * p) / 80}%`; }).join(",");
      L.innerHTML = `<div class="t">Capacité de travail perdue, cette heure-là</div><div class="hbar" style="background:linear-gradient(90deg,${grad})"></div>
        <div class="hticks">${[0, 10, 30, 60].map((p) => `<span style="left:${(100 * p) / 80}%">${p}${p === 60 ? " %" : ""}</span>`).join("")}</div>
        <div class="hnote">Fond : champ approché à partir des moyennes 2016-2025 (écart en ${MONTHS[st.m]} : ${fr((HM.validation.by_month || {})[st.m + 1] ?? HM.validation.median_abs_err_pct, 0)} % en médiane aux villes). Cercles : valeurs exactes aux 32 villes.</div>`;
    } else {
      L.innerHTML = `<div class="t">Capacité de travail perdue${st.mode === "chantier" ? ", moyenne sur l'horaire choisi" : ""}</div><div class="row">` +
        LOSS_NAMES.map((n, i) => `<span class="sw"><i style="background:${RAMP[i]}"></i>${["< 10 %", "10-30 %", "30-60 %", "≥ 60 %"][i]}</span>`).join("") + "</div>" +
        (HM && st.mode === "jour" ? `<div class="hnote">${heatMonthsNote()}</div>` : "");
    }
  }
  function drawRank() {
    const vals = D.sites.map((s) => ({ s, ...value(s) })).sort((a, b) => b.v - a.v || a.s.name.localeCompare(b.s.name));
    const mx = Math.max(1, ...vals.map((o) => o.v));
    $("#list-title").textContent = st.mode === "jour" ? `Capacité perdue · ${hh(st.h)}` : st.mode === "nuits" ? `Nuits à 30 °C · ${st.y}` : "Heures perdues par an";
    $("#rank").innerHTML = vals.map((o) => `<li><button data-id="${o.s.id}" class="${o.s.id === st.site ? "sel" : ""}"><span>${o.s.name}</span><span class="bar-mini"><i style="width:${(100 * o.v) / mx}%;background:${colorOf(o.bin) || "#55627c"}"></i></span><span class="v"${o.est ? ' title="estimé"' : ""}>${o.est ? "≈" : ""}${o.text}</span></button></li>`).join("");
    $("#rank").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => select(b.dataset.id)));
  }

  /* ---------- inspector charts ---------- */
  function hourHit(svg, L, R, T, Bm, html) {
    const hit = el("rect", { x: L, y: T, width: R - L, height: Bm - T, fill: "transparent", style: "cursor:pointer" }, svg);
    const at = (ev) => { const r = svg.getBoundingClientRect(); const x = ((ev.clientX - r.left) / r.width) * svg.viewBox.baseVal.width; return Math.max(0, Math.min(23, Math.floor(((x - L) / (R - L)) * 24))); };
    hit.addEventListener("pointermove", (ev) => showTip(ev, html(at(ev))));
    hit.addEventListener("pointerleave", hideTip);
    hit.addEventListener("click", (ev) => { setHour(at(ev)); });
  }
  function dayCharts(box, s) {
    const W = box.clientWidth || 340, q = HR.sites[s.id][st.expo][st.m], loss = LOSS[s.id][st.m];
    const L = 30, R = W - 6, X = (h) => L + ((h + 0.5) / 24) * (R - L);
    // 1) WBGT: median day and the band holding 7 days out of 10 (quantiles 0.15-0.85)
    const c1 = document.createElement("div"); c1.className = "chart"; box.append(c1);
    const H1 = 136, T = 20, Bm = H1 - 18, svg = svgIn(c1, W, H1, "WBGT heure par heure");
    const lo = 15, hi = 40, Y = (v) => Bm - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (Bm - T), ax = el("g", { class: "ax" }, svg);
    for (const v of [20, 25, 30, 35]) { el("line", { x1: L, x2: R, y1: Y(v), y2: Y(v) }, ax); txt(ax, L - 5, Y(v) + 3.5, String(v), "", { "text-anchor": "end" }); }
    for (const h of [0, 6, 12, 18]) txt(ax, X(h), H1 - 3, hh(h), "", { "text-anchor": "middle" });
    const band = q.map((qs, h) => [X(h), Y(qs[1] / 10)]).concat(q.map((qs, h) => [X(h), Y(qs[8] / 10)]).reverse());
    el("path", { d: "M" + band.map((p) => p.map((v) => v.toFixed(1)).join(",")).join("L") + "Z", fill: "#2f3d5a" }, svg);
    const med = q.map(medOf);
    el("path", { d: "M" + med.map((v, h) => `${X(h).toFixed(1)},${Y(v).toFixed(1)}`).join("L"), fill: "none", stroke: "#e7eaf0", "stroke-width": 2 }, svg);
    el("line", { x1: X(st.h), x2: X(st.h), y1: T, y2: Bm, stroke: RAMP[2], "stroke-width": 1.2 }, svg);
    el("circle", { cx: X(st.h), cy: Y(med[st.h]), r: 4.5, fill: RAMP[2], stroke: "#121a28", "stroke-width": 2 }, svg);
    txt(svg, X(st.h) > R - 60 ? X(st.h) - 8 : X(st.h) + 8, Math.max(T + 10, Y(med[st.h]) - 8), `${fr(med[st.h], 1)} °C`, "t-b", { "text-anchor": X(st.h) > R - 60 ? "end" : "start" });
    txt(svg, L, 11, "WBGT, °C · ligne : jour médian · bande : 7 jours sur 10", "t-lab");
    hourHit(svg, L, R, T, Bm, (h) => `<b>${hh(h)}-${hh(h + 1)}</b>WBGT médian <span class="v">${fr(med[h], 1)} °C</span><br>7 jours sur 10 entre ${fr(q[h][1] / 10, 1)} et ${fr(q[h][8] / 10, 1)} °C`);
    // 2) capacity lost per hour, coloured by level; study window shaded
    const c2 = document.createElement("div"); c2.className = "chart"; box.append(c2);
    const H2 = 124, svg2 = svgIn(c2, W, H2, "Capacité perdue heure par heure"), T2 = 30, B2 = H2 - 18;
    const Y2 = (v) => B2 - (v / 100) * (B2 - T2), bw = (R - L) / 24;
    el("rect", { x: L + 7 * bw, y: T2 - 12, width: 11 * bw, height: B2 - T2 + 12, fill: "#172133" }, svg2);
    txt(svg2, L + 7 * bw + 4, T2 - 2, "horaire de l'étude, 7 h-18 h", "t-lab");
    txt(svg2, L, 11, "Capacité de travail perdue, % (moyenne des jours)", "t-lab");
    const ax2 = el("g", { class: "ax" }, svg2);
    for (const v of [0, 50, 100]) { el("line", { x1: L, x2: R, y1: Y2(v), y2: Y2(v) }, ax2); txt(ax2, L - 5, Y2(v) + 3.5, String(v), "", { "text-anchor": "end" }); }
    for (const h of [0, 6, 12, 18]) txt(ax2, X(h), H2 - 3, hh(h), "", { "text-anchor": "middle" });
    loss.forEach((v, h) => {
      const p = 100 * v;
      el("rect", { x: L + h * bw + 1, y: Y2(p), width: bw - 2, height: Math.max(0.6, B2 - Y2(p)), rx: 1.5, fill: RAMP[binOf(p, LOSS_BINS)], stroke: h === st.h ? "#e7eaf0" : "none", "stroke-width": 1.2 }, svg2);
    });
    txt(svg2, X(st.h), Math.max(T2 + 10, Y2(100 * loss[st.h]) - 5), `${fr(100 * loss[st.h])} %`, "t-b", { "text-anchor": "middle" });
    hourHit(svg2, L, R, T2 - 12, B2, (h) => `<b>${hh(h)}-${hh(h + 1)}</b><span class="v">${fr(100 * loss[h])} %</span> de capacité perdue (niveau ${LOSS_NAMES[binOf(100 * loss[h], LOSS_BINS)]})`);
  }
  function monthBars(box, series, title, sel, colors, labels) {
    const W = box.clientWidth || 340, H = 116, L = 34, R = W - 6, T = 22, Bm = H - 16;
    const c = document.createElement("div"); c.className = "chart"; box.append(c);
    const svg = svgIn(c, W, H, title), mx = Math.max(1, ...series.flat()), gw = (R - L) / 12, bw = Math.min(14, (gw - 4) / series.length);
    const Y = (v) => Bm - (v / mx) * (Bm - T), ax = el("g", { class: "ax" }, svg);
    el("line", { x1: L, x2: R, y1: Bm, y2: Bm }, ax);
    txt(ax, L - 5, T + 3, fr(mx), "", { "text-anchor": "end" }); txt(ax, L - 5, Bm + 3, "0", "", { "text-anchor": "end" });
    MSHORT.forEach((m, i) => txt(ax, L + gw * i + gw / 2, H - 3, m, "", { "text-anchor": "middle", style: i === sel ? "fill:#e7eaf0;font-weight:700" : null }));
    series.forEach((ser, k) => ser.forEach((v, i) => {
      const x = L + gw * i + gw / 2 - (series.length * bw) / 2 + k * bw;
      const r = el("rect", { x: x + 0.5, y: Y(v), width: Math.max(1, bw - 1), height: Math.max(0.6, Bm - Y(v)), rx: 1.5, fill: colors[k], opacity: sel == null || i === sel ? 1 : 0.5, style: "cursor:pointer" }, svg);
      r.addEventListener("pointermove", (ev) => showTip(ev, `<b>${MONTHS[i]}</b>` + series.map((s2, j) => `${labels[j]} : <span class="v">${fr(s2[i])} h</span>`).join("<br>")));
      r.addEventListener("pointerleave", hideTip);
      r.addEventListener("click", () => setMonth(i));
    }));
    txt(svg, L, 11, title, "t-lab");
  }
  function strip(box, s) {
    const W = box.clientWidth || 340, H = 100, L = 4, R = W - 4, Bm = H - 16, T = 18, vals = s.n30, mx = Math.max(1, ...vals.filter((v) => v != null));
    const c = document.createElement("div"); c.className = "chart"; box.append(c);
    const svg = svgIn(c, W, H, `Nuits à 30 °C par an, ${s.name}`), bw = (R - L) / vals.length;
    vals.forEach((v, i) => {
      if (v == null) return;
      const y = 1980 + i, h = Math.max(v > 0 ? 1.5 : 0, (v / mx) * (Bm - T)), b = nightBin(v);
      const r = el("rect", { x: L + i * bw + 0.5, y: Bm - h, width: Math.max(1, bw - 1.2), height: h, fill: y === st.y ? "#e7eaf0" : s.n30_estimated[i] && s.station ? "#6b4a3c" : RAMP[b < 0 ? 0 : b], style: "cursor:pointer" }, svg);
      r.addEventListener("pointermove", (ev) => showTip(ev, `<b>${y}</b><span class="v">${fr(v)}</span> nuits${s.n30_estimated[i] ? " (estimé)" : ""}`));
      r.addEventListener("pointerleave", hideTip);
      r.addEventListener("click", () => setYear(y));
    });
    el("line", { x1: L, x2: R, y1: Bm + 0.5, y2: Bm + 0.5, stroke: "#2f3d5a" }, svg);
    txt(svg, L, H - 2, "1980", "t-lab"); txt(svg, R, H - 2, "2025", "t-lab", { "text-anchor": "end" });
    txt(svg, L, 11, `jusqu'à ${fr(mx)} nuits par an · blanc : ${st.y}`, "t-lab");
  }

  /* ---------- inspector, per mode ---------- */
  function trendWords(s) {
    if (s.inhomogeneous) return "Station inhomogène (changement de mesure vers 2003) : tendance non retenue.";
    if (!s.station) return "Pas de station météo : valeurs estimées (ERA5-Land corrigé sur les stations proches), sans test de tendance.";
    const t = s.trend_n30;
    if (s.n30_p2 < 0.5) return "Les nuits restent sous 30 °C : pas de nuit à ce seuil.";
    if (!t || t.slope == null) return "Trop d'années sans mesure pour une tendance fiable.";
    if (t.fdr) return `Hausse nette : <b>${sgn(t.slope)} nuits par décennie</b> (entre ${sgn(t.lo)} et ${sgn(t.hi)}, intervalle à 95 %).`;
    if (t.p != null && t.p < 0.05) return `Hausse probable (${sgn(t.slope)} par décennie), pas assez nette une fois les 17 stations testées ensemble.`;
    return `Pas de tendance nette (${sgn(t.slope)} par décennie).`;
  }
  function drawInspector() {
    const s = S[st.site], box = $("#inspector"), where = st.expo === "sun" ? "au soleil" : "à l'ombre";
    box.innerHTML = `<h2>${s.name}</h2><div class="ctry">${COUNTRY[s.country]}${s.pop2025 ? ` · ${fr(s.pop2025 / 1e6, 1)} million d'habitants à moins de 10 km` : ""}</div>`;
    if (st.mode === "jour") {
      const p = 100 * LOSS[s.id][st.m][st.h], q = HR.sites[s.id][st.expo][st.m][st.h], t = HR.sites[s.id].t2m[st.m][st.h] / 10;
      const mL = monthLost(s.id, REF), yL = mL.reduce((a, v) => a + v, 0);
      box.insertAdjacentHTML("beforeend", `<p class="say">En ${MONTHS[st.m]}, de ${hh(st.h)} à ${hh(st.h + 1)}, un travailleur (${EFFORT[st.effort]}, ${where}) perd en moyenne <b>${fr(p)} %</b> de sa capacité de travail : niveau <b>${LOSS_NAMES[binOf(p, LOSS_BINS)]}</b>.</p>
        <div class="kpi"><div><div class="k">WBGT, jour médian</div><div class="v">${fr(medOf(q), 1)}<small>°C</small></div></div>
        <div><div class="k">Air, jour médian</div><div class="v">${fr(t, 0)}<small>°C</small></div></div>
        <div><div class="k">Heures perdues en ${MONTHS[st.m]}, 7 h-18 h</div><div class="v">${fr(mL[st.m])}<small>h</small></div></div>
        <div><div class="k">Sur l'année, 7 h-18 h</div><div class="v">${fr(yL)}<small>h</small></div></div></div>
        <div class="h3">Journée type · ${MONTHS[st.m]}</div>`);
      const w1 = document.createElement("div"); box.append(w1); dayCharts(w1, s);
      box.insertAdjacentHTML("beforeend", `<div class="h3">Mois par mois · heures perdues, 7 h-18 h</div>`);
      const w2 = document.createElement("div"); box.append(w2); monthBars(w2, [mL], "heures perdues par travailleur", st.m, [RAMP[2]], ["Heures perdues"]);
      box.insertAdjacentHTML("beforeend", `<div class="btns"><button class="btn" id="to-sim" type="button">Tester un autre horaire à ${s.name}</button></div><p class="say">Touchez un graphique pour changer d'heure ou de mois. Moyenne des jours 2007-2026 (ERA5-Land).</p>`);
      $("#to-sim").addEventListener("click", () => setMode("chantier"));
    } else if (st.mode === "nuits") {
      const i = st.y - 1980, v = s.n30[i];
      box.insertAdjacentHTML("beforeend", `<div class="kpi"><div class="wide"><div class="k">Nuits à 30 °C ou plus en ${st.y}</div><div class="v">${fr(v)}<small>nuits</small>${s.n30_estimated[i] ? '<span class="tag">estimé</span>' : ""}</div></div>
        <div><div class="k">Moyenne 1980-1999</div><div class="v">${fr(s.n30_p1)}<small>/an</small></div></div><div><div class="k">Moyenne 2006-2025</div><div class="v">${fr(s.n30_p2)}<small>/an</small></div></div></div>
        <p class="say">${trendWords(s)}</p><div class="h3">Chaque année, 1980-2025</div>`);
      const w = document.createElement("div"); box.append(w); strip(w, s);
      box.insertAdjacentHTML("beforeend", `<p class="say">Une nuit qui reste à 30 °C ou plus empêche le corps de récupérer de la chaleur du jour. ${s.station ? "Comptées à la station météo (NOAA) ; en brun, les années sans mesure, estimées." : "Estimées avec ERA5-Land corrigé sur les stations les plus proches."} Touchez une barre pour aller à l'année.</p>`);
      if (s.trend_tn && s.trend_tn.slope != null) box.insertAdjacentHTML("beforeend", `<p class="say">Température minimale moyenne : <b>${sgn(s.trend_tn.slope, 2)} °C par décennie</b> depuis 1980.</p>`);
    } else {
      const lost = yearLost(s.id, st.sched), ref = yearLost(s.id, REF), n = nHours(st.sched), gain = ref - lost;
      const perHour = Array.from({ length: 24 }, (_, h) => (100 * LOSS[s.id].reduce((a, mm, m) => a + DAYS[m] * mm[h], 0)) / 365.25);
      const opt = optimise(s.id, n || 11), optLost = yearLost(s.id, opt);
      box.insertAdjacentHTML("beforeend", `<p class="say">Touchez ou glissez sur les heures pour composer la journée de travail. Couleur = perte moyenne de l'heure sur l'année.</p>
        <div class="sched" id="sched">${perHour.map((p, h) => `<button type="button" data-h="${h}" class="${st.sched[h] ? "on" : ""}" style="background:${RAMP[binOf(p, LOSS_BINS)]}" aria-pressed="${st.sched[h]}" aria-label="${hh(h)} à ${hh(h + 1)} : ${fr(p)} % perdus en moyenne"></button>`).join("")}</div>
        <div class="sched-ax">${Array.from({ length: 24 }, (_, h) => `<span>${h % 3 === 0 ? h : ""}</span>`).join("")}</div>
        <div class="btns"><button class="btn sec" type="button" data-p="ref">7 h-18 h</button><button class="btn sec" type="button" data-p="split">5 h-11 h + 16 h-21 h</button><button class="btn" type="button" data-p="opt">Meilleur horaire de ${n || 11} h</button></div>
        <div class="result"><div class="k" style="color:var(--txt3);font-size:11px;letter-spacing:.06em">HEURES PERDUES PAR TRAVAILLEUR ET PAR AN</div>
        <div class="big">${fr(lost)} h</div>
        <div>${n} h/jour · ${schedText(st.sched)} · ${fr(n ? (100 * lost) / (n * 365.25) : 0)} % de la capacité perdue</div>
        <div>Avec 7 h-18 h : ${fr(ref)} h · ${gain > 0.5 ? `<span class="gain">${fr(gain)} h gagnées (−${fr((100 * gain) / ref)} %)</span>` : gain < -0.5 ? `${fr(-gain)} h de plus` : "identique"}${n !== 11 ? ` <span class="tag">${n} h au lieu de 11</span>` : ""}</div>
        ${optLost < lost - 0.5 ? `<div style="margin-top:4px;color:var(--txt2)">Le meilleur horaire de ${n} h ferait ${fr(optLost)} h.</div>` : ""}</div>
        <div class="h3">Mois par mois</div>`);
      const w = document.createElement("div"); box.append(w);
      monthBars(w, [monthLost(s.id, REF), monthLost(s.id, st.sched)], "gris : 7 h-18 h · orange : votre horaire", null, [RAMP[0], RAMP[2]], ["7 h-18 h", "Votre horaire"]);
      box.insertAdjacentHTML("beforeend", `<p class="say">« Meilleur horaire » garde le même nombre d'heures, prises parmi les moins chaudes entre 5 h et 21 h. Calcul sur la chaleur seule : travailler tôt suppose aussi transport, lumière et repos.</p>`);
      bindSched(s);
    }
  }
  function schedText(sc) {
    const runs = []; let a = null;
    for (let h = 0; h <= 24; h++) { if (sc[h] && a == null) a = h; if (!sc[h] && a != null) { runs.push(`${a} h-${h} h`); a = null; } }
    return runs.join(" + ") || "aucune heure";
  }
  let painting = null;             // drag-to-paint state of the schedule bar
  function bindSched(s) {
    const grid = $("#sched");
    grid.addEventListener("pointerdown", (ev) => {
      const b = ev.target.closest("button"); if (!b) return;
      painting = !st.sched[+b.dataset.h]; st.sched[+b.dataset.h] = painting; b.classList.toggle("on", painting);
      ev.preventDefault();
    });
    grid.addEventListener("pointermove", (ev) => {
      if (painting == null) return;
      const b = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.("#sched button"); if (!b) return;
      st.sched[+b.dataset.h] = painting; b.classList.toggle("on", painting);
    });
    grid.addEventListener("keydown", (ev) => { const b = ev.target.closest("button"); if (b && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); st.sched[+b.dataset.h] = !st.sched[+b.dataset.h]; refresh(); $(`#sched [data-h="${b.dataset.h}"]`)?.focus(); } });
    $("#inspector").querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.p === "ref") st.sched = REF.slice();
      else if (b.dataset.p === "split") st.sched = Array.from({ length: 24 }, (_, h) => (h >= 5 && h < 11) || (h >= 16 && h < 21));
      else st.sched = optimise(s.id, nHours(st.sched) || 11);
      refresh();
    }));
  }

  /* ---------- state changes ---------- */
  function refresh() { drawHeat(); drawCities(); drawReadout(); drawLegend(); drawRank(); drawInspector(); writeHash(); }
  function select(id) { st.site = id; refresh(); if (innerWidth <= 720) $("#inspector").scrollIntoView({ behavior: "smooth", block: "start" }); }
  function setHour(h) { st.h = h; $("#hour").value = h; refresh(); }
  function setMonth(m) { st.m = m; syncControls(); refresh(); }
  function setYear(y) { st.y = y; $("#year").value = y; refresh(); }
  function setMode(m) {
    st.mode = m; stopAll();
    document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.mode === m));
    document.querySelectorAll("[data-show]").forEach((g) => { g.hidden = !g.dataset.show.split(" ").includes(m); });
    refresh();
  }
  function syncControls() {
    document.querySelectorAll("#months button").forEach((b, i) => b.setAttribute("aria-checked", i === st.m));
    document.querySelectorAll("#effort button").forEach((b) => b.setAttribute("aria-checked", b.dataset.v === st.effort));
    document.querySelectorAll("#expo button").forEach((b) => b.setAttribute("aria-checked", b.dataset.v === st.expo));
    $("#hour").value = st.h; $("#year").value = st.y;
  }
  const timers = {};
  function stopAll() { for (const k of Object.keys(timers)) { clearInterval(timers[k]); delete timers[k]; } document.querySelectorAll(".play").forEach((b) => { b.innerHTML = '<span aria-hidden="true">▶</span>'; }); }
  function player(btn, key, step, ms) {
    btn.addEventListener("click", () => {
      if (timers[key]) return stopAll();
      stopAll(); btn.innerHTML = '<span aria-hidden="true">❚❚</span>';
      step(true);
      timers[key] = setInterval(() => { if (!step(false)) stopAll(); }, ms);
    });
  }

  /* ---------- export, share ---------- */
  function download() {
    let rows, head;
    if (st.mode === "jour") {
      head = ["ville", "mois", "heure_debut", "capacite_perdue_pct", "wbgt_median_c", "effort", "exposition"];
      rows = D.sites.flatMap((s) => LOSS[s.id][st.m].map((v, h) => [s.name, st.m + 1, h, (100 * v).toFixed(1), medOf(HR.sites[s.id][st.expo][st.m][h]).toFixed(1), st.effort, st.expo]));
    } else if (st.mode === "nuits") {
      head = ["ville", "annee", "nuits_tn_ge30", "source"];
      rows = D.sites.flatMap((s) => s.n30.map((v, i) => [s.name, 1980 + i, v ?? "", v == null ? "" : s.n30_estimated[i] ? "estime" : "station"]));
    } else {
      head = ["ville", "horaire", "heures_par_jour", "heures_perdues_an", "reference_7_18_h", "effort", "exposition"];
      rows = D.sites.map((s) => [s.name, schedText(st.sched), nHours(st.sched), yearLost(s.id, st.sched).toFixed(0), yearLost(s.id, REF).toFixed(0), st.effort, st.expo]);
    }
    const csv = "# Etude M17 - Souleymane Diouf, Projet de recherche independant. ERA5-Land 2007-2026 (Copernicus), stations NOAA GSOD/ISD, fonction OIT Hothaps.\n" + head.join(",") + "\n" + rows.map((r) => r.map((x) => (String(x).includes(",") ? `"${x}"` : x)).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `m17_${st.mode}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const schedHex = () => st.sched.reduce((a, b, i) => a + (b ? 2 ** i : 0), 0).toString(16);
  function writeHash() { history.replaceState(null, "", `#${st.mode}&v=${st.site}&m=${st.m + 1}&h=${st.h}&y=${st.y}&e=${st.effort.slice(-4)}&x=${st.expo}&s=${schedHex()}`); }
  function readHash() {
    const raw = location.hash.slice(1); if (!raw) return;
    const [mode, ...rest] = raw.split("&"), p = new URLSearchParams(rest.join("&"));
    if (["jour", "nuits", "chantier"].includes(mode)) st.mode = mode;
    if (S[p.get("v")]) st.site = p.get("v");
    const m = +p.get("m"); if (m >= 1 && m <= 12) st.m = m - 1;
    const h = +p.get("h"); if (p.has("h") && h >= 0 && h <= 23) st.h = h;
    const y = +p.get("y"); if (y >= 1980 && y <= 2025) st.y = y;
    const e = Object.keys(EFFORT).find((k) => k.endsWith(p.get("e") || "~")); if (e) st.effort = e;
    if (["sun", "shade"].includes(p.get("x"))) st.expo = p.get("x");
    const s = parseInt(p.get("s") || "", 16); if (s > 0) st.sched = Array.from({ length: 24 }, (_, i) => Math.floor(s / 2 ** i) % 2 === 1);
  }

  /* ---------- boot ---------- */
  Promise.all(["data/m17.json", "data/basemap.json", "data/hourly.json"].map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); })))
    .then(([d, b, h]) => {
      D = d; B = b; HR = h; D.sites.forEach((s) => { S[s.id] = s; });
      readHash();
      $("#months").innerHTML = MSHORT.map((m, i) => `<button type="button" role="radio" title="${MONTHS[i]}" aria-label="${MONTHS[i]}">${m}</button>`).join("");
      $("#months").querySelectorAll("button").forEach((b, i) => b.addEventListener("click", () => setMonth(i)));
      document.querySelectorAll("#effort button").forEach((b) => b.addEventListener("click", () => { st.effort = b.dataset.v; buildLoss(); syncControls(); refresh(); }));
      document.querySelectorAll("#expo button").forEach((b) => b.addEventListener("click", () => { st.expo = b.dataset.v; buildLoss(); syncControls(); refresh(); }));
      document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
      $("#hour").addEventListener("input", (e) => { stopAll(); setHour(+e.target.value); });
      $("#year").addEventListener("input", (e) => { stopAll(); setYear(+e.target.value); });
      player($("#play-h"), "h", (first) => { setHour(first ? 0 : st.h + 1); return st.h < 23; }, 600);
      player($("#play-y"), "y", (first) => { setYear(first && st.y >= 2025 ? 1980 : first ? st.y : st.y + 1); return st.y < 2025; }, 300);
      $("#open-method").addEventListener("click", () => $("#method").showModal());
      $("#dl").addEventListener("click", download);
      $("#share").addEventListener("click", () => {
        const show = () => { $("#share-ok").textContent = location.href; };
        const ok = () => { $("#share-ok").textContent = "Lien copié."; setTimeout(() => { $("#share-ok").textContent = ""; }, 2500); };
        if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(ok, show); else show();
      });
      const links = window.M17_LINKS || {};
      document.querySelectorAll("[data-link]").forEach((a) => { const u = links[a.dataset.link]; if (u && !u.startsWith("{")) a.href = u; else a.classList.add("pending"); });
      buildLoss(); selfCheck(); syncControls();
      fetch("data/heat/meta.json").then((r) => (r.ok ? r.json() : null)).catch(() => null).then((hm) => {
        HM = hm;
        if (HM) $("#check").textContent += ` · carte : écart médian ${fr(HM.validation.median_abs_err_pct, 0)} % aux villes`;
        drawMap(); setMode(st.mode);
      });
      const endPaint = () => { if (painting == null) return; painting = null; refresh(); };
      addEventListener("pointerup", endPaint); addEventListener("pointercancel", endPaint);
      let t; addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => { drawMap(); refresh(); }, 150); });
    })
    .catch((e) => { $("#map").innerHTML = `<p style="padding:20px">Les données n'ont pas pu être chargées (${e.message}). Ouvrez la page par un serveur web.</p>`; });
})();
