const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = v => { const n = parseFloat(String(v).replace(",", ".")); return isFinite(n) ? n : null; };
const fmt = v => v >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => iso(new Date());
const addDays = (s, n) => { const d = new Date(s + "T12:00"); d.setDate(d.getDate() + n); return iso(d); };
const nice = s => new Date(s + "T12:00").toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const MEALS = ["Colazione", "Pranzo", "Cena", "Spuntino"];

// ---------- dati ----------
const DEFAULT = { effort: {}, howLang: "it", profile: null, overrides: {}, days: {}, custom: [], meals: [], weights: [], hidden: [], waterOn: false, gymOn: false, gym: { days: [], custom: [], tr: {} }, ai: { provider: "gemini", key: "", model: "", base: "" } };
let db = load();
function load() {
  try {
    const raw = localStorage.getItem("dieta"), data = { ...structuredClone(DEFAULT), ...JSON.parse(raw || "{}") };
    if (raw && !data.fix20) try { localStorage.setItem("dieta-prima-2.0", raw); } catch { /* memoria piena: si prosegue senza copia */ }
    return migrate(data, !!raw);
  } catch { return structuredClone(DEFAULT); }
}
// versione 2.0: i valori del catalogo vengono aggiornati anche nei cibi già registrati
function migrate(data, used) {
  if (!data.fix19) delete data.overrides?.zuc; // ora indica gli zuccheri liberi: il vecchio limite non vale più
  const items = [...Object.values(data.days || {}).flatMap(d => d.entries), ...(data.meals || []).flatMap(m => m.items)];
  // i dati più vecchi non hanno le colonne aggiunte dopo
  [...items, ...(data.custom || [])].forEach(x => { while (x.per100.length < NKEYS.length) x.per100.push(null); });
  if (!data.fix20) {
    const mine = new Set((data.custom || []).map(c => c.name)), now = new Map(FOODS.map(f => [f[0], f[4]]));
    items.forEach(x => { if (["u", "r", "m"].includes(x.src) && now.has(x.name) && !mine.has(x.name)) x.per100 = now.get(x.name).slice(); });
    data.news = used && !!data.profile;
  }
  data.fix19 = data.fix20 = true;
  return data;
}
function save() {
  try { localStorage.setItem("dieta", JSON.stringify(db)); }
  catch { toast("Non riesco a salvare: memoria del browser piena o bloccata."); }
}
const day = date => db.days[date] || { entries: [], done: false };
function editDay(date) { return db.days[date] ||= { entries: [], done: false }; }
const catalog = () => [
  ...db.custom.map(c => ({ name: c.name, cat: c.recipe ? "Ricette tue" : "I miei cibi", portion: c.portion || 100, alias: "", per100: c.per100, src: c.src, code: c.code, grp: c.grp })),
  ...FOODS.map(f => ({ name: f[0], cat: f[1], portion: f[2], alias: f[3], per100: f[4], src: f[5], grp: f[6] || {} })),
];
const norm = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
// parole senza accenti e punteggiatura; articoli e preposizioni contano solo se non c'è altro
const STOP = /^(di|da|del|della|al|alla|allo|ai|con|e|il|la|lo|le|gli|i|un|una|in)$/;
const tokens = s => norm(s).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
const keywords = s => { const all = tokens(s), key = all.filter(w => !STOP.test(w)); return key.length ? key : all; };
// lettere sbagliate, mancanti, in più o scambiate fra due parole
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
function wordScore(w, words, joined) {
  let best = w.length >= 4 && joined.includes(w) ? 0.88 : 0;
  for (const t of words) {
    if (t === w) return 1;
    if (w.length >= 3 && t.startsWith(w)) best = Math.max(best, 0.9);
    else if (w.length >= 4 && t.length >= 3) {
      const n = Math.min(distance(w, t), distance(w, t.slice(0, w.length)) + (t.length > w.length + 2 ? 0 : 1));
      if (n <= (w.length >= 7 ? 2 : 1)) best = Math.max(best, 0.85 - n * 0.1);
    }
  }
  return best;
}
// quanto il testo somiglia a ciò che si è scritto, da 0 a 1, anche con spazi sbagliati o parole in disordine
function matchScore(query, text) {
  const q = keywords(query), words = tokens(text), joined = words.join("");
  if (!q.length) return 0;
  if (q.join("").length >= 5 && joined.includes(q.join(""))) return 1;
  const score = q.map(w => {
    const inside = words.filter(t => t.length >= 4 && w.includes(t)).join("").length; // spazio mancante
    return Math.max(wordScore(w, words, joined), Math.min(inside / w.length, 1) * 0.9);
  });
  for (let i = 0; i < q.length - 1; i++) { // spazio di troppo
    const pair = wordScore(q[i] + q[i + 1], words, joined);
    score[i] = Math.max(score[i], pair); score[i + 1] = Math.max(score[i + 1], pair);
  }
  return q.reduce((a, w, i) => a + score[i] * w.length, 0) / q.join("").length;
}
function search(q) {
  const words = norm(q).split(/\s+/).filter(Boolean), all = catalog();
  const exact = all.filter(f => { const h = norm(f.name + " " + f.alias); return words.every(w => h.includes(w)); })
    .sort((a, b) => words.length ? norm(b.name).startsWith(words[0]) - norm(a.name).startsWith(words[0]) : 0);
  if (!words.length || exact.length >= 5) return exact;
  const close = all.filter(f => !exact.includes(f)).map(f => [f, matchScore(q, f.name + " " + f.alias)])
    .filter(x => x[1] >= 0.72).sort((a, b) => b[1] - a[1]).slice(0, 8);
  return [...exact, ...close.map(x => x[0])];
}

// ---------- temi ----------
const VERSION = "2.6";
const THEMES = { default: ["Classico", "#1f6f50"], aero: ["Frutiger Aero", "#0a62c4"], coquette: ["Rosa coquette", "#f7a8c2"], etereo: ["Ethereal Pink", "#c9609c"] };
// decorazioni in movimento, per i temi che le hanno
const els = (cls, names, inner = "") => names.map(n => `<i class="${cls} ${n}">${inner}</i>`).join("");
const FX = {
  aero: { label: "Pesciolini e bolle in movimento", html: els("fish", ["one", "two", "three"], "<b></b>") + els("soap", ["s1", "s2", "s3", "s4"]) },
  etereo: { label: "Petali e farfalle in movimento", html: els("petal", ["p1", "p2", "p3", "p4", "p5", "p6"]) + els("fly", ["one", "two"], "<b></b>") + els("spark", ["k1", "k2", "k3", "k4"]) },
};
function applyTheme() {
  const t = THEMES[db.theme] ? db.theme : "default";
  document.documentElement.dataset.theme = t;
  $('meta[name="theme-color"]').content = THEMES[t][1];
  $("#fx")?.remove();
  if (FX[t] && db.animations !== false) document.body.insertAdjacentHTML("beforeend", `<div id="fx" aria-hidden="true">${FX[t].html}</div>`);
}

// ---------- interfaccia di base ----------
let tab = "day", current = today(), toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.style.display = "block";
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.style.display = "none", 4000);
}
function openDialog(html) {
  window.stopScan?.();
  $("#dlg-body").innerHTML = `<div class="row"><span></span><button class="small fix" data-act="close">Chiudi</button></div>${html}`;
  if (!$("#dlg").open) $("#dlg").showModal();
}
const closeDialog = () => $("#dlg").close();
function render() {
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  const titles = { day: current === today() ? "Oggi" : nice(current), week: "Andamento", foods: "Cibi", gym: "Palestra", profile: "La mia scheda", settings: "Opzioni" };
  $("#title").textContent = titles[tab];
  $("#view").innerHTML = { day: viewDay, week: viewWeek, foods: viewFoods, gym: () => viewGym(), profile: viewProfile, settings: viewSettings }[tab]();
  if (tab === "foods") renderFoodList("");
}

// ---------- voti ----------
const ready = () => profileComplete(db.profile);
const needProfile = () => `<div class="card"><h2>Prima compila la scheda</h2><p>Senza sesso, età, peso e altezza non posso dirti quanto ti serve.</p><button class="primary" data-act="go" data-tab="profile">Compila la scheda</button></div>`;
function nutrientList(rows, scope) {
  let html = `<p class="mute">Tocca una voce per vedere da quali cibi viene.</p>`, group = "";
  for (const r of rows) {
    if (r.g !== group) { group = r.g; html += `<h3>${GROUPS[group]}</h3>`; }
    const lv = r.status === "ok" ? `L${r.level}` : "";
    const tag = r.status === "ok" ? `${LEVELS[r.level]}${r.hint ? " · " + r.hint : ""}`
      : r.status === "incompleto" ? "dati incompleti" : "in corso";
    const goal = r.type === "max" ? "max " : r.type === "min" ? "min " : "";
    const show = v => fmt(v * (r.scale || 1));
    const aim = r.lo != null ? `${show(r.lo)}–${show(r.hi)}` : goal + show(r.target);
    html += `<div class="nut" role="button" tabindex="0" data-act="source" data-nut="${r.k}" data-scope="${scope}"><div class="nut-top"><span>${r.n} <span class="mute">${show(r.amount)} / ${aim} ${r.u}</span></span><span class="tag ${lv}">${tag}</span></div><div class="bar"><i class="${lv}" style="width:${Math.min(100, r.ratio * 100)}%"></i></div></div>`;
  }
  return html;
}
function dayResult(date) {
  const d = day(date), open = date === today() && !d.done;
  const t = totals(d.entries);
  const rows = evaluate(t, targetsFor(db.profile, db.overrides), db.profile.show, open);
  return { d, open, rows, verdict: open || !d.entries.length ? null : overall(rows, t.sum.kcal, energy(db.profile).bmr) };
}
const verdictHtml = v => v ? `<div class="verdict L${v.level}">${LEVELS[v.level]}</div>${v.warning ? `<p class="warn">${v.warning}</p>` : ""}` : "";

// anello delle calorie e barre dei macro
function heroCard(date) {
  const show = db.profile.show || {};
  if (show.kcal === false && show.macro === false) return "";
  const { sum } = totals(day(date).entries), t = targetsFor(db.profile, db.overrides);
  const pct = k => Math.min(100, Math.round(sum[k] / t[k] * 100));
  const ring = show.kcal === false ? "" : `<div class="ring" style="--p:${pct("kcal")}"><div><b>${Math.round(sum.kcal)}</b><span>di ${Math.round(t.kcal)} kcal</span></div></div>`;
  const macros = show.macro === false ? "" : `<ul class="macros">${[["prot", "Proteine"], ["carb", "Carboidrati"], ["fat", "Grassi"]].map(([k, n]) =>
    `<li><div><span>${n}</span><span class="mute">${Math.round(sum[k])}/${Math.round(t[k])} g</span></div><div class="bar"><i style="width:${pct(k)}%;--c:var(--c-${k})"></i></div></li>`).join("")}</ul>`;
  return `<section class="card hero">${ring}${macros}</section>`;
}

function viewDay() {
  const d = day(current);
  const news = db.news ? `<div class="card"><h2>Novità 2.0</h2><p class="mute">Il catalogo ora usa la tabella europea Ciqual (Francia): alcuni valori e voti sono cambiati, anche nei giorni passati. Al posto del sodio vedi il sale, come in etichetta. In più: gruppi di alimenti, ricette tue e, se la vuoi, l'acqua (in Opzioni). Toccando un nutriente vedi da dove viene.</p><button class="wide" data-act="news-ok">Ho capito</button></div>` : "";
  let html = news + (current === today() ? backupCard() : "") + `<div class="row" style="margin-bottom:10px"><button class="fix" data-act="shift" data-n="-1" aria-label="Giorno prima">‹</button><button data-act="today">${nice(current)}</button><button class="fix" data-act="shift" data-n="1" aria-label="Giorno dopo" ${current >= today() ? "disabled" : ""}>›</button></div>
 ${ready() ? heroCard(current) : ""}
  <button class="primary wide" data-act="add" style="margin:0">+ Aggiungi cibo</button>
  <div class="row quick"><button data-act="copy">Copia un giorno</button>${ready() ? `<button data-act="missing">Cosa mi manca</button>` : ""}</div>`;
  if (d.entries.length) {
    html += `<div class="card">`;
    for (const meal of MEALS) {
      const list = d.entries.filter(e => e.meal === meal);
      if (!list.length) continue;
      html += `<h3 class="meal-head">${meal}<button class="small" data-act="save-meal" data-meal="${meal}">Salva pasto</button></h3><ul class="list">` + list.map(e => `<li data-act="entry" data-id="${esc(e.id)}"><span>${esc(e.name)} <span class="mute">${fmt(e.grams)} g${e.src === "ia" ? " · stima IA" : ""}</span></span><span class="mute">${e.per100[0] == null ? "?" : Math.round(e.per100[0] * e.grams / 100)} kcal</span></li>`).join("") + `</ul>`;
    }
    html += `</div>`;
  }
  html += waterCard(current);
  if (!ready()) return html + needProfile();
  const r = dayResult(current);
  html += `<div class="card"><h2>Com'è andata</h2>${verdictHtml(r.verdict)}`;
  if (!d.entries.length) html += `<div class="mascot" aria-hidden="true"></div><p class="mute">Aggiungi quello che mangi per vedere i voti.</p>`;
  else if (r.open) html += `<p class="mute">Giornata in corso: segnalo solo ciò che è già troppo.</p><button class="wide" data-act="done">Ho finito di mangiare per oggi</button>`;
  else if (current === today()) html += `<button class="wide small" data-act="done">Riapri la giornata</button>`;
  return html + (d.entries.length ? nutrientList(r.rows, "day") + DAY_NOTE : "") + `</div>`;
}

const DAY_NOTE = `<p class="mute">Vitamine e minerali contano come media di più giorni: un giorno basso non è un problema. Conta anche il sale che aggiungi tu: registralo alla voce «Sale».</p>`;
function viewWeek() {
  return weightCard() + weekVotes() + groupsCard();
}
const lastWeek = () => Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6));
// giornate complete degli ultimi 7 giorni, quelle su cui si fa la media
const weekUsed = () => {
  const logged = lastWeek().filter(x => day(x).entries.length && (x < today() || day(x).done));
  return { logged, used: logged.filter(x => !looksPartial(x)) };
};
function weekVotes() {
  if (!ready()) return needProfile();
  const dates = lastWeek(), { logged, used } = weekUsed(), skipped = logged.length - used.length;
  const skipNote = skipped ? `<p class="mute">${skipped === 1 ? "Un giorno escluso" : skipped + " giorni esclusi"} dalla media perché sembra${skipped === 1 ? "" : "no"} registrat${skipped === 1 ? "o" : "i"} a metà. Se hai davvero mangiato così poco, è troppo poco.</p>` : "";
  let html = `<div class="card"><div class="week">` + dates.map(x => {
    const v = day(x).entries.length ? dayResult(x).verdict : null;
    return `<button data-act="open-day" data-date="${x}" aria-label="${nice(x)}: ${v ? LEVELS[v.level] : "senza voto"}">${new Date(x + "T12:00").toLocaleDateString("it-IT", { weekday: "narrow" })} ${+x.slice(8)}<b class="${v ? "L" + v.level : ""}"></b></button>`;
  }).join("") + `</div></div>`;
  if (!used.length) return html + `<div class="card mute">Ancora nessuna giornata completa negli ultimi 7 giorni. Oggi conta dopo "Ho finito di mangiare".${skipNote}</div>`;
  // media giornaliera: somma le giornate usate e divide
  const all = totals(used.flatMap(x => day(x).entries));
  for (const k in all.sum) all.sum[k] /= used.length;
  const rows = evaluate(all, targetsFor(db.profile, db.overrides), db.profile.show, false);
  const v = overall(rows, all.sum.kcal, energy(db.profile).bmr);
  return html + `<div class="card"><h2>Media degli ultimi 7 giorni</h2>${verdictHtml(v)}<p class="mute">Calcolata su ${used.length} ${used.length === 1 ? "giorno" : "giorni"} su 7${used.length < 4 ? ": con così pochi giorni vale poco" : ""}.</p>${skipNote}${nutrientList(rows, "week")}</div>`;
}

// sotto metà del metabolismo a riposo la giornata è quasi certamente registrata a metà
const looksPartial = date => totals(day(date).entries).sum.kcal < energy(db.profile).bmr * 0.5;

// ---------- aggiunta cibi ----------
let pending = null; // cibo scelto nella finestra
const mealNow = () => { const h = new Date().getHours(); return h < 11 ? "Colazione" : h < 15 ? "Pranzo" : h < 18 ? "Spuntino" : "Cena"; };
const mealSelect = sel => `<label>Pasto<select id="meal">${MEALS.map(m => `<option ${m === sel ? "selected" : ""}>${m}</option>`).join("")}</select></label>`;

function dialogAdd() {
  openDialog(`<h2>Aggiungi cibo</h2>
  <div class="row three"><button data-act="ai-photo">📷 Foto</button><button data-act="ai-text">✍️ Descrivi</button><button data-act="barcode">🏷️ Prodotti</button></div>
  <div class="row seg"><button class="on" data-act="add-list" data-list="search">Cerca</button><button data-act="add-list" data-list="recent">Recenti</button><button data-act="add-list" data-list="meals">I miei pasti</button></div>
  <label id="search-box">Cerca nel catalogo<input id="q" type="search" placeholder="es. pasta, mela, pizza" autocomplete="off"></label>
  <ul class="list" id="results"></ul>
  <button class="wide" data-act="new-food">Non c'è: crea un cibo</button>`);
  renderResults("");
}
let results = [];
function renderResults(q) {
  results = search(q).slice(0, q ? 30 : 12);
  $("#results").innerHTML = results.map((f, i) => `<li data-act="pick" data-i="${i}"><span>${esc(f.name)}</span><span class="mute">${f.per100[0] == null ? "?" : Math.round(f.per100[0])} kcal/100 g</span></li>`).join("")
    || `<li>Nessun risultato</li>`;
  // la ricerca online parte solo se toccata: Open Food Facts limita le richieste
  if (q.trim().length > 1) $("#results").insertAdjacentHTML("beforeend", `<li data-act="prod-from-q"><span><b>Cerca “${esc(q.trim())}” tra i prodotti confezionati</b></span><span class="mute">›</span></li>`);
}
function dialogGrams(food, entry, grams) {
  pending = { food, entry };
  const g = entry ? entry.grams : grams || food.portion;
  openDialog(`<h2>${esc(food.name)}</h2>
  <label>Grammi (o millilitri)<input id="grams" type="number" inputmode="decimal" min="1" value="${g}"></label>
  <p class="mute">Non sai il peso? Scegli una porzione:</p>
  <div class="row">${[["Piccola", .6], ["Media", 1], ["Grande", 1.5]].map(([n, m]) => `<button class="small" data-act="portion" data-g="${Math.round(food.portion * m)}">${n}<br><span class="mute">${Math.round(food.portion * m)} g</span></button>`).join("")}</div>
  ${mealSelect(entry ? entry.meal : mealNow())}
  ${food.src === "m" ? `<p class="mute">Valori approssimativi e solo per i macro e il sale.</p>` : ""}
  <button class="primary wide" data-act="save-entry">Salva</button>
  ${entry ? `<button class="wide" data-act="del-entry">Elimina</button>` : ""}`);
}
function addEntry(meal, name, grams, per100, src, grp) {
  // il gruppo di alimenti si fissa nella voce, come i valori
  grp ||= db.custom.find(c => c.name === name)?.grp || groupOf({ name });
  editDay(current).entries.push({ id: uid(), meal, name, grams, per100, src, grp });
}

// ---------- IA: foto o descrizione ----------
let photo = null, proposals = [], busy = false;
function dialogAI(kind) {
  photo = null; proposals = [];
  const vision = kind === "photo";
  openDialog(`<h2>${vision ? "Foto del piatto" : "Descrivi cosa hai mangiato"}</h2>
  ${vision ? `<label>Scatta o scegli una foto<input id="file" type="file" accept="image/*"></label><div id="preview"></div><label>Nota (facoltativa)<input id="desc" placeholder="es. cotto con un cucchiaio d'olio"></label>`
    : `<textarea id="desc" rows="3" placeholder="es. 80 g di pasta al pomodoro e una mela"></textarea>`}
  ${effortSelect(vision ? "photo" : "text")}
  <button class="primary wide" data-act="ai-run" data-kind="${kind}">Analizza</button>
  <p class="mute">Foto e testo vengono inviati al servizio di IA scelto nelle Opzioni.</p>
  <div id="ai-out"></div>`);
}
function readImage(file, max = 1024) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => reject(new Error("Non riesco ad aprire questa immagine."));
    img.src = url;
  });
}
// impegno scelto per la singola richiesta, ricordato per ogni servizio
const effortOf = task => {
  const v = db.effort?.[db.ai.provider]?.[task];
  return EFFORT_LEVELS[db.ai.provider]?.some(([k]) => k === v) ? v : "";
};
const aiCfg = task => ({ ...db.ai, effort: effortOf(task) });
function effortSelect(task) {
  const levels = EFFORT_LEVELS[db.ai.provider] || EFFORT_LEVELS.gemini, now = effortOf(task);
  const base = db.ai.provider === "deepseek" ? ` (${levels.find(([k]) => k === (db.ai.think || "high"))?.[1]})` : "";
  return `<label class="eff"><span>🧠 Impegno IA</span><select data-eff="${task}"><option value="">Predefinito${base}</option>${levels.map(([k, n]) => `<option value="${k}" ${k === now ? "selected" : ""}>${n}</option>`).join("")}</select></label>`;
}
async function runAI(btn, work) {
  if (busy) return;
  busy = true; btn.disabled = true; const label = btn.textContent; btn.textContent = "Attendo l'IA…";
  try { await work(); }
  catch (e) { toast(e.message); const out = $("#ai-out"); if (out) out.innerHTML = `<p class="warn">${esc(e.message)}</p>`; }
  finally { busy = false; btn.disabled = false; btn.textContent = label; }
}
async function analyzeMeal(kind) {
  const desc = $("#desc").value.trim();
  if (kind === "photo" && !photo) throw new Error("Prima scegli una foto.");
  if (kind === "text" && !desc) throw new Error("Scrivi cosa hai mangiato.");
  const all = catalog();
  const data = await aiCall(aiCfg(kind === "photo" ? "photo" : "text"), mealPrompt(desc, all.map(f => f.name)), kind === "photo" ? photo : null);
  proposals = (Array.isArray(data.alimenti) ? data.alimenti : []).slice(0, 20).map(a => {
    const match = a.catalogo && all.find(f => f.name === a.catalogo);
    return { name: match ? match.name : String(a.nome || "Alimento").slice(0, 60), grams: Math.min(Math.max(Number(a.grammi) || 100, 1), 3000),
      per100: match ? match.per100 : toVector(a.per100), src: match ? match.src : "ia", grp: match ? match.grp : AI_GROUPS[a.gruppo] && groupFor(AI_GROUPS[a.gruppo]) };
  }).filter(x => x.per100[0] != null);
  if (!$("#ai-out")) return;
  $("#ai-out").innerHTML = !proposals.length ? `<p class="warn">Non ho riconosciuto cibo.</p>` :
    `<p><b>Controlla i grammi:</b> sono una stima.</p>` + proposals.map((x, i) => `<div class="item"><label class="check"><input type="checkbox" id="use${i}" checked>${esc(x.name)}</label><div class="row"><input id="g${i}" type="number" inputmode="decimal" value="${Math.round(x.grams)}"><span class="fix">g</span></div><span class="mute">${Math.round(x.per100[0])} kcal/100 g${x.src === "ia" ? " · valori stimati dall'IA" : " · dal catalogo"}</span></div>`).join("")
    + mealSelect(mealNow()) + `<button class="primary wide" data-act="ai-save">Aggiungi al diario</button>`;
}

// ---------- cibi personali ----------
// "frutta e verdura" non è un valore dell'etichetta: si sceglie con il gruppo
const EXTRA = NUTRIENTS.filter(n => !["kcal", "prot", "carb", "fat", "fv"].includes(n.k));
function setFields(vec) {
  NKEYS.forEach((k, i) => { const f = $(`[data-k="${k}"]`); if (f && vec[i] != null) f.value = toShown(k, vec[i]); });
  if (vec[IDX.water] != null) pending.water = vec[IDX.water];
}
function dialogFood(existing, prefill) {
  const food = existing || prefill;
  pending = { custom: existing, code: food?.code, src: prefill?.src, fromAI: false, water: food?.per100[IDX.water] ?? null };
  const v = k => food?.per100[IDX[k]] == null ? "" : toShown(k, food.per100[IDX[k]]);
  const grp = food?.grp ? groupKey(food.grp) : food?.name ? groupKey(guessGroup(food.name)) : "";
  pending.grp = grp;
  const field = n => `<label>${n.n} (${n.u})<input data-k="${n.k}" type="number" inputmode="decimal" step="any" min="0" value="${v(n.k)}"></label>`;
  openDialog(`<h2>${existing ? "Modifica cibo" : "Nuovo cibo"}</h2>
  <label>Nome<input id="fname" value="${esc(food?.name)}"></label>
  ${effortSelect("food")}
  <button class="wide" data-act="ai-food">✨ Stima dal nome con l'IA</button>
  ${effortSelect("label")}
  <label>📷 Oppure fotografa l'etichetta e la legge l'IA<input id="label-file" type="file" accept="image/*"></label><div id="ai-out"></div>
  <p class="mute">Valori per 100 g. Lascia vuoto ciò che non sai.</p>
  <div class="grid">${NUTRIENTS.filter(n => ["kcal", "prot", "carb", "fat"].includes(n.k)).map(field).join("")}</div>
  <details><summary>Altri valori</summary><div class="grid">${EXTRA.map(field).join("")}</div></details>
  <label>Gruppo di alimenti<select id="fgrp">${Object.entries(GROUP_CHOICES).map(([k, t]) => `<option value="${k}" ${k === grp ? "selected" : ""}>${t}</option>`).join("")}</select></label>
  <label>Porzione abituale (g)<input id="fportion" type="number" inputmode="decimal" value="${food?.portion || 100}"></label>
  <button class="primary wide" data-act="save-food">Salva</button>
  ${existing ? `<button class="wide" data-act="del-food">Elimina</button>` : ""}`);
}
function viewFoods() {
  return `<div class="card"><h2>I miei pasti</h2><ul class="list">${db.meals.map((m, i) => `<li data-act="use-meal" data-i="${i}"><span>${esc(m.name)}</span><span class="mute">${sumKcal(m.items)} kcal</span></li>`).join("")}</ul>
  <button class="wide" data-act="new-meal">+ Nuovo pasto</button></div>
  <div class="card"><h2>Ricette tue</h2><p class="mute">Inserisci una volta gli ingredienti, poi registri solo i grammi del piatto.</p>
  <ul class="list">${db.custom.filter(c => c.recipe).map(c => `<li data-act="edit-recipe" data-name="${esc(c.name)}"><span>${esc(c.name)}</span><span class="mute">${c.per100[0] == null ? "?" : Math.round(c.per100[0])} kcal/100 g</span></li>`).join("")}</ul>
  <button class="wide" data-act="new-recipe">+ Nuova ricetta</button></div>
  <div class="card"><button class="primary wide" data-act="new-food" style="margin:0">+ Nuovo cibo</button>
  <label>Cerca<input id="fq" type="search" autocomplete="off"></label><ul class="list" id="flist"></ul></div>
  <p class="mute">Catalogo: valori per 100 g dalla tabella Ciqual 2025 dell'Anses (Francia); dove manca un dato, da USDA FoodData Central. I piatti italiani sono ricette tipo: marche e ricette di casa possono differire.</p>`;
}
let shown = [];
function renderFoodList(q) {
  shown = search(q);
  $("#flist").innerHTML = shown.map((f, i) => `<li data-act="food" data-i="${i}"><span>${esc(f.name)} <span class="mute">${esc(f.cat)}</span></span><span class="mute">${f.per100[0] == null ? "?" : Math.round(f.per100[0])} kcal</span></li>`).join("");
}

// ---------- scheda ----------
function viewProfile() {
  const p = db.profile || { activity: 1.375, goals: { sano: true }, show: {} };
  const opt = (v, t, cur) => `<option value="${v}" ${String(cur) === String(v) ? "selected" : ""}>${t}</option>`;
  const inp = (id, label, val, mode = "decimal") => `<label>${label}<input id="${id}" type="number" inputmode="${mode}" step="any" value="${val ?? ""}"></label>`;
  let html = `<div class="card"><h2>Chi sei</h2><div class="grid">
  <label>Sesso<select id="sex">${opt("", "Scegli", p.sex || "")}${opt("m", "Uomo", p.sex)}${opt("f", "Donna", p.sex)}</select></label>
  ${inp("age", "Età (18+)", p.age, "numeric")}${inp("weight", "Peso (kg)", p.weight)}${inp("height", "Altezza (cm)", p.height)}${inp("bf", "Massa grassa % (facoltativa)", p.bf)}
  <label>Attività<select id="activity">${[[1.2, "Sedentaria"], [1.375, "Leggera (1-3 allenamenti)"], [1.55, "Moderata (3-5)"], [1.725, "Alta (6-7)"], [1.9, "Molto alta"]].map(([v, t]) => opt(v, t, p.activity)).join("")}</select></label></div>
  <label class="check"><input type="checkbox" id="bfm" ${p.bfMeasured ? "checked" : ""}>Massa grassa misurata con uno strumento</label>
  <p class="mute">Solo così la uso per le calorie (Katch-McArdle). Una percentuale a occhio sbaglia troppo: senza spunta uso Mifflin-St Jeor.</p>
  <h3>Obiettivi</h3>${[["sano", "Mangiare sano"], ["perdere", "Perdere peso"], ["mantenere", "Mantenere il peso"], ["massa", "Mettere massa"]].map(([k, t]) => `<label class="check"><input type="checkbox" data-goal="${k}" ${p.goals?.[k] ? "checked" : ""}>${t}</label>`).join("")}
  <h3>Cosa valutare</h3>${Object.entries(GROUPS).map(([k, t]) => `<label class="check"><input type="checkbox" data-show="${k}" ${p.show?.[k] === false ? "" : "checked"}>${t}</label>`).join("")}
  <button class="primary wide" data-act="save-profile">Salva e calcola</button></div>`;
  if (!ready()) return html;
  const t = targetsFor(p, db.overrides), e = energy(p);
  return html + `<div class="card"><h2>Fabbisogno al giorno</h2>
  <p class="mute">A riposo ${Math.round(e.bmr)} kcal, con la tua attività ${Math.round(e.tdee)} kcal. ${e.note}</p>
  <p class="mute">Gli zuccheri liberi sono quelli aggiunti e dei succhi: frutta, verdura e latte non contano.</p>
  <p class="mute">Il sale è il limite europeo e OMS (5 g al giorno). Frutta e verdura: almeno 400 g (OMS), patate escluse.</p>
  <p class="mute">Sono stime per adulti sani (riferimenti EFSA e OMS), non valide in gravidanza o allattamento. Con patologie o terapie, chiedi a un medico o dietista. Puoi modificare ogni numero.</p>
  <label>Note per l'IA (facoltative)<input id="notes" placeholder="es. vegetariano, corro 3 volte a settimana"></label>
  ${effortSelect("targets")}
  <button class="wide" data-act="ai-targets">✨ Fai proporre all'IA</button><div id="ai-out"></div>
  <div class="grid">${NUTRIENTS.map(n => `<label>${n.n} (${n.u})${db.overrides[n.k] != null ? " ✎" : ""}<input data-t="${n.k}" type="number" inputmode="decimal" step="any" value="${toShown(n.k, t[n.k])}"></label>`).join("")}</div>
  <button class="primary wide" data-act="save-targets">Salva le modifiche</button>
  <button class="wide" data-act="reset-targets">Torna ai valori calcolati</button></div>`;
}
function readProfile() {
  const goals = {}, show = {};
  document.querySelectorAll("[data-goal]").forEach(c => goals[c.dataset.goal] = c.checked);
  document.querySelectorAll("[data-show]").forEach(c => show[c.dataset.show] = c.checked);
  return { sex: $("#sex").value, age: num($("#age").value), weight: num($("#weight").value), height: num($("#height").value), bf: num($("#bf").value), bfMeasured: $("#bfm").checked, activity: num($("#activity").value), goals, show };
}
let aiTargets = null;
async function proposeTargets() {
  const data = await aiCall(aiCfg("targets"), targetsPrompt(db.profile, computeTargets(db.profile), $("#notes").value.trim()));
  aiTargets = sanitizeTargets(data.valori, db.profile);
  const now = targetsFor(db.profile, db.overrides);
  const changed = NUTRIENTS.filter(n => aiTargets[n.k] != null && Math.abs(aiTargets[n.k] - now[n.k]) > now[n.k] * 0.02);
  if (!$("#ai-out")) return;
  $("#ai-out").innerHTML = `<div class="item"><p>${esc(data.spiegazione)}</p>` + (changed.length
    ? `<ul>${changed.map(n => `<li>${n.n}: ${toShown(n.k, now[n.k])} → <b>${toShown(n.k, aiTargets[n.k])}</b> ${n.u}</li>`).join("")}</ul><button class="primary wide" data-act="ai-accept">Applica</button>`
    : `<p>Nessuna modifica proposta.</p>`) + `</div>`;
}

// ---------- opzioni ----------
function viewSettings() {
  const a = db.ai, pre = AI_PRESETS[a.provider];
  const theme = db.theme || "default";
  return `<div class="card"><h2>Tema</h2><div class="themes">${Object.entries(THEMES).map(([k, [n]]) =>
    `<button data-act="theme" data-theme-id="${k}" class="${k === theme ? "on" : ""}" aria-pressed="${k === theme}"><i class="sw-${k}"></i>${n}</button>`).join("")}</div>
  ${FX[theme] ? `<label class="check"><input type="checkbox" id="anim" ${db.animations !== false ? "checked" : ""}>${FX[theme].label}</label>` : ""}</div>
  <div class="card"><h2>Palestra</h2><label class="check"><input type="checkbox" id="gym-on" ${db.gymOn ? "checked" : ""}>Mostra la sezione Palestra</label>
  <p class="mute">La tua scheda di allenamento, i muscoli che copre e il catalogo degli esercizi.</p></div>
  <div class="card"><h2>Acqua</h2><label class="check"><input type="checkbox" id="water-on" ${db.waterOn ? "checked" : ""}>Voglio segnare l'acqua che bevo</label>
  <p class="mute">È facoltativo. Anche senza, l'app stima l'acqua contenuta in cibi e bevande del diario.</p></div>
  <div class="card"><h2>Intelligenza artificiale</h2>
  <label>Servizio<select id="provider">${Object.entries(AI_PRESETS).map(([k, v]) => `<option value="${k}" ${k === a.provider ? "selected" : ""}>${v.name}</option>`).join("")}</select></label>
  <label>API key<input id="key" type="password" autocomplete="off" value="${esc(a.key)}"></label>
  <label>Modello<input id="model" value="${esc(a.model)}" placeholder="${esc(pre.model || "nome del modello")}"></label>
  <label>Indirizzo ${a.provider === "deepseek" ? "(incolla qui quello del ponte)" : "(facoltativo)"}<input id="base" value="${esc(a.base)}" placeholder="${esc(pre.base)}"></label>
  <p class="mute">${{ gemini: "Chiave gratuita su aistudio.google.com. Nel piano gratuito Google può usare foto e testi inviati per migliorare i suoi prodotti.",
    deepseek: "A pagamento (ricarica su platform.deepseek.com). Di norma blocca le chiamate dal browser: serve il ponte gratuito descritto nelle istruzioni.",
    custom: "Qualsiasi servizio compatibile OpenAI che accetti chiamate dal browser, per esempio OpenRouter. Per le foto serve un modello che legga immagini." }[a.provider]}</p>
  ${a.provider === "deepseek" ? `<label>Ragionamento predefinito<select id="think">${[["off", "Spento (più veloce ed economico)"], ["low", "Basso"], ["high", "Alto (predefinito)"], ["max", "Massimo (più lento e costoso)"]].map(([v, t]) => `<option value="${v}" ${v === (a.think || "high") ? "selected" : ""}>${t}</option>`).join("")}</select></label>` : ""}
  <button class="primary wide" data-act="save-ai">Salva</button><button class="wide" data-act="test-ai">Prova il collegamento</button><div id="ai-out"></div></div>
  <div class="card"><h2>Ricerca prodotti</h2>
  <label>Indirizzo del ponte (facoltativo)<input id="bridge" type="url" value="${esc(db.bridge || "")}" placeholder="${esc(bridgeUrl() || "https://…workers.dev")}"></label>
  <p class="mute">Serve solo se la ricerca per nome non risponde. ${!db.bridge && bridgeUrl() ? "Ora uso quello di DeepSeek." : ""}</p>
  <button class="wide" data-act="save-bridge">Salva</button></div>
  <div class="card"><h2>Backup</h2><p class="mute">I dati stanno solo su questo telefono: se cancelli i dati del browser li perdi. La API key non viene esportata. ${db.lastBackup ? `Ultima esportazione: ${nice(db.lastBackup)}.` : "Non hai ancora esportato nulla."}</p>
  <button class="wide" data-act="export">Esporta i dati</button>
  <label>Importa un backup<input id="import" type="file" accept="application/json,.json"></label></div>
  <p class="version">Versione ${VERSION}</p>`;
}
function saveAI() {
  db.ai = { provider: $("#provider").value, key: $("#key").value.trim(), model: $("#model").value.trim(), base: $("#base").value.trim(), think: $("#think")?.value };
  if (db.ai.base && !/^https:\/\//i.test(db.ai.base)) { db.ai.base = ""; toast("L'indirizzo deve iniziare con https://"); }
  save();
}
function exportData() {
  const { ai, aiSaved, ...data } = db;
  const file = new File([JSON.stringify(data)], `dieta-backup-${today()}.json`, { type: "application/json" });
  const done = () => { db.lastBackup = today(); save(); render(); };
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).then(done, () => {});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  done();
}
async function importData(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data.days !== "object" || !Array.isArray(data.custom)) throw 0;
    // i backup vecchi hanno una colonna in meno (l'acqua)
    const vec = v => Array.isArray(v) && v.length >= NKEYS.length - 1 && v.length <= NKEYS.length && v.every(x => x === null || typeof x === "number");
    const grp = g => g === undefined || (g !== null && typeof g === "object" && Object.values(g).every(x => typeof x === "number"));
    const item = x => typeof x.name === "string" && typeof x.grams === "number" && vec(x.per100) && grp(x.grp);
    for (const d of Object.values(data.days)) if (!d.entries.every(item) || !(d.water === undefined || typeof d.water === "number")) throw 0;
    if (!data.custom.every(c => typeof c.name === "string" && vec(c.per100) && grp(c.grp) && (c.recipe === undefined || c.recipe.items.every(item)))) throw 0;
    if (!(data.meals || []).every(m => typeof m.name === "string" && m.items.every(item))) throw 0;
    if (!(data.weights || []).every(w => /^\d{4}-\d\d-\d\d$/.test(w.date) && typeof w.kg === "number" && (w.waist === undefined || typeof w.waist === "number"))) throw 0;
    if (!(data.hidden || []).every(h => typeof h === "string")) throw 0;
    if (!validGym(data.gym)) throw 0;
    if (!confirm("Sostituire i dati di questo telefono con quelli del backup?")) return;
    db = migrate({ ...structuredClone(DEFAULT), ...data, ai: db.ai, aiSaved: db.aiSaved, bridge: db.bridge }, true);
    save(); applyTheme(); applyGym(); render(); toast("Backup importato.");
  } catch { toast("Questo file non è un backup valido."); }
}

// ---------- eventi ----------
const actions = {
  close: closeDialog,
  "news-ok": () => { db.news = false; save(); render(); },
  go: el => { tab = el.dataset.tab; render(); },
  shift: el => { current = addDays(current, +el.dataset.n); render(); },
  today: () => { current = today(); render(); },
  "open-day": el => { current = el.dataset.date; tab = "day"; render(); },
  done: () => { const d = editDay(current); d.done = !d.done; save(); render(); },
  add: dialogAdd,
  pick: el => dialogGrams(results[+el.dataset.i]),
  portion: el => { $("#grams").value = el.dataset.g; },
  entry: el => {
    const e = day(current).entries.find(x => x.id === el.dataset.id);
    dialogGrams({ name: e.name, per100: e.per100, src: e.src, grp: e.grp, portion: catalog().find(f => f.name === e.name)?.portion || e.grams }, e);
  },
  "save-entry": () => {
    const g = num($("#grams").value), meal = $("#meal").value, { food, entry } = pending;
    if (!(g > 0 && g <= 5000)) return toast("Scrivi i grammi.");
    if (entry) Object.assign(entry, { grams: g, meal });
    else addEntry(meal, food.name, g, food.per100, food.src, food.grp);
    save(); closeDialog(); render();
  },
  "del-entry": () => { const d = editDay(current); d.entries = d.entries.filter(e => e.id !== pending.entry.id); save(); closeDialog(); render(); },
  "ai-photo": () => dialogAI("photo"),
  "ai-text": () => dialogAI("text"),
  "ai-run": el => runAI(el, () => analyzeMeal(el.dataset.kind)),
  "ai-save": () => {
    const meal = $("#meal").value;
    let n = 0;
    proposals.forEach((x, i) => {
      const g = num($(`#g${i}`).value);
      if ($(`#use${i}`).checked && g > 0) { addEntry(meal, x.name, Math.min(g, 5000), x.per100, x.src, x.grp); n++; }
    });
    if (!n) return toast("Nessun alimento selezionato.");
    save(); closeDialog(); render();
  },
  "new-food": () => dialogFood(null),
  food: el => {
    const f = shown[+el.dataset.i];
    const own = db.custom.find(c => c.name === f.name);
    own?.recipe ? dialogRecipe(own) : own ? dialogFood(own) : dialogGrams(f);
  },
  "ai-food": el => runAI(el, async () => {
    const name = $("#fname").value.trim();
    if (!name) throw new Error("Scrivi prima il nome del cibo.");
    const data = await aiCall(aiCfg("food"), foodPrompt(name));
    setFields(toVector(data.per100));
    if (AI_GROUPS[data.gruppo]) $("#fgrp").value = AI_GROUPS[data.gruppo];
    pending.fromAI = true;
    $("#ai-out").innerHTML = `<p class="mute">Valori stimati dall'IA: confrontali con l'etichetta se ce l'hai.</p>`;
  }),
  "save-food": () => {
    const name = $("#fname").value.trim().slice(0, 60);
    const per100 = NKEYS.map(k => {
      if (k === "water") return pending.water;
      const input = $(`[data-k="${k}"]`), v = num(input.value);
      if (v == null || v < 0) return null;
      // un campo non toccato tiene il valore preciso, senza arrotondamenti di andata e ritorno
      return input.value === input.defaultValue && pending.custom ? pending.custom.per100[IDX[k]] : fromShown(k, v);
    });
    if (!name || per100[0] == null) return toast("Servono almeno nome e calorie.");
    const old = pending.custom;
    if (catalog().some(f => f.name === name && f.name !== old?.name)) return toast("Esiste già un cibo con questo nome.");
    const chosen = $("#fgrp").value;
    const food = { name, per100, grp: chosen === pending.grp && old?.grp ? old.grp : groupFor(chosen), portion: num($("#fportion").value) || 100, src: pending.fromAI ? "ia" : old?.src || pending.src || "u", ...(pending.code ? { code: pending.code } : {}) };
    if (old) Object.assign(old, food); else db.custom.unshift(food);
    save(); closeDialog(); render(); toast("Cibo salvato.");
  },
  "del-food": () => { db.custom = db.custom.filter(c => c !== pending.custom); save(); closeDialog(); render(); },
  "save-profile": () => {
    const p = readProfile();
    if (!profileComplete(p)) return toast("Compila sesso, età (almeno 18), peso e altezza.");
    db.profile = p; save(); render(); toast("Scheda salvata.");
  },
  "save-targets": () => {
    // contano solo i campi toccati: gli altri seguono il calcolo (e le nuove calorie)
    const edited = { ...db.overrides }, touched = [];
    document.querySelectorAll("[data-t]").forEach(i => {
      if (i.value === i.defaultValue) return;
      const k = i.dataset.t, v = num(i.value) == null ? null : fromShown(k, num(i.value));
      if (v > 0) { edited[k] = v; touched.push(k); } else delete edited[k];
    });
    db.overrides = sanitizeTargets(edited, db.profile);
    const clipped = touched.filter(k => Math.abs(db.overrides[k] - edited[k]) > 1)
      .map(k => `${NUTRIENTS.find(n => n.k === k).n}: ${toShown(k, db.overrides[k])} invece di ${toShown(k, edited[k])}`);
    save(); render();
    toast(clipped.length ? `Oltre il limite di sicurezza per la tua scheda. ${clipped.join("; ")}.` : "Valori salvati.");
  },
  "reset-targets": () => { db.overrides = {}; save(); render(); },
  "ai-targets": el => runAI(el, proposeTargets),
  "ai-accept": () => { Object.assign(db.overrides, aiTargets); save(); render(); toast("Valori aggiornati."); },
  "save-ai": () => { saveAI(); toast("Salvato."); },
  "save-bridge": () => {
    const v = $("#bridge").value.trim().replace(/\/+$/, "");
    if (v && !/^https:\/\/\S+$/i.test(v)) return toast("L'indirizzo deve iniziare con https://");
    db.bridge = v; save(); render(); toast("Salvato.");
  },
  "test-ai": el => runAI(el, async () => {
    saveAI();
    await aiCall(db.ai, 'Rispondi SOLO con questo JSON: {"ok":true}');
    const note = db.ai.provider !== "deepseek" ? "" : aiCall.reasoned ? " Il modello ha ragionato prima di rispondere." : " Risposta senza ragionamento.";
    $("#ai-out").innerHTML = `<p class="L4">Collegamento riuscito.${note}</p>`;
  }),
  export: exportData,
  theme: el => { db.theme = el.dataset.themeId; save(); applyTheme(); render(); },
};

document.addEventListener("click", ev => {
  const t = ev.target.closest("#tabs button");
  if (t) { tab = t.dataset.tab; if (tab === "day") current = today(); render(); window.scrollTo(0, 0); return; }
  const el = ev.target.closest("[data-act]");
  if (el && actions[el.dataset.act]) actions[el.dataset.act](el);
});
document.addEventListener("input", ev => {
  if (ev.target.id === "q") renderResults(ev.target.value);
  if (ev.target.id === "fq") renderFoodList(ev.target.value);
});
document.addEventListener("change", async ev => {
  const el = ev.target;
  if (el.id === "file" && el.files[0]) {
    try { photo = await readImage(el.files[0]); $("#preview").innerHTML = `<img class="preview" alt="Foto scelta" src="${photo}">`; }
    catch (e) { toast(e.message); }
  }
  if (el.id === "import" && el.files[0]) importData(el.files[0]);
  if (el.dataset.eff) { ((db.effort ||= {})[db.ai.provider] ||= {})[el.dataset.eff] = el.value; save(); }
  if (el.id === "anim") { db.animations = el.checked; save(); applyTheme(); }
  if (el.id === "water-on") { db.waterOn = el.checked; save(); render(); }
  // cambiando servizio si azzerano modello e indirizzo del precedente
  if (el.id === "provider") {
    (db.aiSaved ||= {})[db.ai.provider] = db.ai; // ogni servizio tiene la sua chiave
    db.ai = db.aiSaved[el.value] || { provider: el.value, key: "", model: "", base: "" };
    save(); render();
  }
  // "mantenere" esclude dimagrire e massa; dimagrire + massa insieme si può
  if (el.checked && ["perdere", "massa", "mantenere"].includes(el.dataset.goal)) {
    const no = el.dataset.goal === "mantenere" ? ["perdere", "massa"] : ["mantenere"];
    no.forEach(k => $(`[data-goal="${k}"]`).checked = false);
  }
});

// le righe dei nutrienti si aprono anche da tastiera
document.addEventListener("keydown", ev => { if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches(".nut[data-act]")) { ev.preventDefault(); ev.target.click(); } });

applyTheme();
navigator.storage?.persist?.();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
document.addEventListener("DOMContentLoaded", render);
