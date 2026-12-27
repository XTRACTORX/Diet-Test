// Calcolo del fabbisogno e dei voti. Nessuna dipendenza dall'interfaccia.
// Riferimenti: EFSA (Dietary Reference Values) per adulti; OMS per gli zuccheri liberi;
// Mifflin-St Jeor per le calorie (Katch-McArdle solo con massa grassa misurata).
const IDX = Object.fromEntries(NKEYS.map((k, i) => [k, i]));

// type: range = stare vicino al valore, min = raggiungerlo, max = non superarlo
const NUTRIENTS = [
  { k: "kcal", n: "Calorie", u: "kcal", g: "kcal", type: "range", w: 3 },
  { k: "prot", n: "Proteine", u: "g", g: "macro", type: "range", w: 2 },
  { k: "carb", n: "Carboidrati", u: "g", g: "macro", type: "range", w: 1.5 },
  { k: "fat", n: "Grassi", u: "g", g: "macro", type: "range", w: 1.5 },
  { k: "fib", n: "Fibre", u: "g", g: "limiti", type: "min", w: 2 },
  { k: "zuc", n: "Zuccheri liberi (stima)", u: "g", g: "limiti", type: "max", w: 1.5 },
  { k: "sat", n: "Grassi saturi", u: "g", g: "limiti", type: "max", w: 2 },
  // si salva il sodio in mg, si mostra il sale in grammi come sulle etichette europee (sale = sodio x 2,5)
  { k: "na", n: "Sale", u: "g", g: "limiti", type: "max", w: 2, scale: 0.0025 },
  { k: "k", n: "Potassio", u: "mg", g: "minerali", type: "min", w: 1 },
  { k: "ca", n: "Calcio", u: "mg", g: "minerali", type: "min", w: 1, ul: 2500 },
  { k: "fe", n: "Ferro", u: "mg", g: "minerali", type: "min", w: 1, ul: 40 },
  { k: "mg", n: "Magnesio", u: "mg", g: "minerali", type: "min", w: 1 },
  { k: "zn", n: "Zinco", u: "mg", g: "minerali", type: "min", w: 1, ul: 25 },
  { k: "p", n: "Fosforo", u: "mg", g: "minerali", type: "min", w: 0.5 },
  { k: "se", n: "Selenio", u: "µg", g: "minerali", type: "min", w: 0.5, ul: 255 },
  { k: "vA", n: "Vitamina A", u: "µg", g: "vitamine", type: "min", w: 1 },
  { k: "vC", n: "Vitamina C", u: "mg", g: "vitamine", type: "min", w: 1 },
  { k: "vD", n: "Vitamina D (conta anche il sole)", u: "µg", g: "vitamine", type: "min", w: 0, ul: 100 },
  { k: "vE", n: "Vitamina E", u: "mg", g: "vitamine", type: "min", w: 0.5 },
  { k: "b1", n: "Vitamina B1", u: "mg", g: "vitamine", type: "min", w: 0.5 },
  { k: "b2", n: "Vitamina B2", u: "mg", g: "vitamine", type: "min", w: 0.5 },
  { k: "b3", n: "Vitamina B3", u: "mg", g: "vitamine", type: "min", w: 0.5 },
  { k: "b6", n: "Vitamina B6", u: "mg", g: "vitamine", type: "min", w: 0.5, ul: 12 },
  { k: "fol", n: "Folati", u: "µg", g: "vitamine", type: "min", w: 1 },
  { k: "b12", n: "Vitamina B12", u: "µg", g: "vitamine", type: "min", w: 1 },
  { k: "fv", n: "Frutta e verdura", u: "g", g: "alimenti", type: "min", w: 2 },
];
const scaleOf = k => NUTRIENTS.find(n => n.k === k)?.scale || 1;
const toShown = (k, v) => +(v * scaleOf(k)).toFixed(3);
const fromShown = (k, v) => +(v / scaleOf(k)).toFixed(3);

const GROUPS = { kcal: "Calorie", macro: "Macronutrienti", limiti: "Fibre, zuccheri, saturi, sale", minerali: "Sali minerali", vitamine: "Vitamine", alimenti: "Gruppi di alimenti" };
const LEVELS = { 4: "Sana", 3: "Abbastanza sana", 2: "Mediocre", 1: "Scarsa" };

// Gli zuccheri di frutta intera, verdura e latte/yogurt bianco non sono "liberi" (OMS): non si contano.
const DAIRY = ["Latte intero", "Latte parzialmente scremato", "Yogurt bianco intero", "Yogurt greco 0%", "Yogurt greco intero", "Fiocchi di latte"];
const INTRINSIC = new Set((typeof FOODS === "undefined" ? [] : FOODS)
  .filter(f => f[1] === "Verdura" || f[1] === "Frutta e frutta secca" || DAIRY.includes(f[0])).map(f => f[0]));

// ---------- gruppi di alimenti ----------
// per 100 g di cibo: fv = quota che è frutta o verdura; leg, fish, red, proc = numero di porzioni
const GROUP_PORTION = { leg: 150, fish: 150, red: 100, proc: 50 };
const GROUP_CHOICES = { "": "Nessuno di questi", fv: "Frutta o verdura", leg: "Legumi cotti o in scatola", legs: "Legumi secchi", fish: "Pesce", red: "Carne rossa", proc: "Salumi e carne lavorata" };
function groupFor(key) {
  if (key === "fv") return { fv: 1 };
  if (key === "legs") return { leg: 2 };
  return GROUP_PORTION[key] ? { [key]: +(100 / GROUP_PORTION[key]).toFixed(3) } : {};
}
function groupKey(grp) {
  if (grp?.leg >= 1.5) return "legs";
  return ["fv", "leg", "fish", "red", "proc"].find(k => grp?.[k] >= 0.5) || "";
}
// per i cibi fuori catalogo: si riconosce dal nome, e nel dubbio non si conta
function guessGroup(name) {
  const s = String(name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split("·")[0];
  const has = re => re.test(s);
  if (has(/succo|nettare|bibita|bevanda|marmellata|confettura|composta|gelato|yogurt|torta|biscott|patatin|chips|gusto|brodo|^olio/)) return {};
  if (has(/pizza|panino|tramezzino|piadina|pasta|risotto|\briso\b|lasagn|sugo|ragu|ravioli|tortell|zuppa|minestr|insalata di/)) return {};
  if (has(/\b(prosciutto|salame|salamino|mortadella|wurstel|bresaola|speck|pancetta|salsiccia|coppa|guanciale|affettato|culatello|nduja)\b/)) return groupFor("proc");
  if (has(/\b(lenticchie|ceci|fagioli|fave|piselli|lupini|hummus|edamame|tofu|tempeh)\b/)) return groupFor(has(/secc/) ? "legs" : "leg");
  if (has(/\b(tonno|salmone|sgombro|sardine|acciughe|alici|merluzzo|nasello|orata|branzino|spigola|trota|pesce|gamber\w*|calamar\w*|polpo|seppi\w*|cozze|vongole)\b/)) return groupFor("fish");
  if (has(/\b(manzo|maiale|vitello|agnello|bistecca|hamburger|cinghiale|cavallo)\b/)) return has(/pollo|tacchino|vegetal|soia|\bveg/) ? {} : groupFor("red");
  if (has(/\b(mela|mele|banana|banane|arancia|arance|pera|pere|pesca|pesche|kiwi|fragole|uva|anguria|melone|ananas|ciliegie|albicocche|pomodor\w*|insalata|lattuga|rucola|spinaci|zucchin\w*|melanzan\w*|peperon\w*|carot\w*|broccol\w*|cavol\w*|finocch\w*|cetriol\w*|zucca|fagiolini|bietol\w*|asparagi|funghi|carciof\w*|verdur\w*|macedonia)\b/)) return groupFor("fv");
  return {};
}
const GRP_BY_NAME = new Map((typeof FOODS === "undefined" ? [] : FOODS).map(f => [f[0], f[6] || {}]));
const groupOf = food => food.grp || GRP_BY_NAME.get(food.name) || guessGroup(food.name);

// frequenze settimanali: min = porzioni da raggiungere, max = da non superare; steps = soglie dei voti 4, 3, 2
const WEEKLY = [
  { k: "leg", n: "Legumi", type: "min", goal: 3, steps: [2.7, 1.8, 0.9] },
  { k: "fish", n: "Pesce", type: "min", goal: 2, steps: [1.8, 1.35, 0.9] },
  { k: "red", n: "Carne rossa", type: "max", goal: 1, steps: [1.2, 2.2, 3.2] },
  { k: "proc", n: "Salumi e carne lavorata", type: "max", goal: 1, steps: [1.2, 2.2, 4.2] },
];
// entries degli ultimi 7 giorni; days = quanti giorni hanno qualcosa di registrato
function weekly(entries, days) {
  return WEEKLY.map(w => {
    const count = entries.reduce((a, e) => a + (groupOf(e)[w.k] || 0) * e.grams / 100, 0);
    const i = w.steps.findIndex(x => w.type === "min" ? count >= x : count <= x);
    const level = i < 0 ? 1 : 4 - i;
    // con pochi giorni registrati non si può dire che un alimento manchi
    return { ...w, count, level, early: w.type === "min" && days < 5 && level < 4 };
  });
}

// ---------- acqua ----------
// EFSA, assunzione adeguata di acqua totale (bevande e cibi): 2,5 l uomini, 2 l donne
const waterGoal = p => p?.sex === "m" ? 2500 : 2000;

// valore per 100 g di un nutriente, come lo si conta nei voti (null = sconosciuto)
function valueOf(food, k) {
  if (k === "fv") return (groupOf(food).fv || 0) * 100;
  if (k === "water" && food.per100[IDX.water] == null) {
    // stima: ciò che non è macro o sale
    const [p, c, f] = ["prot", "carb", "fat"].map(x => food.per100[IDX[x]]);
    if (p == null || c == null || f == null) return null;
    return Math.max(0, 100 - p - c - f - (food.per100[IDX.fib] || 0) - (food.per100[IDX.na] || 0) / 400);
  }
  if (k === "zuc" && INTRINSIC.has(food.name)) return 0;
  const v = food.per100[IDX[k]];
  // niacina equivalente (EFSA): il triptofano delle proteine vale circa 1 mg ogni 6 g di proteine
  if (k === "b3" && v != null) return v + (food.per100[IDX.prot] || 0) / 6;
  return v;
}

function profileComplete(p) {
  return !!p && (p.sex === "m" || p.sex === "f") && p.age >= 18 && p.age <= 100 &&
    p.weight >= 35 && p.weight <= 300 && p.height >= 120 && p.height <= 230;
}

function energy(p) {
  const lbm = p.bfMeasured && p.bf > 3 && p.bf < 65 ? p.weight * (1 - p.bf / 100) : null;
  const bmr = lbm ? 370 + 21.6 * lbm
    : 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === "m" ? 5 : -161);
  const tdee = bmr * (p.activity || 1.375);
  const bmi = p.weight / (p.height / 100) ** 2;
  // con BMI da 30 in su si può stare un po' sotto il metabolismo a riposo
  const floor = Math.max(bmi >= 30 ? bmr * 0.85 : bmr, p.sex === "m" ? 1500 : 1200);
  let kcal = tdee, note = "";
  const cut = p.goals?.perdere && bmi >= 18.5, both = cut && p.goals?.massa;
  if (p.goals?.perdere && !cut) note = "Con il tuo indice di massa corporea non è indicato dimagrire.";
  if (cut) {
    const deficit = both ? Math.min(400, tdee * 0.15) : Math.min(500, tdee * 0.2);
    kcal = Math.max(tdee - deficit, Math.min(floor, tdee));
    if (both) note = "Dimagrire e mettere muscolo insieme: deficit più leggero, più proteine e allenamento con i pesi 2-3 volte a settimana.";
  } else if (p.goals?.massa) kcal = tdee + 300;
  return { bmr, tdee, bmi, kcal, floor, note };
}

// kcalChosen: calorie scelte a mano, da cui ricalcolare i macro
function computeTargets(p, kcalChosen) {
  const e = energy(p), m = p.sex === "m", kcal = kcalChosen > 0 ? kcalChosen : e.kcal;
  // le proteine si calcolano al massimo sul peso a BMI 27, per non gonfiarle
  const refW = Math.min(p.weight, 27 * (p.height / 100) ** 2);
  const perKg = p.goals?.perdere && p.goals?.massa ? 1.8 : p.goals?.perdere || p.goals?.massa ? 1.6 : 1.0;
  const prot = refW * perKg;
  const fat = kcal * 0.3 / 9;
  const t = {
    kcal, prot, fat, carb: (kcal - prot * 4 - fat * 9) / 4,
    fib: 25, zuc: kcal * 0.1 / 4, sat: kcal * 0.1 / 9, na: 2000,
    k: 3500, ca: p.age < 25 ? 1000 : 950, fe: m ? 11 : (p.age < 50 ? 16 : 11),
    mg: m ? 350 : 300, zn: m ? 11.7 : 9.3, p: 550, se: 70,
    vA: m ? 750 : 650, vC: m ? 110 : 95, vD: 15, vE: m ? 13 : 11,
    b1: kcal * 0.004184 * 0.1, b2: 1.6, b3: kcal * 0.004184 * 1.6,
    b6: m ? 1.7 : 1.6, fol: 330, b12: 4,
    fv: 400, // OMS: almeno 400 g al giorno, patate escluse
  };
  for (const k in t) t[k] = +t[k].toFixed(t[k] < 20 ? 1 : 0);
  return t;
}

// Valori calcolati + modifiche fatte a mano (o proposte dall'IA e accettate)
function targetsFor(p, overrides) {
  const o = overrides || {}, t = { ...computeTargets(p, o.kcal), ...o };
  // proteine o grassi scelti a mano: i carboidrati coprono il resto, così i conti tornano
  if ((o.prot != null || o.fat != null) && o.carb == null) t.carb = Math.max(0, Math.round((t.kcal - t.prot * 4 - t.fat * 9) / 4));
  return t;
}

// Limita i valori proposti dall'esterno (IA o inserimento errato) a un intervallo sensato
function sanitizeTargets(proposed, p) {
  const e = energy(p), out = {};
  let base = computeTargets(p);
  for (const n of NUTRIENTS) { // le calorie sono le prime: i macro si confrontano con quelle
    let v = Number(proposed?.[n.k]);
    if (!isFinite(v) || v <= 0) continue;
    v = Math.min(Math.max(v, base[n.k] * 0.6), base[n.k] * 1.6);
    if (n.ul) v = Math.min(v, n.ul);
    if (n.k === "fv") v = Math.max(v, 400);
    if (n.k === "kcal") v = Math.max(v, Math.min(e.floor, e.tdee));
    out[n.k] = +v.toFixed(v < 20 ? 1 : 0);
    if (n.k === "kcal") base = computeTargets(p, out.kcal);
  }
  return out;
}

// Somma le voci. coverage = quota di cibo (in calorie) per cui il dato del nutriente è noto.
function totals(entries) {
  const sum = {}, known = {};
  let weightAll = 0;
  const keys = [...NKEYS, "fv"];
  for (const k of keys) { sum[k] = 0; known[k] = 0; }
  for (const e of entries) {
    const weight = Math.max((e.per100[IDX.kcal] || 0) * e.grams / 100, 1);
    weightAll += weight;
    keys.forEach(k => {
      const v = valueOf(e, k);
      if (v != null) { sum[k] += v * e.grams / 100; known[k] += weight; }
    });
  }
  const coverage = {};
  for (const k of keys) coverage[k] = weightAll ? known[k] / weightAll : 1;
  return { sum, coverage };
}

// intervalli EFSA per gli adulti: carboidrati 45-60% e grassi 20-35% delle calorie
const RANGES = { carb: [0.45, 0.6, 4], fat: [0.2, 0.35, 9] };
// l'intervallo si allarga quanto basta per contenere il valore scelto
function bounds(k, targets) {
  const r = RANGES[k];
  if (!r) return null;
  return [Math.round(Math.min(targets.kcal * r[0] / r[2], targets[k] * 0.9)), Math.round(Math.max(targets.kcal * r[1] / r[2], targets[k] * 1.1))];
}

function levelFor(n, amount, target, range) {
  const r = amount / target;
  if (n.ul && amount > n.ul) return { level: 1, hint: "troppo" };
  if (n.type === "max") {
    return { level: r <= 1 ? 4 : r <= 1.15 ? 3 : r <= 1.35 ? 2 : 1, hint: r > 1 ? "troppo" : "" };
  }
  if (n.type === "min") {
    return { level: r >= 0.9 ? 4 : r >= 0.7 ? 3 : r >= 0.5 ? 2 : 1, hint: r < 0.9 ? "poco" : "" };
  }
  if (range) {
    const [lo, hi] = range, out = amount < lo ? (lo - amount) / lo : amount > hi ? (amount - hi) / hi : 0;
    return { level: out === 0 ? 4 : out <= 0.1 ? 3 : out <= 0.25 ? 2 : 1, hint: !out ? "" : amount > hi ? "troppo" : "poco" };
  }
  // le proteine sopra il valore, fino a una volta e mezzo, non sono un problema
  const d = n.k === "prot" && r > 1 ? Math.max(0, r - 1.5) : Math.abs(r - 1);
  return { level: d <= 0.1 ? 4 : d <= 0.2 ? 3 : d <= 0.35 ? 2 : 1, hint: d <= 0.1 ? "" : r > 1 ? "troppo" : "poco" };
}

// open = giornata non ancora finita: ciò che manca non viene giudicato
function evaluate({ sum, coverage }, targets, show, open) {
  const rows = [];
  for (const n of NUTRIENTS) {
    if (show && show[n.g] === false) continue;
    const amount = sum[n.k], target = targets[n.k];
    const row = { ...n, amount, target, ratio: amount / target };
    const range = bounds(n.k, targets);
    if (range) [row.lo, row.hi] = range;
    const res = levelFor(n, amount, target, range);
    const over = res.hint === "troppo";
    if (coverage[n.k] < 0.7 && !(over && (n.type === "max" || n.ul))) row.status = "incompleto";
    else if (open && !over) row.status = "in-corso";
    else Object.assign(row, res, { status: "ok" });
    rows.push(row);
  }
  return rows;
}

function overall(rows, amountKcal, bmr) {
  const rated = rows.filter(r => r.status === "ok");
  if (!rated.length) return null;
  const w = rated.reduce((a, r) => a + r.w, 0);
  const score = rated.reduce((a, r) => a + r.level * r.w, 0) / w;
  let level = score >= 3.5 ? 4 : score >= 2.8 ? 3 : score >= 2 ? 2 : 1;
  let warning = "";
  const kcalRow = rated.find(r => r.k === "kcal");
  if (kcalRow && kcalRow.level === 1) level = Math.min(level, 2);
  // un limite sforato di molto non può essere compensato da tante vitamine
  const bad = rated.filter(r => r.level === 1 && ["sat", "na", "zuc"].includes(r.k)).length;
  if (bad) level = Math.min(level, bad > 1 ? 2 : 3);
  if (amountKcal < bmr * 0.8) {
    level = 1;
    warning = "Hai registrato molto meno di quanto il corpo consuma a riposo. Se non hai dimenticato nulla, è troppo poco anche per dimagrire.";
  }
  return { level, warning };
}

if (typeof module !== "undefined") module.exports = { targetsFor, bounds, computeTargets, sanitizeTargets, energy, totals, evaluate, overall, levelFor, NUTRIENTS, groupOf, guessGroup, groupFor, groupKey, weekly, valueOf, waterGoal };
