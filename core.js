// Calcolo del fabbisogno e dei voti. Nessuna dipendenza dall'interfaccia.
// Riferimenti: EFSA (Dietary Reference Values) per adulti; Mifflin-St Jeor / Katch-McArdle per le calorie.
const IDX = Object.fromEntries(NKEYS.map((k, i) => [k, i]));

// type: range = stare vicino al valore, min = raggiungerlo, max = non superarlo
const NUTRIENTS = [
  { k: "kcal", n: "Calorie", u: "kcal", g: "kcal", type: "range", w: 3 },
  { k: "prot", n: "Proteine", u: "g", g: "macro", type: "range", w: 2 },
  { k: "carb", n: "Carboidrati", u: "g", g: "macro", type: "range", w: 1.5 },
  { k: "fat", n: "Grassi", u: "g", g: "macro", type: "range", w: 1.5 },
  { k: "fib", n: "Fibre", u: "g", g: "limiti", type: "min", w: 2 },
  { k: "zuc", n: "Zuccheri totali", u: "g", g: "limiti", type: "max", w: 1.5 },
  { k: "sat", n: "Grassi saturi", u: "g", g: "limiti", type: "max", w: 2 },
  { k: "na", n: "Sodio", u: "mg", g: "limiti", type: "max", w: 2 },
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
];

const GROUPS = { kcal: "Calorie", macro: "Macronutrienti", limiti: "Fibre, zuccheri, saturi, sale", minerali: "Sali minerali", vitamine: "Vitamine" };
const LEVELS = { 4: "Sana", 3: "Abbastanza sana", 2: "Mediocre", 1: "Scarsa" };

function profileComplete(p) {
  return !!p && (p.sex === "m" || p.sex === "f") && p.age >= 18 && p.age <= 100 &&
    p.weight >= 35 && p.weight <= 300 && p.height >= 120 && p.height <= 230;
}

function energy(p) {
  const lbm = p.bf > 3 && p.bf < 65 ? p.weight * (1 - p.bf / 100) : null;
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
  // oltre BMI 30 le proteine si calcolano sul peso a BMI 27, per non gonfiarle
  const refW = e.bmi > 30 ? 27 * (p.height / 100) ** 2 : p.weight;
  const perKg = p.goals?.perdere && p.goals?.massa ? 1.8 : p.goals?.perdere || p.goals?.massa ? 1.6 : 1.0;
  const prot = refW * perKg;
  const fat = kcal * 0.3 / 9;
  const t = {
    kcal, prot, fat, carb: (kcal - prot * 4 - fat * 9) / 4,
    fib: 25, zuc: 90 * kcal / 2000, sat: kcal * 0.1 / 9, na: 2000,
    k: 3500, ca: p.age < 25 ? 1000 : 950, fe: m ? 11 : (p.age < 50 ? 16 : 11),
    mg: m ? 350 : 300, zn: m ? 11.7 : 9.3, p: 550, se: 70,
    vA: m ? 750 : 650, vC: m ? 110 : 95, vD: 15, vE: m ? 13 : 11,
    b1: kcal * 0.004184 * 0.1, b2: 1.6, b3: kcal * 0.004184 * 1.6,
    b6: m ? 1.7 : 1.6, fol: 330, b12: 4,
  };
  for (const k in t) t[k] = +t[k].toFixed(t[k] < 20 ? 1 : 0);
  return t;
}

// Valori calcolati + modifiche fatte a mano (o proposte dall'IA e accettate)
function targetsFor(p, overrides) {
  return { ...computeTargets(p, overrides?.kcal), ...(overrides || {}) };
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
  for (const k of NKEYS) { sum[k] = 0; known[k] = 0; }
  for (const e of entries) {
    const weight = Math.max((e.per100[IDX.kcal] || 0) * e.grams / 100, 1);
    weightAll += weight;
    NKEYS.forEach((k, i) => {
      const v = e.per100[i];
      if (v != null) { sum[k] += v * e.grams / 100; known[k] += weight; }
    });
  }
  const coverage = {};
  for (const k of NKEYS) coverage[k] = weightAll ? known[k] / weightAll : 1;
  return { sum, coverage };
}

function levelFor(n, amount, target) {
  const r = amount / target;
  if (n.ul && amount > n.ul) return { level: 1, hint: "troppo" };
  if (n.type === "max") {
    return { level: r <= 1 ? 4 : r <= 1.15 ? 3 : r <= 1.35 ? 2 : 1, hint: r > 1 ? "troppo" : "" };
  }
  if (n.type === "min") {
    return { level: r >= 0.9 ? 4 : r >= 0.7 ? 3 : r >= 0.5 ? 2 : 1, hint: r < 0.9 ? "poco" : "" };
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
    const res = levelFor(n, amount, target);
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
  if (amountKcal < bmr * 0.8) {
    level = 1;
    warning = "Hai registrato molto meno di quanto il corpo consuma a riposo. Se non hai dimenticato nulla, è troppo poco anche per dimagrire.";
  }
  return { level, warning };
}

if (typeof module !== "undefined") module.exports = { computeTargets, sanitizeTargets, energy, totals, evaluate, overall, levelFor, NUTRIENTS };
