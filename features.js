// Pasti veloci, peso, codice a barre, "cosa mi manca".
const kcalOf = x => x.per100[0] == null ? "?" : Math.round(x.per100[0] * x.grams / 100);
const sumKcal = items => Math.round(items.reduce((a, x) => a + (x.per100[0] || 0) * x.grams / 100, 0));
const copyItem = x => ({ name: x.name, grams: x.grams, per100: x.per100.slice(), src: x.src, grp: x.grp });

// ===================== RECENTI =====================
function recentFoods() {
  const seen = new Map();
  for (const date of Object.keys(db.days).sort().reverse())
    for (const e of [...db.days[date].entries].reverse())
      if (!seen.has(e.name)) seen.set(e.name, e);
  return [...seen.values()].slice(0, 25);
}
let recents = [];
function showAddList(which) {
  document.querySelectorAll(".seg button").forEach(b => b.classList.toggle("on", b.dataset.list === which));
  $("#search-box").hidden = which !== "search";
  if (which === "search") return renderResults($("#q").value);
  if (which === "recent") {
    recents = recentFoods();
    $("#results").innerHTML = recents.map((e, i) => `<li data-act="pick-recent" data-i="${i}"><span>${esc(e.name)}</span><span class="mute">${fmt(e.grams)} g</span></li>`).join("")
      || `<li>Qui compariranno i cibi che registri.</li>`;
  } else {
    $("#results").innerHTML = db.meals.map((m, i) => `<li data-act="use-meal" data-i="${i}"><span>${esc(m.name)} <span class="mute">${m.items.length} alimenti</span></span><span class="mute">${sumKcal(m.items)} kcal</span></li>`).join("")
      || `<li>Nessun pasto salvato: tocca "Salva pasto" nel diario o creane uno nella scheda Cibi.</li>`;
  }
}

// ===================== PASTI SALVATI =====================
let draft = null; // pasto che si sta creando o modificando
function dialogUseMeal(i) {
  const m = db.meals[i];
  openDialog(`<h2>${esc(m.name)}</h2>
  <ul class="list">${m.items.map(x => `<li><span>${esc(x.name)} <span class="mute">${fmt(x.grams)} g</span></span><span class="mute">${kcalOf(x)} kcal</span></li>`).join("")}</ul>
  <label>Quanto ne hai mangiato<select id="mult"><option value="0.5">Metà</option><option value="0.75">Tre quarti</option><option value="1" selected>Una porzione</option><option value="1.5">Una e mezza</option><option value="2">Due</option></select></label>
  ${mealSelect(mealNow())}
  <button class="primary wide" data-act="add-meal" data-i="${i}">Aggiungi al diario</button>
  <div class="row"><button class="wide" data-act="edit-meal" data-i="${i}">Modifica</button><button class="wide" data-act="del-meal" data-i="${i}">Elimina</button></div>`);
}
function dialogEditMeal() {
  openDialog(`<h2>${draft.index == null ? "Nuovo pasto" : "Modifica pasto"}</h2>
  <label>Nome<input id="mname" value="${esc(draft.name)}" placeholder="es. La mia colazione"></label>
  ${draft.items.map((x, i) => `<div class="row item-row"><span>${esc(x.name)}</span><input class="fix grams" type="number" inputmode="decimal" min="1" data-mg="${i}" value="${x.grams}" aria-label="Grammi di ${esc(x.name)}"><button class="fix small" data-act="rm-item" data-i="${i}" aria-label="Togli ${esc(x.name)}">✕</button></div>`).join("") || `<p class="mute">Ancora vuoto.</p>`}
  <label>Aggiungi un alimento<input id="mq" type="search" autocomplete="off" placeholder="cerca nel catalogo"></label>
  <ul class="list" id="mresults"></ul>
  <label>Oppure descrivilo all'IA<textarea id="mdesc" rows="2" placeholder="es. 200 g di yogurt greco, 40 g di avena e una banana"></textarea></label>
  ${effortSelect("meal")}
  <button class="wide" data-act="meal-ai">✨ Aggiungi con l'IA</button><div id="ai-out"></div>
  <button class="primary wide" data-act="save-meal-draft">Salva il pasto</button>`);
}
let mealResults = [];
function searchForMeal(q) {
  mealResults = q ? search(q).slice(0, 8) : [];
  $("#mresults").innerHTML = mealResults.map((f, i) => `<li data-act="meal-pick" data-i="${i}"><span>${esc(f.name)}</span><span class="mute">+ ${f.portion} g</span></li>`).join("");
}
function syncDraft() {
  draft.name = $("#mname").value;
  document.querySelectorAll("[data-mg]").forEach(i => { const g = num(i.value); if (g > 0) draft.items[+i.dataset.mg].grams = Math.min(g, 5000); });
}
// trasforma la risposta dell'IA in alimenti (dal catalogo quando corrispondono)
async function itemsFromText(text, task) {
  const all = catalog();
  const data = await aiCall(aiCfg(task), mealPrompt(text, all.map(f => f.name)));
  return (Array.isArray(data.alimenti) ? data.alimenti : []).slice(0, 20).map(a => {
    const match = a.catalogo && all.find(f => f.name === a.catalogo);
    return { name: match ? match.name : String(a.nome || "Alimento").slice(0, 60), grams: Math.round(Math.min(Math.max(Number(a.grammi) || 100, 1), 3000)),
      per100: (match ? match.per100 : toVector(a.per100)).slice(), src: match ? match.src : "ia", grp: match ? match.grp : AI_GROUPS[a.gruppo] && groupFor(AI_GROUPS[a.gruppo]) };
  }).filter(x => x.per100[0] != null);
}

// ===================== COPIA UN GIORNO =====================
let copyList = [];
const lastDayBefore = date => Object.keys(db.days).filter(d => d < date && db.days[d].entries.length).sort().pop();
function dialogCopy(from) {
  from ||= lastDayBefore(current) || addDays(current, -1);
  copyList = day(from).entries;
  let body = "";
  for (const meal of MEALS) {
    const list = copyList.map((e, i) => [e, i]).filter(([e]) => e.meal === meal);
    if (list.length) body += `<h3>${meal}</h3>` + list.map(([e, i]) => `<label class="check"><input type="checkbox" data-copy="${i}" checked><span>${esc(e.name)} <span class="mute">${fmt(e.grams)} g</span></span></label>`).join("");
  }
  openDialog(`<h2>Copia da un altro giorno</h2>
  <label>Giorno da copiare<input id="copy-from" type="date" value="${from}" max="${today()}"></label>
  ${from === current ? `<p class="warn">È il giorno che stai già guardando.</p>` : body || `<p class="mute">Quel giorno non ha cibi registrati.</p>`}
  ${body && from !== current ? `<button class="primary wide" data-act="copy-do">Aggiungi a ${current === today() ? "oggi" : nice(current)}</button>` : ""}`);
}

// ===================== PESO =====================
const weightsSorted = () => [...db.weights].sort((a, b) => a.date.localeCompare(b.date));
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / 864e5);
// media degli ultimi 7 giorni per ogni pesata: smorza acqua e sale
const smooth = list => list.map(p => {
  const w = list.filter(q => q.date <= p.date && daysBetween(q.date, p.date) < 7);
  return w.reduce((a, q) => a + q.kg, 0) / w.length;
});
// kg a settimana sulle ultime 4 settimane (retta dei minimi quadrati)
function weightRate(list) {
  if (!list.length) return null;
  const end = list[list.length - 1].date;
  const pts = list.filter(p => daysBetween(p.date, end) <= 28).map(p => [daysBetween(end, p.date), p.kg]);
  if (pts.length < 4 || -Math.min(...pts.map(p => p[0])) < 13) return null;
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const den = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
  return pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / den * 7;
}
function trendText(rate, kg) {
  if (rate == null) return "Per capire l'andamento servono almeno 4 pesate distribuite su 2 settimane.";
  const g = db.profile?.goals || {}, pct = rate / kg * 100;
  const base = `Nelle ultime 4 settimane: ${rate > 0 ? "+" : ""}${rate.toFixed(2).replace(".", ",")} kg a settimana. `;
  if (pct < -1) return base + "Stai scendendo molto in fretta: aggiungi 150-250 kcal al giorno e, se ti senti debole, parlane con un medico.";
  if (g.perdere) {
    if (pct <= -0.25) return base + "È un buon ritmo, non serve cambiare nulla.";
    return base + (g.massa ? "Il peso è quasi fermo: con i pesi può succedere, controlla il girovita. Se anche quello non cala, togli 100-150 kcal."
      : "Il peso è quasi fermo: controlla di registrare tutto, olio compreso. Se è così, togli 100-150 kcal.");
  }
  if (g.massa) return base + (rate > 0.1 ? (pct > 0.5 ? "Stai salendo in fretta: puoi togliere 100-150 kcal." : "Stai salendo con gradualità.") : "Per ora non stai salendo: puoi aggiungere 100-200 kcal.");
  return base + (Math.abs(pct) < 0.25 ? "Peso stabile." : "Il peso si sta muovendo.");
}
function chart(list) {
  const pts = list.filter(p => daysBetween(p.date, today()) <= 90);
  if (pts.length < 2) return "";
  const avg = smooth(pts), first = pts[0].date, span = Math.max(daysBetween(first, pts[pts.length - 1].date), 1);
  let lo = Math.min(...pts.map(p => p.kg)), hi = Math.max(...pts.map(p => p.kg));
  const pad = Math.max((hi - lo) * .15, .5); lo -= pad; hi += pad;
  const x = p => 38 + daysBetween(first, p.date) / span * 270, y = v => 10 + (hi - v) / (hi - lo) * 120;
  const short = d => new Date(d + "T12:00").toLocaleDateString("it-IT", { day: "numeric", month: "short" });
  return `<svg class="chart" viewBox="0 0 320 152" role="img" aria-label="Grafico del peso">
  ${[hi - pad, (hi + lo) / 2, lo + pad].map(v => `<line x1="36" x2="312" y1="${y(v)}" y2="${y(v)}" class="grid-line"/><text x="0" y="${y(v) + 4}">${v.toFixed(1)}</text>`).join("")}
  <polyline class="avg" points="${pts.map((p, i) => `${x(p)},${y(avg[i])}`).join(" ")}"/>
  ${pts.map(p => `<circle cx="${x(p)}" cy="${y(p.kg)}" r="3.2"/>`).join("")}
  <text x="36" y="149">${short(first)}</text><text x="312" y="149" text-anchor="end">${short(pts[pts.length - 1].date)}</text></svg>
  <p class="mute">Punti: le pesate. Linea: media di 7 giorni.</p>`;
}
function weightCard() {
  const list = weightsSorted(), last = list[list.length - 1];
  let html = `<div class="card"><h2>Peso</h2>
  <div class="grid"><label>Peso (kg)<input id="wkg" type="number" inputmode="decimal" step="0.1" placeholder="${last ? last.kg : db.profile?.weight || ""}"></label>
  <label>Girovita cm (facoltativo)<input id="wwaist" type="number" inputmode="decimal" step="0.5"></label></div>
  <label>Data<input id="wdate" type="date" value="${today()}" max="${today()}"></label>
  <button class="primary wide" data-act="add-weight">Segna la pesata</button>`;
  if (!list.length) return html + `<p class="mute">Pesati al mattino, sempre nelle stesse condizioni: 2 o 3 volte a settimana bastano.</p></div>`;
  const rate = weightRate(list);
  html += chart(list) + `<p>${trendText(rate, last.kg)}</p>`;
  if (rate < 0 && db.profile?.goals?.perdere && daysBetween(list[0].date, last.date) < 28) html += `<p class="mute">Nelle prime settimane di dieta una parte del calo è acqua: il ritmo vero si vede più avanti.</p>`;
  const waists = list.filter(p => p.waist);
  if (waists.length > 1) { const d = waists[waists.length - 1].waist - waists[0].waist; html += `<p class="mute">Girovita: ${fmt(waists[waists.length - 1].waist)} cm (${d > 0 ? "+" : ""}${fmt(d)} cm dalla prima misura).</p>`; }
  if (db.profile && Math.abs(last.kg - db.profile.weight) >= 1) html += `<button class="wide" data-act="use-weight">Aggiorna la scheda a ${last.kg} kg</button>`;
  if (ready()) html += `${effortSelect("weight")}<button class="wide" data-act="ai-weight">✨ Chiedi un parere all'IA</button><div id="ai-out"></div>`;
  html += `<details><summary>Ultime pesate</summary><ul class="list">${list.slice(-8).reverse().map(p => `<li><span>${nice(p.date)}: <b>${p.kg} kg</b>${p.waist ? `, vita ${p.waist} cm` : ""}</span><button class="small" data-act="del-weight" data-date="${p.date}">Elimina</button></li>`).join("")}</ul></details>`;
  return html + `</div>`;
}
let aiKcal = null;
async function weightAdvice() {
  const p = db.profile, list = weightsSorted().slice(-30);
  const logged = Object.keys(db.days).sort().filter(d => d >= addDays(today(), -14) && d < today() && db.days[d].entries.length && !looksPartial(d));
  const mean = logged.length ? Math.round(logged.reduce((a, d) => a + sumKcal(db.days[d].entries), 0) / logged.length) : null;
  const t = targetsFor(p, db.overrides);
  const data = await aiCall(aiCfg("weight"), `Adulto: sesso ${p.sex}, ${p.age} anni, ${p.height} cm, ${p.weight} kg in scheda, obiettivi: ${Object.keys(p.goals || {}).filter(k => p.goals[k]).join(", ")}.
Calorie obiettivo: ${Math.round(t.kcal)} (minimo consentito ${Math.round(energy(p).floor)}). Media registrata negli ultimi 14 giorni: ${mean ?? "nessun dato"} kcal su ${logged.length} giorni.
Pesate (data, kg, girovita cm): ${list.map(w => `${w.date} ${w.kg}${w.waist ? " " + w.waist : ""}`).join("; ")}.
Commenta l'andamento in modo sobrio e, solo se i dati bastano, proponi nuove calorie. Non sostituirti a un medico.
Rispondi SOLO con JSON: {"commento":"massimo 4 frasi in italiano","kcal":numero oppure null}`);
  aiKcal = data.kcal ? sanitizeTargets({ kcal: data.kcal }, p).kcal : null;
  if (!$("#ai-out")) return;
  $("#ai-out").innerHTML = `<div class="item"><p>${esc(data.commento)}</p>${aiKcal && Math.abs(aiKcal - t.kcal) >= 30 ? `<p>Calorie: ${Math.round(t.kcal)} → <b>${aiKcal}</b></p><button class="primary wide" data-act="ai-kcal">Applica</button>` : ""}</div>`;
}

// ===================== COSA MI MANCA =====================
const NO_SUGGEST = /^(Sale|Zucchero|Miele|Aglio|Farina|Olio|Burro$|Panna|Vino|Birra|Energy|Cola|Maionese|Ketchup|Salsa|Aceto|Caffè|Proteine whey)/;
// niente fast food, dolci e piatti ricchi tra i suggerimenti (il minestrone resta)
const NO_SUGGEST_CAT = /fast food|Dolci/;
let suggestions = [], gaps = [];
function computeSuggestions() {
  const t = targetsFor(db.profile, db.overrides), show = db.profile.show || {};
  const { sum, coverage } = totals(day(current).entries);
  const left = t.kcal - sum.kcal;
  gaps = NUTRIENTS.filter(n => (n.type === "min" || n.k === "prot") && n.k !== "vD" && show[n.g] !== false && coverage[n.k] >= 0.7)
    .map(n => ({ ...n, gap: Math.max(0, 1 - sum[n.k] / t[n.k]) })).filter(n => n.gap > 0.15).sort((a, b) => b.gap * b.w - a.gap * a.w);
  if (!gaps.length || left < 50) return { left, list: [] };
  const scored = [];
  for (const f of catalog()) {
    if (NO_SUGGEST.test(f.name) || NO_SUGGEST_CAT.test(f.cat) && f.name !== "Minestrone" || /carbonara/i.test(f.name) || db.hidden.includes(f.name) || !f.per100[0] && f.per100[0] !== 0) continue;
    const grams = Math.round(Math.min(f.portion, f.per100[0] > 0 ? left / f.per100[0] * 100 : f.portion) / 5) * 5;
    if (grams < f.portion * 0.5) continue;
    const got = k => (valueOf(f, k) || 0) * grams / 100;
    let score = gaps.reduce((a, n) => a + Math.min(got(n.k) / t[n.k], n.gap) * (n.k === "prot" ? 2.5 : n.w), 0);
    // penalità per ciò che è già vicino o oltre il limite
    for (const k of ["sat", "na", "zuc"]) score -= Math.max(0, got(k) - Math.max(0, t[k] - sum[k])) / t[k] * 2 + got(k) / t[k] * 0.25;
    score -= got("kcal") / t.kcal * 0.9;
    if (score > 0.05) scored.push({ food: f, grams, score, helps: gaps.filter(n => got(n.k) / t[n.k] >= 0.12).slice(0, 3).map(n => n.n.toLowerCase()) });
  }
  scored.sort((a, b) => b.score - a.score);
  const per = {}, list = [];
  for (const s of scored) {
    if ((per[s.food.cat] = (per[s.food.cat] || 0) + 1) > 2) continue;
    list.push(s);
    if (list.length === 6) break;
  }
  return { left, list };
}
function dialogMissing() {
  const { left, list } = computeSuggestions();
  suggestions = list;
  openDialog(`<h2>Cosa mi manca</h2>
  <p>${left >= 50 ? `Ti restano circa <b>${Math.round(left)} kcal</b>.` : "Hai già raggiunto le calorie di oggi."}</p>
  ${gaps.length ? `<p class="mute">Sei indietro soprattutto con: ${gaps.slice(0, 5).map(n => n.n.toLowerCase()).join(", ")}.</p>` : `<p class="mute">Con i dati registrati non ti manca nulla di rilevante.</p>`}
  ${list.length ? `<ul class="list">${list.map((s, i) => `<li data-act="pick-suggestion" data-i="${i}"><span>${esc(s.food.name)} <span class="mute">${s.grams} g, ${Math.round(s.food.per100[0] * s.grams / 100)} kcal${s.helps.length ? "<br>aiuta con " + s.helps.join(", ") : ""}</span></span><button class="small" data-act="hide-food" data-i="${i}">Non mi piace</button></li>`).join("")}</ul>` : ""}
  ${db.hidden.length ? `<button class="wide small" data-act="unhide">Ripristina i ${db.hidden.length} cibi nascosti</button>` : ""}
  <label>Preferenze per l'IA (facoltative)<input id="wish" placeholder="es. qualcosa di veloce, senza pesce"></label>
  ${effortSelect("missing")}
  <button class="wide" data-act="ai-missing">✨ Chiedi un'idea all'IA</button><div id="ai-out"></div>`);
}
async function missingAdvice() {
  const { left } = computeSuggestions();
  const data = await aiCall(aiCfg("missing"), `Diario alimentare di un adulto. Calorie ancora disponibili oggi: ${Math.round(left)}. Nutrienti indietro: ${gaps.slice(0, 8).map(n => `${n.n} (manca ${Math.round(n.gap * 100)}%)`).join(", ") || "nessuno"}.
Già mangiato: ${day(current).entries.map(e => e.name).join(", ") || "nulla"}. Preferenze: "${$("#wish").value.trim() || "nessuna"}".
Proponi fino a 3 spuntini o pasti semplici, facili da trovare in Italia, senza superare le calorie disponibili. Se le calorie sono finite, dillo senza insistere.
Rispondi SOLO con JSON: {"idee":[{"titolo":"...","descrizione":"alimenti con grammi"}]}`);
  if (!$("#ai-out")) return;
  const ideas = (Array.isArray(data.idee) ? data.idee : []).slice(0, 3);
  $("#ai-out").innerHTML = ideas.map(x => `<div class="item"><b>${esc(x.titolo)}</b><p>${esc(x.descrizione)}</p></div>`).join("") || `<p class="mute">Nessuna idea proposta.</p>`;
}

// ===================== CODICE A BARRE =====================
let scan = null, found = null;
function stopScan() {
  if (!scan) return;
  clearInterval(scan.timer); scan.stream?.getTracks().forEach(t => t.stop()); scan = null;
}
function dialogBarcode(q = "") {
  outSel = "#bc-out"; hits = []; picked = false;
  openDialog(`<h2>Prodotti confezionati</h2>
  <label>Cerca per nome e marca<div class="row"><input id="pq" type="search" enterkeyhint="search" autocomplete="off" placeholder="es. gocciole pavesi" value="${esc(q)}"><button class="fix" data-act="prod-search">Cerca</button></div></label>
  <div id="ps-out"></div>
  <h3>Oppure con il codice a barre</h3>
  <button class="primary wide" data-act="scan-live">Inquadra con la fotocamera</button>
  <video id="video" playsinline muted hidden></video>
  <label>Scegli o scatta una foto del codice<input id="bcfile" type="file" accept="image/*"></label>
  <label>Oppure scrivi il numero<div class="row"><input id="code" type="text" inputmode="numeric" placeholder="es. 8001234567890"><button class="fix" data-act="code-search">Cerca</button></div></label>
  <div id="bc-out"></div>
  <p class="mute">Dati prodotti: Open Food Facts (ODbL), inseriti dai volontari: confrontali con l'etichetta.</p>`);
}

// ----- ricerca per nome -----
let outSel = "#bc-out", hits = [], picked = false, searchId = 0;
// le ricerche riuscite restano sul telefono: rifarle non dipende dal server
const CACHE_KEY = "dieta-ricerche";
const searchCache = new Map((() => {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || "[]").filter(([, v]) => Date.now() - v.at < 30 * 864e5).map(([k, v]) => [k, v]); } catch { return []; }
})());
function remember(key, list) {
  searchCache.delete(key); searchCache.set(key, { at: Date.now(), list });
  while (searchCache.size > 40) searchCache.delete(searchCache.keys().next().value);
  try { localStorage.setItem(CACHE_KEY, JSON.stringify([...searchCache])); } catch { /* spazio pieno: resta in memoria */ }
}
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const SOURCE_KEY = "dieta-fonte";
const lastSource = value => { try { if (value) localStorage.setItem(SOURCE_KEY, value); return localStorage.getItem(SOURCE_KEY); } catch { return null; } };
const PS_FIELDS = "code,product_name,product_name_it,brands,quantity,image_front_small_url,image_small_url";
// il ponte per la ricerca: quello indicato nelle Opzioni, o quello già usato per DeepSeek
function bridgeUrl() {
  const fromAI = [db.ai, db.aiSaved?.deepseek].find(a => a?.provider === "deepseek" && a.base && a.base.replace(/\/+$/, "") !== AI_PRESETS.deepseek.base);
  return (db.bridge || fromAI?.base || "").replace(/\/+$/, "");
}
async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}
// accetto solo immagini che arrivano da Open Food Facts
const offImage = url => /^https:\/\/images\.openfoodfacts\.(org|net)\//.test(url || "") ? url : "";
function normalizeHit(h) {
  let brand = String([].concat(h.brands || [])[0] || "").split(",")[0].replace(/^[a-z]{2}:/, "").trim();
  if (brand === brand.toLowerCase()) brand = brand.replace(/-/g, " ").replace(/(^|\s)\p{L}/gu, c => c.toUpperCase());
  return { code: String(h.code || "").replace(/\D/g, ""), name: String(h.product_name_it || h.product_name || "").trim(), brand, qty: String(h.quantity || ""), img: offImage(h.image_front_small_url || h.image_small_url) };
}
// ricerca "larga": parole in alternativa, con errori di battitura, unite o spezzate
function broadQuery(words, fuzzy) {
  const terms = new Map();
  const add = (w, f) => { if (w.length >= 3 && !terms.has(w)) terms.set(w, f && fuzzy && w.length >= 4 ? `${w}~${w.length >= 6 ? 2 : 1}` : w); };
  words.forEach(w => add(w, true));
  for (let i = 0; i < words.length - 1; i++) add(words[i] + words[i + 1], true);
  for (const w of words) if (w.length >= 9) for (let i = 4; i <= w.length - 4; i++) { add(w.slice(0, i), false); add(w.slice(i), false); }
  return `(${[...terms.values()].slice(0, 14).join(" OR ")})`;
}
// Open Food Facts non ha un indirizzo di ricerca sempre aperto ai browser: provo in ordine ponte, servizio nuovo, servizio vecchio
async function searchRound(q) {
  const bridge = bridgeUrl();
  const clean = q.toLowerCase().replace(/[^\p{L}\p{N}%' ]/gu, " ").replace(/\s+/g, " ").trim();
  const words = clean.split(" ").filter(w => !STOP.test(w));
  if (!words.length) words.push(clean);
  const sal = base => async (text, italy) => (await getJson(`${base}?${new URLSearchParams({ q: italy ? `${text} countries_tags:"en:italy"` : text, langs: "it", page_size: 30, fields: PS_FIELDS })}`)).hits;
  const old = async (text, italy) => (await getJson("https://world.openfoodfacts.org/cgi/search.pl?" + new URLSearchParams({ search_terms: text, search_simple: 1, action: "process", json: 1, page_size: 30, fields: PS_FIELDS,
    ...(italy ? { tagtype_0: "countries", tag_contains_0: "contains", tag_0: "italy" } : {}) }))).products;
  const last = lastSource();
  const sources = [bridge && { id: "ponte", run: sal(bridge + "/cerca"), lucene: true }, { id: "nuovo", run: sal("https://search.openfoodfacts.org/search"), lucene: true }, { id: "vecchio", run: old }]
    .filter(Boolean).sort((a, b) => (b.id === last) - (a.id === last));
  let failed = false, empty = false;

  for (const { id, run, lucene } of sources) {
    let incomplete = false;
    const lost = () => { incomplete = true; };
    const found = new Map(); // codice → prodotto
    const ask = async (text, italy, exact) => {
      const list = await run(text, italy);
      if (!Array.isArray(list)) throw new Error("risposta inattesa");
      for (const h of list.map(normalizeHit)) {
        if (h.code.length < 8 || !h.name || found.has(h.code)) continue;
        h.score = matchScore(q, `${h.name} ${h.brand}`); h.exact = exact;
        found.set(h.code, h);
      }
    };
    const good = () => [...found.values()].filter(h => h.score >= 0.75).length;
    const more = async italy => {
      if (lucene) {
        // se il servizio non capisce la ricerca approssimata, riprovo senza
        try { await ask(broadQuery(words, true), italy); } catch { await ask(broadQuery(words, false), italy).catch(lost); }
      } else if (words.length > 1) {
        for (const w of [...words].sort((a, b) => b.length - a.length).slice(0, 2)) await ask(w, italy).catch(lost);
      }
    };
    try { await ask(clean, true, true); } catch { failed = true; continue; }
    if (good() < 5) await more(true);
    if (!good()) { await ask(clean, false, true).catch(lost); if (!good()) await more(false); }
    const list = [...found.values()].filter(h => h.exact || h.score >= 0.55)
      .sort((a, b) => Math.round(b.score * 10) - Math.round(a.score * 10) || !!b.img - !!a.img).slice(0, 25);
    // un elenco vuoto dopo richieste fallite non vuol dire che il prodotto non c'è
    if (!list.length) { if (incomplete) failed = true; else empty = true; continue; }
    lastSource(id);
    await addImages(list);
    return list;
  }
  // "incerto": una fonte non trova nulla ma un'altra non ha risposto
  return empty ? (failed ? "incerto" : []) : null;
}
// il server a tratti non risponde: riprovo da solo, con una pausa più lunga ogni volta
async function searchOnline(q, progress) {
  const start = Date.now();
  let nothing = false;
  for (const [i, pause] of [0, 1500, 4000].entries()) {
    if (pause) {
      if (Date.now() - start > 25000 || !navigator.onLine) break;
      progress(`Open Food Facts è lento, riprovo (${i + 1} di 3)…`);
      await wait(pause);
    }
    const list = await searchRound(q);
    if (Array.isArray(list)) return list;
    if (list === "incerto") { nothing = true; if (i) break; }
  }
  return nothing ? [] : null;
}
// se la ricerca non ha restituito foto, le chiedo tutte insieme con i codici
async function addImages(list) {
  if (!list.length || list.some(h => h.img)) return;
  try {
    const data = await getJson("https://world.openfoodfacts.org/api/v2/search?" + new URLSearchParams({ code: list.map(h => h.code).join(","), fields: "code,image_front_small_url", page_size: list.length }));
    const images = new Map((data.products || []).map(p => [String(p.code), offImage(p.image_front_small_url)]));
    list.forEach(h => h.img = images.get(h.code) || "");
  } catch { /* senza foto si vede comunque l'elenco */ }
}
function showHits() {
  picked = false;
  const out = $("#ps-out"); if (!out) return;
  out.innerHTML = hits.length ? `<ul class="list">${hits.map((h, i) => `<li data-act="prod-pick" data-i="${i}">${h.img ? `<img class="thumb" src="${esc(h.img)}" alt="" loading="lazy">` : `<span class="thumb none">senza foto</span>`}<span class="grow">${esc(h.name)}${h.brand || h.qty ? `<br><span class="mute">${esc([h.brand, h.qty].filter(Boolean).join(", "))}</span>` : ""}</span><span class="mute">›</span></li>`).join("")}</ul>`
    : `<p class="mute">Nessun prodotto trovato. Prova con meno parole, per esempio solo nome o marca.</p><button class="wide" data-act="ps-manual">Crea il cibo a mano o dall'etichetta</button>`;
}
async function searchProducts() {
  const q = $("#pq").value.trim();
  if (q.length < 2) return toast("Scrivi almeno 2 lettere.");
  stopScan(); $("#bc-out").innerHTML = ""; outSel = "#ps-out";
  const id = ++searchId, key = q.toLowerCase();
  $("#ps-out").innerHTML = `<p class="mute">Cerco…</p>`;
  const current = () => id === searchId && $("#ps-out") && $("#pq").value.trim() === q;
  const saved = searchCache.get(key)?.list;
  const list = saved || await searchOnline(q, text => { if (current()) $("#ps-out").innerHTML = `<p class="mute">${text}</p>`; });
  if (!current()) return;
  if (list) { if (!saved && list.length) remember(key, list); hits = list; return showHits(); }
  hits = [];
  $("#ps-out").innerHTML = `<p class="warn">${navigator.onLine ? "Open Food Facts non risponde in questo momento: è il loro server, non il tuo telefono." : "Sei senza connessione."}</p>
  <button class="primary wide" data-act="prod-search">Riprova</button>
  ${navigator.onLine && !lastSource() && !bridgeUrl() ? `<p class="mute">Se succede sempre, attiva il ponte gratuito (vedi istruzioni e Opzioni).</p>` : ""}
  <button class="wide" data-act="ps-manual">Crea il cibo a mano o dall'etichetta</button>`;
}
const bcMsg = html => {
  const o = $(outSel); if (!o) return;
  o.innerHTML = (picked && outSel === "#ps-out" ? `<button class="small" data-act="ps-back">‹ Risultati</button>` : "") + html;
};
function loadZxing() {
  if (window.ZXing) return Promise.resolve();
  return new Promise((ok, ko) => {
    const s = document.createElement("script"); s.src = "zxing.js"; s.onload = ok;
    s.onerror = () => { s.remove(); ko(new Error("Lettore non disponibile: controlla la connessione o scrivi il numero.")); };
    document.head.appendChild(s);
  });
}
async function makeDetector() {
  try {
    if ("BarcodeDetector" in window && (await BarcodeDetector.getSupportedFormats()).includes("ean_13")) {
      const d = new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
      return async canvas => (await d.detect(canvas))[0]?.rawValue;
    }
  } catch { /* si passa al lettore incluso */ }
  await loadZxing();
  const Z = window.ZXing, reader = new Z.MultiFormatReader();
  reader.setHints(new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]], [Z.DecodeHintType.TRY_HARDER, true]]));
  return async canvas => {
    try { return reader.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas)))).getText(); }
    catch { return null; }
  };
}
function drawTo(source, w, h, max, turn) {
  const s = Math.min(1, max / Math.max(w, h)), c = document.createElement("canvas");
  const cw = Math.round(w * s), ch = Math.round(h * s);
  c.width = turn ? ch : cw; c.height = turn ? cw : ch;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (turn) { g.translate(ch, 0); g.rotate(Math.PI / 2); }
  g.drawImage(source, 0, 0, cw, ch);
  return c;
}
async function scanLive() {
  stopScan(); outSel = "#bc-out"; picked = false; $("#ps-out").innerHTML = "";
  const video = $("#video"), mine = scan = {};
  try {
    const detect = await makeDetector();
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } });
    if (scan !== mine || !video.isConnected) return stream.getTracks().forEach(t => t.stop());
    mine.stream = stream; video.srcObject = stream; video.hidden = false; await video.play();
    bcMsg(`<p class="mute">Tieni il codice orizzontale, ben illuminato, a circa 15 cm.</p>`);
    let working = false, turn = false;
    mine.timer = setInterval(async () => {
      if (working || !video.videoWidth) return;
      working = true; turn = !turn;
      const code = await detect(drawTo(video, video.videoWidth, video.videoHeight, 1280, false)).catch(() => null);
      working = false;
      if (code && scan === mine) { stopScan(); video.hidden = true; navigator.vibrate?.(60); lookup(code); }
    }, 250);
  } catch (e) {
    stopScan();
    bcMsg(`<p class="warn">${e.name === "NotAllowedError" ? "Permesso fotocamera negato: abilitalo nelle impostazioni del browser, oppure usa una foto." : e.name === "NotFoundError" ? "Nessuna fotocamera trovata." : esc(e.message)}</p>`);
  }
}
async function scanPhoto(file) {
  stopScan(); outSel = "#bc-out"; picked = false; $("#ps-out").innerHTML = ""; bcMsg(`<p class="mute">Leggo il codice…</p>`);
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error("Non riesco ad aprire questa immagine.")); i.src = url; });
    const detect = await makeDetector();
    for (const [max, turn] of [[1600, false], [1600, true], [900, false], [900, true]]) {
      const code = await detect(drawTo(img, img.width, img.height, max, turn));
      if (code) return lookup(code);
    }
    bcMsg(`<p class="warn">Non leggo nessun codice. Riprova più da vicino o scrivi il numero.</p>`);
  } catch (e) { bcMsg(`<p class="warn">${esc(e.message)}</p>`); }
  finally { URL.revokeObjectURL(url); }
}
// Open Food Facts riporta minerali e vitamine in grammi: li converto nelle unità dell'app
const OFF = { kcal: ["energy-kcal", 1], prot: ["proteins", 1], carb: ["carbohydrates", 1], zuc: ["sugars", 1], fib: ["fiber", 1], fat: ["fat", 1],
  sat: ["saturated-fat", 1], na: ["sodium", 1000], k: ["potassium", 1000], ca: ["calcium", 1000], fe: ["iron", 1000], mg: ["magnesium", 1000], zn: ["zinc", 1000],
  p: ["phosphorus", 1000], se: ["selenium", 1e6], vA: ["vitamin-a", 1e6], vC: ["vitamin-c", 1000], vD: ["vitamin-d", 1e6], vE: ["vitamin-e", 1000],
  b1: ["vitamin-b1", 1000], b2: ["vitamin-b2", 1000], b3: ["vitamin-pp", 1000], b6: ["vitamin-b6", 1000], fol: ["vitamin-b9", 1e6], b12: ["vitamin-b12", 1e6] };
function fromOff(code, p) {
  const n = p.nutriments || {};
  const value = k => {
    if (!OFF[k]) return null; // l'acqua non è in etichetta: la stima valueOf
    const [key, mult] = OFF[k], raw = n[key + "_100g"];
    if (raw === undefined || raw === "") return null;
    return +(Number(raw) * mult).toFixed(3);
  };
  const obj = Object.fromEntries(NKEYS.map(k => [k, value(k)]));
  if (obj.kcal == null && n["energy_100g"] != null) obj.kcal = Math.round(n["energy_100g"] / 4.184);
  const name = [p.product_name_it || p.product_name || "Prodotto " + code, (p.brands || "").split(",")[0]].filter(Boolean).join(" · ").slice(0, 60);
  return { name, code, per100: toVector(obj), portion: Math.round(Number(p.serving_quantity)) || 100, src: "off" };
}
// i database compilati dagli utenti hanno errori: le calorie devono tornare coi macro
function implausible(v) {
  const g = k => v[IDX[k]];
  if (["kcal", "prot", "carb", "fat"].some(k => g(k) == null)) return false;
  const calc = g("prot") * 4 + g("carb") * 4 + g("fat") * 9 + (g("fib") || 0) * 2;
  return Math.abs(calc - g("kcal")) > Math.max(40, g("kcal") * 0.25);
}
let lookupId = 0, retryCode = "";
// riprova se il server è in difficoltà (errori 5xx o nessuna risposta); un prodotto mancante (404) non è un errore
async function fetchProduct(url, wanted) {
  for (const pause of [0, 1200, 3000]) {
    if (pause) await wait(pause);
    if (!wanted()) break;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
      if (res.status === 429) throw new Error("429");
      if (res.status < 500) return res;
    } catch (e) { if (e.message === "429") throw e; }
    if (!navigator.onLine) break;
  }
  throw new Error("server");
}
async function lookup(code) {
  code = String(code).replace(/\D/g, "");
  if (code.length < 8 || code.length > 14) return bcMsg(`<p class="warn">Il codice deve avere da 8 a 14 cifre.</p>`);
  if ($("#code") && outSel === "#bc-out") $("#code").value = code;
  const mine = db.custom.find(c => c.code === code);
  if (mine) return dialogGrams(catalog().find(f => f.name === mine.name));
  const mineId = ++lookupId;
  bcMsg(`<p class="mute">Cerco ${code}…</p>`);
  const fields = "product_name,product_name_it,brands,nutriments,serving_quantity,image_front_url";
  try {
    const res = await fetchProduct(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=${fields}`, () => mineId === lookupId);
    if (mineId !== lookupId) return;
    const data = await res.json().catch(() => ({}));
    if (!data.product) return notFound(code, "Questo prodotto non è in Open Food Facts.");
    found = fromOff(code, data.product);
    const picture = offImage(data.product.image_front_url);
    if (found.per100[0] == null) return notFound(code, "Il prodotto c'è, ma senza valori nutrizionali.");
    const v = k => found.per100[IDX[k]] == null ? "?" : fmt(found.per100[IDX[k]]);
    bcMsg(`<div class="item">${picture ? `<img class="pimg" src="${esc(picture)}" alt="Foto della confezione">` : ""}<b>${esc(found.name)}</b><p>Per 100 g: ${v("kcal")} kcal, proteine ${v("prot")} g, carboidrati ${v("carb")} g, grassi ${v("fat")} g</p>
    ${implausible(found.per100) ? `<p class="warn">Calorie e macro di questa scheda non tornano tra loro: confrontali con l'etichetta.</p>` : ""}
    <label>Grammi mangiati<input id="bcg" type="number" inputmode="decimal" value="${found.portion}"></label>${mealSelect(mealNow())}
    <button class="primary wide" data-act="off-add">Aggiungi al diario</button><button class="wide" data-act="off-edit">Controlla o correggi i valori</button></div>`);
  } catch (e) {
    if (mineId !== lookupId) return;
    retryCode = code;
    bcMsg(`<p class="warn">${!navigator.onLine ? "Sei senza connessione." : e.message === "429" ? "Troppe richieste a Open Food Facts: aspetta un minuto." : "Open Food Facts non risponde in questo momento: è il loro server, non il tuo telefono."}</p><button class="primary wide" data-act="retry-code">Riprova</button>`);
  }
}
let notFoundCode = "";
function notFound(code, why) {
  notFoundCode = code;
  bcMsg(`<p class="warn">${why}</p><button class="wide" data-act="nf-manual">Inserisci i valori (a mano o con foto dell'etichetta)</button>`);
}
function uniqueName(name) {
  let n = name, i = 2;
  while (catalog().some(f => f.name === n)) n = `${name} (${i++})`;
  return n;
}
// legge la tabella nutrizionale da una foto
async function readLabel(file) {
  const image = await readImage(file);
  const data = await aiCall(aiCfg("label"), `Leggi la tabella nutrizionale nella foto e riporta i valori PER 100 g o 100 ml (${UNITS_HINT}). Il sale va convertito in sodio: sodio mg = sale g × 400. null per ciò che non è scritto: non stimare.
Rispondi SOLO con JSON: {"nome":"nome del prodotto se leggibile, altrimenti null","per100":{${NKEYS.map(k => `"${k}":null`).join(",")}}}`, image);
  const vec = toVector(data.per100);
  if (vec[0] == null) throw new Error("Non riesco a leggere le calorie: rifai la foto più nitida.");
  if ($("#fname")) setFields(vec);
  if (data.nome && $("#fname") && !$("#fname").value) $("#fname").value = String(data.nome).slice(0, 60);
  if ($("#ai-out")) $("#ai-out").innerHTML = `<p class="mute">Valori letti dall'etichetta: controllali prima di salvare.</p>`;
}

// ===================== AZIONI =====================
Object.assign(actions, {
  "add-list": el => showAddList(el.dataset.list),
  "pick-recent": el => { const e = recents[+el.dataset.i]; dialogGrams({ name: e.name, per100: e.per100, src: e.src, grp: e.grp, portion: catalog().find(f => f.name === e.name)?.portion || e.grams }, null, e.grams); },
  "use-meal": el => dialogUseMeal(+el.dataset.i),
  "add-meal": el => {
    const m = db.meals[+el.dataset.i], k = num($("#mult").value) || 1, meal = $("#meal").value;
    m.items.forEach(x => addEntry(meal, x.name, Math.round(x.grams * k), x.per100.slice(), x.src, x.grp));
    save(); closeDialog(); tab = "day"; render(); toast(`${m.name} aggiunto.`);
  },
  "new-meal": () => { draft = { index: null, name: "", items: [] }; dialogEditMeal(); },
  "edit-meal": el => { const i = +el.dataset.i; draft = { index: i, name: db.meals[i].name, items: db.meals[i].items.map(copyItem) }; dialogEditMeal(); },
  "del-meal": el => { if (!confirm("Eliminare questo pasto salvato?")) return; db.meals.splice(+el.dataset.i, 1); save(); closeDialog(); render(); },
  "save-meal": el => {
    const items = day(current).entries.filter(e => e.meal === el.dataset.meal).map(copyItem);
    draft = { index: null, name: `${el.dataset.meal} tipo`, items }; dialogEditMeal();
  },
  "meal-pick": el => { syncDraft(); const f = mealResults[+el.dataset.i]; draft.items.push({ name: f.name, grams: f.portion, per100: f.per100.slice(), src: f.src, grp: f.grp }); dialogEditMeal(); },
  "rm-item": el => { syncDraft(); draft.items.splice(+el.dataset.i, 1); dialogEditMeal(); },
  "meal-ai": el => runAI(el, async () => {
    const text = $("#mdesc").value.trim();
    if (!text) throw new Error("Descrivi prima cosa c'è nel pasto.");
    const items = await itemsFromText(text, "meal");
    if (!items.length) throw new Error("Non ho riconosciuto alimenti.");
    if (!$("#mname")) return;
    syncDraft(); draft.items.push(...items); dialogEditMeal();
  }),
  "save-meal-draft": () => {
    syncDraft();
    const name = draft.name.trim().slice(0, 60);
    if (!name || !draft.items.length) return toast("Servono un nome e almeno un alimento.");
    const meal = { id: uid(), name, items: draft.items };
    if (draft.index == null) db.meals.push(meal); else db.meals[draft.index] = meal;
    save(); closeDialog(); render(); toast("Pasto salvato.");
  },
  copy: () => dialogCopy(),
  "copy-do": () => {
    let n = 0;
    document.querySelectorAll("[data-copy]:checked").forEach(c => { const e = copyList[+c.dataset.copy]; addEntry(e.meal, e.name, e.grams, e.per100.slice(), e.src, e.grp); n++; });
    if (!n) return toast("Nessun cibo selezionato.");
    save(); closeDialog(); render(); toast(`Copiati ${n} alimenti.`);
  },

  "add-weight": () => {
    const kg = num($("#wkg").value), waist = num($("#wwaist").value), date = $("#wdate").value;
    if (!(kg >= 35 && kg <= 300)) return toast("Scrivi un peso tra 35 e 300 kg.");
    if (!date || date > today()) return toast("Scegli una data valida.");
    db.weights = db.weights.filter(w => w.date !== date);
    db.weights.push({ date, kg, ...(waist >= 40 && waist <= 250 ? { waist } : {}) });
    save(); render(); toast("Pesata salvata.");
  },
  "del-weight": el => { db.weights = db.weights.filter(w => w.date !== el.dataset.date); save(); render(); },
  "use-weight": () => {
    const list = weightsSorted(); db.profile.weight = list[list.length - 1].kg; save(); render();
    toast(db.overrides.kcal ? "Peso aggiornato. Le calorie scelte a mano restano: puoi ricalcolarle nella Scheda." : "Peso aggiornato: fabbisogno ricalcolato.");
  },
  "ai-weight": el => runAI(el, weightAdvice),
  "ai-kcal": () => { db.overrides.kcal = aiKcal; save(); render(); toast("Calorie aggiornate."); },

  missing: dialogMissing,
  "pick-suggestion": el => { const s = suggestions[+el.dataset.i]; dialogGrams(s.food, null, s.grams); },
  "hide-food": el => { db.hidden.push(suggestions[+el.dataset.i].food.name); save(); dialogMissing(); },
  unhide: () => { db.hidden = []; save(); dialogMissing(); },
  "ai-missing": el => runAI(el, missingAdvice),

  barcode: () => dialogBarcode(),
  "prod-search": searchProducts,
  "prod-from-q": () => { dialogBarcode($("#q").value.trim()); searchProducts(); },
  "prod-pick": el => { outSel = "#ps-out"; picked = true; lookup(hits[+el.dataset.i].code); },
  "ps-back": showHits,
  "retry-code": () => lookup(retryCode),
  "ps-manual": () => dialogFood(null, { name: $("#pq").value.trim().slice(0, 60), per100: NKEYS.map(() => null), portion: 100, src: "u" }),
  "scan-live": scanLive,
  "code-search": () => { stopScan(); outSel = "#bc-out"; picked = false; $("#ps-out").innerHTML = ""; lookup($("#code").value); },
  "off-add": () => {
    const g = num($("#bcg").value), meal = $("#meal").value;
    if (!(g > 0 && g <= 5000)) return toast("Scrivi i grammi.");
    const food = { ...found, name: uniqueName(found.name) };
    db.custom.unshift(food);
    addEntry(meal, food.name, g, food.per100.slice(), food.src);
    save(); closeDialog(); render(); toast("Aggiunto. Il prodotto è ora tra i tuoi cibi.");
  },
  "off-edit": () => { dialogFood(null, { ...found, name: uniqueName(found.name) }); },
  "nf-manual": () => dialogFood(null, { name: "", code: notFoundCode, per100: NKEYS.map(() => null), portion: 100, src: "u" }),
});

document.addEventListener("keydown", ev => { if (ev.key === "Enter" && ev.target.id === "pq") { ev.preventDefault(); ev.target.blur(); searchProducts(); } });
// una foto che non si carica viene tolta
document.addEventListener("error", ev => { if (ev.target.matches?.("img.thumb, img.pimg")) ev.target.style.visibility = "hidden"; }, true);
document.addEventListener("input", ev => { if (ev.target.id === "mq") searchForMeal(ev.target.value); });
document.addEventListener("change", ev => {
  const el = ev.target;
  if (el.id === "copy-from" && el.value) dialogCopy(el.value);
  if (el.id === "bcfile" && el.files[0]) scanPhoto(el.files[0]);
  if (el.id === "label-file" && el.files[0]) {
    const btn = { textContent: "", disabled: false };
    $("#ai-out").innerHTML = `<p class="mute">Leggo l'etichetta…</p>`;
    pending.fromAI = true;
    runAI(btn, () => readLabel(el.files[0]));
  }
});
$("#dlg").addEventListener("close", stopScan);

// ===================== DA DOVE VIENE =====================
function dialogSource(k, scope) {
  const n = NUTRIENTS.find(x => x.k === k);
  const dates = scope === "week" ? weekUsed().used : [current], days = dates.length || 1;
  const byName = new Map(), unknown = new Set();
  for (const e of dates.flatMap(d => day(d).entries)) {
    const v = valueOf(e, k);
    if (v == null) unknown.add(e.name);
    else byName.set(e.name, (byName.get(e.name) || 0) + v * e.grams / 100 / days);
  }
  const all = [...byName].filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const total = all.reduce((a, x) => a + x[1], 0);
  const list = all.filter(x => x[1] >= total * 0.005); // le tracce non aiutano a capire
  const amount = v => `${fmt(v * (n.scale || 1))} ${n.u}`;
  openDialog(`<h2>${n.n}: da dove viene</h2>
  <p class="mute">${scope === "week" ? `Media al giorno su ${days} ${days === 1 ? "giorno" : "giorni"}` : nice(current)}: ${amount(total)}.</p>
  ${list.slice(0, 12).map(([name, v]) => `<div class="nut"><div class="nut-top"><span>${esc(name)}</span><span class="mute">${amount(v)} (${Math.round(v / total * 100)}%)</span></div><div class="bar"><i style="width:${v / total * 100}%"></i></div></div>`).join("") || `<p>Nessuno dei cibi registrati ne contiene.</p>`}
  ${list.length > 12 ? `<p class="mute">Altri ${list.length - 12} cibi ne danno quantità minori.</p>` : ""}
  ${unknown.size ? `<p class="mute">Senza questo dato: ${[...unknown].slice(0, 8).map(esc).join(", ")}${unknown.size > 8 ? " e altri" : ""}.</p>` : ""}
  ${k === "zuc" ? `<p class="mute">Frutta intera, verdura e latte o yogurt bianco non contano.</p>` : ""}`);
}

// ===================== GRUPPI NELLA SETTIMANA =====================
function groupsCard() {
  if (!ready() || db.profile.show?.alimenti === false) return "";
  const dates = lastWeek().filter(x => day(x).entries.length);
  if (!dates.length) return "";
  const rows = weekly(dates.flatMap(x => day(x).entries), dates.length);
  return `<div class="card"><h2>Alimenti della settimana</h2><p class="mute">Porzioni negli ultimi 7 giorni, su ${dates.length} ${dates.length === 1 ? "registrato" : "registrati"}.</p>` + rows.map(r => {
    const lv = r.early ? "" : `L${r.level}`;
    const tag = r.early ? "presto per dirlo" : LEVELS[r.level];
    const count = fmt(r.count);
    return `<div class="nut"><div class="nut-top"><span>${r.n} <span class="mute">${count} / ${r.type === "min" ? "min" : "max"} ${r.goal}</span></span><span class="tag ${lv}">${tag}</span></div><div class="bar"><i class="${lv}" style="width:${Math.min(100, r.count / r.goal * 100)}%"></i></div></div>`;
  }).join("") + `<p class="mute">Una porzione: 150 g di legumi cotti (50 g secchi) o di pesce, 100 g di carne rossa, 50 g di salumi. Sono indicazioni alimentari diffuse in Italia (SINU, CREA), non cambiano il voto del giorno.</p></div>`;
}

// ===================== ACQUA =====================
const liters = ml => (ml / 1000).toFixed(1).replace(".", ",") + " l";
function waterCard(date) {
  const d = day(date), food = Math.round(totals(d.entries).sum.water), drunk = d.water || 0;
  if (!db.waterOn) return d.entries.length ? `<p class="mute water-line">Acqua in cibi e bevande del diario: circa ${liters(food)}.</p>` : "";
  const goal = waterGoal(db.profile), all = food + drunk;
  return `<div class="card"><h2>Acqua</h2>
  <div class="nut"><div class="nut-top"><span>${liters(all)} <span class="mute">su ${liters(goal)}</span></span><span class="mute">bevuta ${liters(drunk)}, dai cibi ${liters(food)}</span></div><div class="bar"><i style="width:${Math.min(100, all / goal * 100)}%;--c:#3b92d6;background:#3b92d6"></i></div></div>
  <div class="row"><button data-act="water" data-ml="200">+ Bicchiere</button><button data-act="water" data-ml="500">+ 500 ml</button><button class="fix" data-act="water" data-ml="-200" aria-label="Togli un bicchiere" ${drunk ? "" : "disabled"}>−</button></div>
  <p class="mute">Il riferimento EFSA conta tutta l'acqua, cibi compresi. Un bicchiere: 200 ml. Se l'acqua è già nel diario, non segnarla di nuovo qui.</p></div>`;
}

// ===================== PROMEMORIA BACKUP =====================
function backupCard() {
  const used = Object.values(db.days).filter(d => d.entries.length).length;
  if (used < 5 || db.backupSnooze > today() || db.lastBackup && daysBetween(db.lastBackup, today()) <= 14) return "";
  return `<div class="card"><h2>Fai una copia dei dati</h2><p class="mute">Stanno solo su questo telefono. ${db.lastBackup ? `L'ultima esportazione è di ${daysBetween(db.lastBackup, today())} giorni fa.` : "Non li hai ancora esportati."}</p>
  <div class="row"><button class="primary" data-act="export">Esporta</button><button data-act="backup-later">Più tardi</button></div></div>`;
}

// ===================== RICETTE =====================
let recipe = null; // ricetta che si sta creando o modificando
const rawWeight = items => items.reduce((a, x) => a + x.grams, 0);
// valori per 100 g di piatto cotto
function recipeFood(items, cooked) {
  const raw = rawWeight(items), total = cooked || raw;
  const energyOf = x => Math.max((x.per100[IDX.kcal] || 0) * x.grams / 100, 1);
  const all = items.reduce((a, x) => a + energyOf(x), 0);
  const per100 = NKEYS.map((k, i) => {
    let sum = 0, missing = 0;
    for (const x of items) {
      const v = k === "zuc" || k === "water" ? valueOf(x, k) : x.per100[i];
      if (v == null) missing += energyOf(x); else sum += v * x.grams / 100;
    }
    if (missing / all > 0.15) return null;
    // in cottura il peso cambia per l'acqua che evapora o viene assorbita
    if (k === "water") return +Math.min(100, Math.max(0, sum + total - raw) * 100 / total).toFixed(1);
    return +(sum * 100 / total).toFixed(3);
  });
  const grp = {};
  for (const x of items) for (const [k, v] of Object.entries(groupOf(x))) grp[k] = (grp[k] || 0) + v * x.grams / total;
  return { per100, grp };
}
function dialogRecipe(existing) {
  if (existing !== undefined) recipe = existing
    ? { old: existing, name: existing.name, items: existing.recipe.items.map(copyItem), cooked: existing.recipe.cooked, portions: existing.recipe.portions }
    : { old: null, name: "", items: [], cooked: null, portions: null };
  openDialog(`<h2>${recipe.old ? "Modifica ricetta" : "Nuova ricetta"}</h2>
  <label>Nome<input id="rname" value="${esc(recipe.name)}" placeholder="es. Ragù di casa"></label>
  <h3>Ingredienti (peso a crudo)</h3>
  ${recipe.items.map((x, i) => `<div class="row item-row"><span>${esc(x.name)}</span><input class="fix grams" type="number" inputmode="decimal" min="1" data-rg="${i}" value="${x.grams}" aria-label="Grammi di ${esc(x.name)}"><button class="fix small" data-act="recipe-rm" data-i="${i}" aria-label="Togli ${esc(x.name)}">✕</button></div>`).join("") || `<p class="mute">Aggiungi tutto quello che ci va, olio e sale compresi.</p>`}
  <label>Aggiungi un ingrediente<input id="rq" type="search" autocomplete="off" placeholder="cerca nel catalogo e nei tuoi cibi"></label>
  <ul class="list" id="rresults"></ul>
  <label>Oppure elencali all'IA<textarea id="rdesc" rows="2" placeholder="es. 400 g di macinato, 700 g di passata, 30 g di olio"></textarea></label>
  ${effortSelect("recipe")}
  <button class="wide" data-act="recipe-ai">✨ Aggiungi con l'IA</button><div id="ai-out"></div>
  <label>Peso del piatto cotto in grammi (facoltativo)<input id="rcooked" type="number" inputmode="decimal" min="1" value="${recipe.cooked ?? ""}" placeholder="pesalo senza la pentola"></label>
  <p class="mute">Se lo lasci vuoto uso la somma degli ingredienti: per risotti, sughi ristretti e arrosti i valori per 100 g cambiano parecchio.</p>
  <label>Quante porzioni ne vengono (facoltativo)<input id="rport" type="number" inputmode="numeric" min="1" value="${recipe.portions ?? ""}"></label>
  <button class="primary wide" data-act="recipe-save">Salva la ricetta</button>
  ${recipe.old ? `<button class="wide" data-act="recipe-log">Registra una porzione</button><button class="wide" data-act="recipe-del">Elimina</button><p class="mute">Modificare la ricetta non cambia i giorni già registrati.</p>` : ""}`);
}
let recipeResults = [];
function searchForRecipe(q) {
  recipeResults = q ? search(q).filter(f => f.name !== recipe.old?.name).slice(0, 8) : [];
  $("#rresults").innerHTML = recipeResults.map((f, i) => `<li data-act="recipe-pick" data-i="${i}"><span>${esc(f.name)}</span><span class="mute">+ ${f.portion} g</span></li>`).join("");
}
function syncRecipe() {
  recipe.name = $("#rname").value;
  recipe.cooked = num($("#rcooked").value) > 0 ? Math.min(num($("#rcooked").value), 50000) : null;
  recipe.portions = num($("#rport").value) >= 1 ? Math.min(num($("#rport").value), 100) : null;
  document.querySelectorAll("[data-rg]").forEach(i => { const g = num(i.value); if (g > 0) recipe.items[+i.dataset.rg].grams = Math.min(g, 20000); });
}

Object.assign(actions, {
  source: el => dialogSource(el.dataset.nut, el.dataset.scope),
  water: el => { const d = editDay(current); d.water = Math.min(Math.max((d.water || 0) + +el.dataset.ml, 0), 10000); save(); render(); },
  "backup-later": () => { db.backupSnooze = addDays(today(), 7); save(); render(); },
  "new-recipe": () => dialogRecipe(null),
  "edit-recipe": el => dialogRecipe(db.custom.find(c => c.name === el.dataset.name)),
  "recipe-pick": el => { syncRecipe(); const f = recipeResults[+el.dataset.i]; recipe.items.push({ name: f.name, grams: f.portion, per100: f.per100.slice(), src: f.src, grp: f.grp }); dialogRecipe(); },
  "recipe-rm": el => { syncRecipe(); recipe.items.splice(+el.dataset.i, 1); dialogRecipe(); },
  "recipe-ai": el => runAI(el, async () => {
    const text = $("#rdesc").value.trim();
    if (!text) throw new Error("Scrivi prima gli ingredienti.");
    const items = await itemsFromText(text, "recipe");
    if (!items.length) throw new Error("Non ho riconosciuto alimenti.");
    if (!$("#rname")) return;
    syncRecipe(); recipe.items.push(...items); dialogRecipe();
  }),
  "recipe-save": () => {
    syncRecipe();
    const name = recipe.name.trim().slice(0, 60);
    if (!name || !recipe.items.length) return toast("Servono un nome e almeno un ingrediente.");
    if (catalog().some(f => f.name === name && f.name !== recipe.old?.name)) return toast("Esiste già un cibo con questo nome.");
    const { per100, grp } = recipeFood(recipe.items, recipe.cooked);
    if (per100[0] == null) return toast("Mancano le calorie di troppi ingredienti.");
    const total = recipe.cooked || rawWeight(recipe.items);
    const portion = Math.round(recipe.portions ? total / recipe.portions : Math.min(total, 250));
    const food = { name, per100, grp, portion, src: recipe.items.some(x => x.src === "ia") ? "ia" : "ric", recipe: { items: recipe.items, cooked: recipe.cooked, portions: recipe.portions } };
    if (recipe.old) Object.assign(recipe.old, food); else db.custom.unshift(food);
    save(); closeDialog(); render(); toast("Ricetta salvata.");
  },
  "recipe-log": () => { const c = recipe.old; dialogGrams(catalog().find(f => f.name === c.name)); },
  "recipe-del": () => { if (!confirm("Eliminare questa ricetta?")) return; db.custom = db.custom.filter(c => c !== recipe.old); save(); closeDialog(); render(); },
});
document.addEventListener("input", ev => { if (ev.target.id === "rq") searchForRecipe(ev.target.value); });
