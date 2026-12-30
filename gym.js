// Sezione Palestra: scheda a giorni, catalogo esercizi, figura dei muscoli, stima delle calorie.

const MUSCLE_NAMES = ["Petto", "Dorsali", "Schiena centrale", "Trapezio", "Lombari", "Spalle", "Bicipiti", "Tricipiti",
  "Avambracci", "Addominali", "Glutei", "Quadricipiti", "Femorali", "Adduttori", "Abduttori", "Polpacci", "Collo"];
const EQUIP_NAMES = { body: "Corpo libero", bar: "Bilanciere", db: "Manubri", mach: "Macchinario", cable: "Cavi",
  kb: "Kettlebell", band: "Elastici", ez: "Bilanciere EZ", med: "Palla medica", ball: "Fitball", roll: "Foam roller", other: "Altro" };
const EQUIP_INFO = {
  mach: "Il movimento è guidato: è più facile da imparare e da spingere vicino al limite. Regola sedile e schienale perché l'articolazione che lavora sia allineata al perno della macchina.",
  bar: "Permette i carichi più alti e si aumenta a piccoli scatti. Chiede più tecnica: nelle alzate pesanti usa i fermi di sicurezza o fatti assistere.",
  db: "Ogni lato lavora da solo e il percorso è libero: utile se un lato è più debole. Serve più controllo, quindi il carico di solito è più basso che col bilanciere.",
  cable: "La tensione resta abbastanza costante per tutto il movimento e l'angolo si cambia con l'altezza della carrucola.",
  body: "Non serve attrezzatura. Si rende più difficile rallentando, facendo più ripetizioni o cambiando la leva.",
  kb: "Il peso sta spostato rispetto alla mano e si presta ai movimenti di slancio. Impara la tecnica con un carico leggero.",
  band: "La resistenza cresce man mano che l'elastico si tende. Comodo a casa e nel riscaldamento.",
  ez: "La barra sagomata tiene i polsi più comodi nei curl e nelle estensioni.",
};
// le voci che nella figura e nei voti contano come «grandi gruppi»
const BIG_GROUPS = [["Petto", [0]], ["Schiena", [1, 2, 3, 4]], ["Spalle", [5]], ["Braccia", [6, 7]], ["Addome", [9]],
  ["Glutei e anche", [10, 13, 14]], ["Gambe", [11, 12]]];
const EFFORTS = [["Normale", 3.5], ["Impegnativa", 5], ["Molto intensa", 6]];
// MET del cardio (Compendium of Physical Activities 2024); dove manca una voce precisa uso 5
const CARDIO_MET = { Elliptical_Trainer: 5, Rowing_Stationary: 5, Stairmaster: 9.3, Step_Mill: 9.3, Rope_Jumping: 11,
  Bicycling_Stationary: 6.8, Bicycling: 6.8, Fan_Bike: 6.8, Jogging_Treadmill: 7.5, Running_Treadmill: 8, Running_Outdoor: 8,
  Walking_Treadmill: 3.8, Walking_Outdoor: 3.8, Swimming_Backstroke: 6, Swimming_Breaststroke: 6, Swimming_Butterfly: 6, Swimming_Freestyle: 6 };
const IMG_BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";

const exMap = new Map(EXERCISES.map(r => [r[0], { id: r[0], name: r[1], en: r[2], equip: r[3], kind: r[4], p: r[5], s: r[6], imgs: r[7] }]));
const exById = id => exMap.get(id) || db.gym.custom.find(c => c.id === id);
const allExercises = () => [...db.gym.custom, ...exMap.values()];
const clamp = (v, lo, hi, fallback) => v == null || !isFinite(v) ? fallback : Math.min(hi, Math.max(lo, v));
const times = n => n === 1 ? "1 volta" : `${String(n).replace(".", ",")} volte`;
const gymDay = id => db.gym.days.find(d => d.id === id);
const muscleText = list => list.map(m => MUSCLE_NAMES[m]).join(", ");

// ---------- calcoli ----------
// serie settimanali per muscolo: 1 se è il principale, mezza se aiuta
function volume(days = db.gym.days) {
  const sets = Array(17).fill(0), freq = Array(17).fill(0), groups = BIG_GROUPS.map(() => 0);
  for (const d of days) {
    const today_ = Array(17).fill(0), inGroup = BIG_GROUPS.map(() => 0);
    for (const item of d.items) {
      const ex = exById(item.ex);
      if (!ex || ex.kind !== "c") continue;
      const part = Array(17).fill(0);
      ex.p.forEach(m => part[m] = 1);
      ex.s.forEach(m => part[m] ||= 0.5);
      part.forEach((w, m) => today_[m] += w * item.sets);
      BIG_GROUPS.forEach(([, list], g) => inGroup[g] += Math.max(...list.map(m => part[m])) * item.sets);
    }
    today_.forEach((v, m) => { sets[m] += v * d.perWeek; if (v >= 1) freq[m] += d.perWeek; });
    inGroup.forEach((v, g) => { if (v >= 1) groups[g] += d.perWeek; });
  }
  return { sets, freq, groups };
}
const muscleLevel = sets => !sets ? 0 : sets < 4 ? 1 : sets < 10 ? 2 : 3;
const MUSCLE_LEVELS = ["non allenato", "poco", "discreto", "buono per la massa"];

function dayMinutes(d) {
  if (d.minutes) return d.minutes;
  const work = d.items.reduce((a, x) => exById(x.ex)?.kind === "k" ? a : a + x.sets * (40 + (x.rest ?? 90)), 0);
  return work ? Math.round((work / 60 + 5) / 5) * 5 : 0;
}
// kcal di un giorno di scheda: totali e in più rispetto al riposo
function dayKcal(d, kg) {
  const parts = [[EFFORTS[d.effort]?.[1] || 3.5, dayMinutes(d)]];
  d.items.forEach(x => { if (exById(x.ex)?.kind === "k") parts.push([CARDIO_MET[x.ex] || 5, x.minutes || 0]); });
  const total = parts.reduce((a, [met, min]) => a + met * kg * min / 60, 0);
  const rest = parts.reduce((a, [, min]) => a + kg * min / 60, 0);
  return { total: Math.round(total / 5) * 5, extra: Math.round((total - rest) / 5) * 5, minutes: parts.reduce((a, [, min]) => a + min, 0) };
}

// ---------- viste ----------
let gymSeg = "plan", catFilter = { q: "", m: "", e: "" }, catShown = 30, catList = [];
const gymSegments = () => `<div class="row seg gym-seg">${[["plan", "La scheda"], ["muscles", "Muscoli"], ["catalog", "Esercizi"]].map(([k, t]) =>
  `<button class="${k === gymSeg ? "on" : ""}" aria-pressed="${k === gymSeg}" data-act="gym-seg" data-seg="${k}">${t}</button>`).join("")}</div>`;

function viewGym() {
  return gymSegments() + { plan: viewPlan, muscles: viewMuscles, catalog: viewCatalog }[gymSeg]();
}

function itemText(x) {
  const ex = exById(x.ex);
  if (ex?.kind === "k" || ex?.kind === "s" && x.minutes) return x.minutes ? `${fmt(x.minutes)} min` : "";
  return `${x.sets} × ${esc(x.reps || "?")}${x.kg ? ` · ${String(x.kg).replace(".", ",")} kg` : ""}`;
}
function viewPlan() {
  const days = db.gym.days, kg = db.profile?.weight;
  const add = `<div class="row"><button data-act="gym-new-day">+ Nuovo giorno</button><button data-act="gym-import">📷 Importa con l'IA</button></div>`;
  if (!days.length) return `<div class="card"><h2>La tua scheda</h2><p>Importa la scheda della palestra da una foto, un PDF o un testo, oppure scrivila a mano.</p>
    <button class="primary wide" data-act="gym-import">📷 Importa con l'IA</button><button class="wide" data-act="gym-new-day">Scrivila a mano</button></div>`;
  const sessions = days.reduce((a, d) => a + d.perWeek, 0);
  const week = kg ? days.reduce((a, d) => a + dayKcal(d, kg).total * d.perWeek, 0) : 0;
  let html = `<p class="mute gym-sum">${times(Math.round(sessions * 10) / 10)} a settimana${week ? `, circa ${Math.round(week / 10) * 10} kcal in tutto` : ""}.</p>`;
  for (const d of days) {
    const k = kg ? dayKcal(d, kg) : null;
    const meta = [`${times(d.perWeek)} a settimana`, dayMinutes(d) ? `circa ${k ? k.minutes : dayMinutes(d)} min` : "", k && k.total ? `circa ${k.total} kcal` : ""].filter(Boolean).join(", ");
    html += `<div class="card"><h2>${esc(d.name)}</h2><p class="mute">${meta}</p><ul class="list gym-items">` +
      (d.items.map(x => `<li data-act="gym-item" data-day="${d.id}" data-id="${x.id}"><span>${esc(exById(x.ex)?.name || "Esercizio")}${x.note ? ` <span class="mute">${esc(x.note)}</span>` : ""}</span><span class="mute">${itemText(x)}</span></li>`).join("") || `<li>Ancora vuoto</li>`) +
      `</ul><div class="row"><button data-act="gym-add" data-day="${d.id}">+ Esercizio</button><button data-act="gym-day" data-day="${d.id}">Modifica giorno</button></div></div>`;
  }
  html += add;
  if (!kg) html += `<p class="mute">Compila la tua Scheda personale (serve il peso) per vedere le calorie.</p>`;
  else html += `<p class="mute">Le calorie sono una stima da tabelle MET, riposo compreso. Non le aggiungo a quelle del giorno: il livello di attività nella tua Scheda personale conta già gli allenamenti.</p>`;
  return html;
}

// figura del corpo: ogni zona è la metà sinistra, l'altra si ottiene specchiando
const BODY = "M100 56L90 58C88 68 80 72 66 76C52 80 47 92 46 108C44 125 40 138 36 152C31 170 27 190 24 208C20 214 18 226 24 230C30 233 34 224 35 212C41 196 47 176 52 160C55 150 58 135 61 120C64 135 70 155 71 170C70 185 64 195 64 212C63 240 68 265 72 288C68 305 66 320 70 340C73 355 76 365 76 374C70 382 70 388 82 388C90 388 90 380 89 372C90 350 95 320 93 295C96 270 99 240 100 214Z";
const SHAPES = {
  front: [[16, "M93 58L99 58L99 75L93 69Z"], [3, "M90 62L90 70L72 76C79 72 86 68 90 62Z"], [5, "M68 78C55 80 49 90 48 105C55 104 63 98 68 91C71 85 71 80 68 78Z"],
    [0, "M99 80L75 80C71 90 65 98 63 106C69 120 86 124 99 116Z"], [6, "M54 108C46 116 42 134 43 144C50 146 56 132 58 118C58 111 57 108 54 108Z"],
    [8, "M42 150C36 158 31 182 27 204L34 206C42 188 50 170 51 154C49 148 45 147 42 150Z"], [9, "M99 122L81 124C76 145 78 170 84 191L99 201Z"],
    [14, "M70 180C66 192 63 206 65 222L75 205Z"], [11, "M76 205C66 222 66 255 74 281C80 288 88 286 90 277C92 254 90 228 85 212Z"],
    [13, "M99 208L88 214C92 228 93 245 92 260C96 245 99 228 99 208Z"],
    [15, "M73 300C68 314 70 332 77 350L81 330C80 316 78 306 73 300ZM90 300C93 314 91 330 86 346L84 316C86 308 88 302 90 300Z"]],
  back: [[16, "M91 56L99 56L99 65L91 63Z"], [3, "M99 62L90 66C84 74 74 76 68 78C79 85 90 96 99 115Z"], [5, "M66 79C54 81 49 90 48 105C55 104 63 99 69 92C72 86 70 80 66 79Z"],
    [2, "M99 119L83 100C79 104 78 110 79 117L99 141Z"], [1, "M75 96C69 101 63 105 63 112C66 135 72 154 80 166L97 146L78 119C76 112 76 103 75 96Z"],
    [4, "M99 145L85 162L81 182C87 187 94 189 99 189Z"], [7, "M54 108C45 117 41 134 42 146C50 148 57 134 59 119C59 111 57 108 54 108Z"],
    [8, "M42 150C36 158 31 182 27 204L34 206C42 188 50 170 51 154C49 148 45 147 42 150Z"],
    [14, "M72 178C65 188 63 200 64 212L76 193Z"], [10, "M99 192C88 188 75 192 69 205C67 222 81 232 99 225Z"],
    [12, "M70 233C68 250 70 268 75 283L90 283C94 265 96 248 97 231C88 237 78 237 70 233Z"],
    [15, "M73 298C66 314 70 336 80 347C88 336 94 316 90 298C86 293 78 293 73 298Z"]],
};
function bodySvg(side, level, clickable) {
  const mirror = inner => `${inner}<g transform="translate(200 0) scale(-1 1)">${inner}</g>`;
  const zones = SHAPES[side].map(([m, d]) => `<path class="${level(m)}" d="${d}"${clickable ? ` data-act="gym-muscle" data-m="${m}"` : ""}><title>${MUSCLE_NAMES[m]}</title></path>`).join("");
  return `<svg viewBox="0 0 200 400" role="img" aria-label="${side === "front" ? "Corpo visto davanti" : "Corpo visto dietro"}">
    ${mirror(`<path class="skin" d="${BODY}"/>`)}<circle class="skin" cx="100" cy="34" r="22"/>${mirror(zones)}
    <text x="100" y="399">${side === "front" ? "davanti" : "dietro"}</text></svg>`;
}
const bodyMap = (level, clickable) => `<div class="body-map">${bodySvg("front", level, clickable)}${bodySvg("back", level, clickable)}</div>`;
// per un esercizio: rosso il muscolo che lavora di più, giallo quelli che aiutano
const exerciseMap = x => !x.p.length && !x.s.length ? "" : `<div class="ex-map">${bodyMap(m => x.p.includes(m) ? "h2" : x.s.includes(m) ? "h1" : "m0")}
  <p class="legend"><span><i class="h2"></i>lavora di più</span><span><i class="h1"></i>aiuta</span></p></div>`;
function viewMuscles() {
  if (!db.gym.days.some(d => d.items.length)) return `<div class="card"><h2>Muscoli allenati</h2><p>Qui vedi quali muscoli copre la tua scheda. Prima aggiungi qualche esercizio.</p><button class="primary wide" data-act="gym-seg" data-seg="plan">Vai alla scheda</button></div>`;
  const { sets, freq, groups } = volume(), mass = db.profile?.goals?.massa;
  const twice = groups.filter(f => f >= 2).length, missing = BIG_GROUPS.filter((g, i) => groups[i] < 2).map(g => g[0].toLowerCase());
  const level = twice === 7 ? 4 : twice >= 5 ? 3 : twice >= 3 ? 2 : 1;
  const order = sets.map((s, m) => m).filter(m => m !== 16 || sets[m]).sort((a, b) => sets[b] - sets[a]);
  const enough = sets.filter((s, m) => ![8, 13, 14, 16].includes(m) && s >= 10).length;
  const sessions = db.gym.days.reduce((a, d) => a + d.perWeek, 0), act = +db.profile?.activity || 0;
  const activity = act && (act <= 1.2 && sessions >= 1 || act <= 1.375 && sessions >= 4)
    ? `<p class="mute">La scheda prevede ${times(sessions)} a settimana: nella tua Scheda personale forse va alzato il livello di attività.</p>` : "";
  return `<div class="card"><h2>La settimana</h2>
  <div class="verdict L${level}">${twice} gruppi su 7</div><p class="mute">allenati almeno 2 volte a settimana, il minimo consigliato dall'OMS per i muscoli.${missing.length ? ` Sotto: ${missing.join(", ")}.` : ""}</p>
  ${mass ? `<p class="mute">Per mettere massa: ${enough} ${enough === 1 ? "muscolo principale su 13 arriva" : "muscoli principali su 13 arrivano"} a circa 10 serie a settimana.</p>` : ""}${activity}
  ${bodyMap(m => "m" + muscleLevel(sets[m]), true)}
  <p class="legend">${MUSCLE_LEVELS.map((t, i) => `<span><i class="m${i}"></i>${t}</span>`).join("")}</p></div>
  ${suggestCard()}
  <div class="card"><h2>Serie a settimana</h2><p class="mute">Una serie vale 1 per il muscolo principale e mezza per quelli che aiutano. Tocca un muscolo per trovare gli esercizi.</p>
  ${order.map(m => `<div class="nut" role="button" tabindex="0" data-act="gym-muscle" data-m="${m}"><div class="nut-top"><span>${MUSCLE_NAMES[m]} <span class="mute">${String(Math.round(sets[m] * 2) / 2).replace(".", ",")} serie${freq[m] ? `, ${times(Math.round(freq[m] * 10) / 10)}` : ""}</span></span><span class="tag">${MUSCLE_LEVELS[muscleLevel(sets[m])]}</span></div><div class="bar"><i class="m${muscleLevel(sets[m])}" style="width:${Math.min(100, sets[m] * 10)}%"></i></div></div>`).join("")}
  <p class="mute">Le 10 serie sono il riferimento ACSM 2026 per la crescita muscolare. Se è un inizio o ci sono dolori o problemi di salute, fatti seguire da un istruttore o da un medico.</p></div>`;
}

// ---------- cosa aggiungere ----------
const MAJOR = [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 15];
const GEARS = { all: ["Tutta la palestra", () => true], db: ["Manubri e corpo libero", x => x.equip === "db" || x.equip === "body" || x.id === "Inverted_Row"],
  body: ["Solo corpo libero", x => x.equip === "body" || x.id === "Inverted_Row"] };
// esercizi comuni e sicuri fra cui scegliere i suggerimenti
const POOL = ["Barbell_Bench_Press_-_Medium_Grip", "Incline_Dumbbell_Press", "Dumbbell_Bench_Press", "Butterfly", "Pushups",
  "Wide-Grip_Lat_Pulldown", "Seated_Cable_Rows", "One-Arm_Dumbbell_Row", "Bent_Over_Two-Dumbbell_Row", "Pullups", "Chin-Up", "Inverted_Row",
  "Dumbbell_Shrug", "Face_Pull", "Superman", "Hyperextensions_Back_Extensions",
  "Dumbbell_Shoulder_Press", "Side_Lateral_Raise", "Dumbbell_Bicep_Curl", "Barbell_Curl", "Hammer_Curls", "Triceps_Pushdown", "Standing_Dumbbell_Triceps_Extension", "Bench_Dips",
  "Crunches", "Cable_Crunch", "Dead_Bug", "Plank", "Barbell_Hip_Thrust", "Butt_Lift_Bridge", "Single_Leg_Glute_Bridge",
  "Leg_Press", "Barbell_Squat", "Leg_Extensions", "Dumbbell_Lunges", "Bodyweight_Squat", "Bodyweight_Walking_Lunge",
  "Lying_Leg_Curls", "Seated_Leg_Curl", "Stiff-Legged_Dumbbell_Deadlift", "Romanian_Deadlift",
  "Standing_Calf_Raises", "Seated_Calf_Raise", "Standing_Dumbbell_Calf_Raise", "Thigh_Abductor", "Thigh_Adductor"].filter(id => exMap.has(id));
const wantsMass = () => !!db.profile?.goals?.massa;
const setsIn = d => d.items.reduce((a, x) => a + (exById(x.ex)?.kind === "c" ? x.sets : 0), 0);
// quanto manca alla scheda per l'obiettivo: 0 = niente
function shortfall(days) {
  const { sets, groups } = volume(days);
  if (wantsMass()) return MAJOR.reduce((a, m) => a + Math.max(0, 10 - sets[m]), 0);
  return groups.reduce((a, f) => a + Math.max(0, 2 - f) * 10, 0) + MAJOR.filter(m => !sets[m]).length;
}
function missingNames(days) {
  const { sets, groups } = volume(days);
  if (wantsMass()) return MAJOR.filter(m => sets[m] < 10).map(m => MUSCLE_NAMES[m].toLowerCase());
  const weak = BIG_GROUPS.filter((g, i) => groups[i] < 2);
  const zero = MAJOR.filter(m => !sets[m] && !weak.some(g => g[1].includes(m)));
  return [...weak.map(g => g[0].toLowerCase()), ...zero.map(m => MUSCLE_NAMES[m].toLowerCase())];
}
// sceglie un esercizio alla volta: quello che colma di più, nel giorno più adatto
function suggestions_(gear, max = 6) {
  const sim = db.gym.days.map(d => ({ ...d, items: d.items.slice() })), found = [];
  const pool = POOL.map(exById).filter(GEARS[gear][1]);
  while (found.length < max) {
    const before = shortfall(sim), { sets, groups } = volume(sim);
    let best = null;
    for (const x of pool) {
      sim.forEach((d, i) => {
        if (d.items.some(o => o.ex === x.id) || setsIn(d) + 3 > 30) return;
        // per variare: un muscolo principale una volta sola (nella salute, una volta per giorno)
        if (found.some(f => exById(f.id).p[0] === x.p[0] && (wantsMass() || f.day === d.id))) return;
        d.items.push({ ex: x.id, sets: 3 });
        const gain = before - shortfall(sim);
        d.items.pop();
        if (gain <= 0) return;
        // a parità: il giorno che allena già quei muscoli, meno pieno e con lo stesso attrezzo
        const others = d.items.map(o => exById(o.ex)).filter(o => o?.kind === "c");
        const near = others.length ? others.filter(o => o.p.some(m => BIG_GROUPS.some(g => g[1].includes(m) && g[1].includes(x.p[0])))).length / others.length : 0;
        const rank = gain + near * 2 - setsIn(d) / 100 + (others.some(o => o.equip === x.equip) ? 0.3 : 0);
        if (!best || rank > best.rank) best = { rank, i, x };
      });
    }
    if (!best) break;
    const { x, i } = best;
    sim[i].items.push({ ex: x.id, sets: 3 });
    // il motivo: i muscoli sotto le 10 serie, oppure i gruppi che salgono di frequenza
    const after = volume(sim).groups;
    const names = wantsMass() ? [...x.p, ...x.s].filter(m => MAJOR.includes(m) && sets[m] < 10).map(m => MUSCLE_NAMES[m])
      : BIG_GROUPS.filter((g, n) => groups[n] < 2 && after[n] > groups[n]).map(g => g[0]);
    const why = names.length ? `per ${names.slice(0, 3).join(", ").toLowerCase()}` : `per ${muscleText([...x.p, ...x.s].filter(m => !sets[m])).toLowerCase()}`;
    found.push({ id: x.id, day: db.gym.days[i].id, sets: 3, reps: x.id === "Plank" ? "30-45 s" : x.p[0] === 9 || x.p[0] === 15 ? "12-15" : "8-12", why });
  }
  return { found, left: missingNames(sim) };
}
let localSug = [], aiSug = null;
const sugRow = (s, src, i) => {
  const x = exById(s.id), d = gymDay(s.day);
  return `<div class="imp-row sug"><button class="link" data-act="gym-sug-info" data-id="${esc(s.id)}"><b>${esc(x.name)}</b><br><span class="mute">${s.sets} × ${esc(s.reps)} in «${esc(d.name)}», ${esc(s.why)}</span></button><button class="small" data-act="gym-sug-add" data-src="${src}" data-i="${i}">Aggiungi</button></div>`;
};
function suggestCard() {
  const gear = GEARS[db.gym.gear] ? db.gym.gear : "all", missing = missingNames(db.gym.days);
  const { found, left } = suggestions_(gear);
  localSug = found;
  const sessions = db.gym.days.reduce((a, d) => a + d.perWeek, 0);
  const goal = wantsMass() ? "Per mettere massa, sotto le 10 serie a settimana" : "Da allenare di più (meno di 2 volte a settimana, o mai)";
  if (aiSug) aiSug.list = aiSug.list.filter(s => gymDay(s.day) && exById(s.id));
  return `<div class="card"><h2>Cosa aggiungere</h2>
  ${missing.length ? `<p class="mute">${goal}: ${missing.join(", ")}.</p>` : `<p>La scheda copre già quello che serve per il tuo obiettivo.</p>`}
  ${missing.length ? `<label>Attrezzi che hai<select id="gear">${Object.entries(GEARS).map(([k, [n]]) => `<option value="${k}" ${k === gear ? "selected" : ""}>${n}</option>`).join("")}</select></label>` : ""}
  ${found.map((s, i) => sugRow(s, "local", i)).join("")}
  ${missing.length && left.length ? `<p class="mute">${found.length ? "Anche con questi resterebbero scoperti" : "Non riesco a coprire"}: ${left.join(", ")}. ${sessions < 2 ? "Con un solo allenamento a settimana non si arriva a 2 volte: aggiungi un giorno o alza le volte a settimana." : "Servirebbero più serie o un allenamento in più."}</p>` : ""}
  <label>Richieste per l'IA (facoltative)<input id="ainote" maxlength="200" placeholder="es. solo manubri, niente salti"></label>
  ${effortSelect("gym-sug")}
  <button class="wide" data-act="gym-sug-ai">✨ Fai suggerire all'IA</button>
  <p class="mute">All'IA vanno la scheda, gli obiettivi, sesso, età e peso.</p>
  <div id="sug-out">${aiSug ? `<p>${esc(aiSug.comment)}</p>${aiSug.list.map((s, i) => sugRow(s, "ai", i)).join("")}` : ""}</div></div>`;
}
function suggestPrompt(gear, note) {
  const p = db.profile, { sets } = volume();
  const plan = db.gym.days.map((d, i) => `Giorno ${i + 1} (${d.name}, ${d.perWeek} a settimana): ${d.items.map(x => { const e = exById(x.ex); return e ? `${e.en || e.name} ${e.kind === "k" ? `${x.minutes} min` : `${x.sets}x${x.reps}`}` : ""; }).join("; ") || "vuoto"}`).join("\n");
  return `Sei un preparatore che completa la scheda di palestra di un adulto.
Persona: ${p ? `sesso ${p.sex}, ${p.age} anni, ${p.weight} kg; obiettivi: ${Object.keys(p.goals || {}).filter(k => p.goals[k]).join(", ") || "stare in salute"}` : "dati non disponibili"}.
Attrezzi disponibili: ${GEARS[gear][0]}.${note ? ` Richieste della persona: "${note}".` : ""}
Scheda attuale:
${plan}
Serie a settimana per muscolo: ${MUSCLE_IDS.map((m, i) => `${m} ${sets[i]}`).join(", ")}.
Riferimenti: ogni grande gruppo muscolare almeno 2 volte a settimana; per la massa circa 10 serie per muscolo a settimana.
Proponi al massimo 6 esercizi da aggiungere per colmare ciò che manca, con equilibrio fra spinta e trazione e giornate non troppo lunghe. Se non manca niente, lascia la lista vuota.
"catalogo" è il nome ESATTO di una voce dell'elenco. "giorno" è il numero del giorno. Non dare consigli medici: se le richieste citano dolori o infortuni, proponi con prudenza e invita a sentire un professionista.
Elenco: ${EXERCISES.filter(r => r[4] === "c" && GEARS[gear][1](exById(r[0]))).map(r => r[2]).join(" | ")}
Rispondi SOLO con JSON: {"commento":"massimo 3 frasi in italiano","esercizi":[{"catalogo":"","giorno":1,"serie":3,"ripetizioni":"8-12","motivo":"breve, in italiano"}]}`;
}
async function askSuggestions() {
  const gear = GEARS[db.gym.gear] ? db.gym.gear : "all";
  const data = await aiCall(aiCfg("gym-sug"), suggestPrompt(gear, $("#ainote").value.trim()));
  const byEn = new Map(EXERCISES.map(r => [r[2].toLowerCase(), r[0]]));
  const list = (Array.isArray(data.esercizi) ? data.esercizi : []).slice(0, 6).map(a => {
    const id = byEn.get(String(a.catalogo || "").toLowerCase()), d = db.gym.days[Math.round(Number(a.giorno)) - 1] || db.gym.days[0];
    return id && { id, day: d.id, sets: clamp(Math.round(Number(a.serie)) || 3, 1, 8, 3), reps: String(a.ripetizioni || "8-12").slice(0, 20), why: String(a.motivo || "").slice(0, 120) };
  }).filter(Boolean);
  aiSug = { comment: String(data.commento || (list.length ? "" : "L'IA non ha proposto esercizi.")).slice(0, 500), list };
  if (tab === "gym" && gymSeg === "muscles") render();
}

// ---------- catalogo ----------
function findExercises(q, m, e) {
  const words = q.trim();
  let list = allExercises().filter(x => (m === "" || x.p.includes(+m)) && (e === "" || x.equip === e));
  if (words) {
    // si cerca nel nome italiano, nei soprannomi, in quello inglese e, per ultimo, nel muscolo
    const rank = x => COMMON.has(x.id) ? [...COMMON].indexOf(x.id) : 999;
    const score = x => Math.max(matchScore(words, x.name), ALIAS[x.id] ? matchScore(words, ALIAS[x.id]) : 0,
      x.en ? matchScore(words, x.en) - 0.01 : 0, x.p.some(i => matchScore(words, MUSCLE_NAMES[i]) === 1) ? 0.75 : 0);
    const starts = x => norm(x.name).startsWith(norm(words));
    list = list.map(x => ({ x, score: score(x) })).filter(r => r.score >= 0.72)
      .sort((a, b) => b.score - a.score || starts(b.x) - starts(a.x) || rank(a.x) - rank(b.x) || a.x.name.length - b.x.name.length).map(r => r.x);
  } else {
    const main = x => (x.id.startsWith("c_") ? 0 : COMMON.has(x.id) ? 1 : x.kind === "c" ? 2 : 3);
    list.sort((a, b) => main(a) - main(b) || a.name.localeCompare(b.name, "it"));
  }
  return list;
}
// come li chiamano in palestra
const ALIAS = { "Barbell_Bench_Press_-_Medium_Grip": "distensioni su panca", Butterfly: "pec deck chest fly croci alla macchina", Pushups: "flessioni",
  Leg_Press: "pressa gambe", Seated_Cable_Rows: "pulley rematore", Barbell_Shoulder_Press: "military press lento avanti", Dumbbell_Shoulder_Press: "lento con manubri spalle",
  Pullups: "trazioni sbarra", Barbell_Deadlift: "stacco", Thigh_Abductor: "abduttori", Thigh_Adductor: "adduttori", Crunches: "addominali", Plank: "tavola addominali",
  Jogging_Treadmill: "tapis roulant corsa", Bicycling_Stationary: "bike cyclette", Elliptical_Trainer: "ellittica", "Wide-Grip_Lat_Pulldown": "lat machine",
  Triceps_Pushdown: "push down tricipiti cavo", Lying_Leg_Curls: "leg curl", Barbell_Squat: "accosciata" };
// gli esercizi più comuni vanno in cima quando non si cerca niente
const COMMON = new Set(["Barbell_Bench_Press_-_Medium_Grip", "Dumbbell_Bench_Press", "Barbell_Incline_Bench_Press_-_Medium_Grip", "Incline_Dumbbell_Press", "Butterfly", "Cable_Crossover", "Dumbbell_Flyes", "Pushups",
  "Wide-Grip_Lat_Pulldown", "Seated_Cable_Rows", "Bent_Over_Barbell_Row", "One-Arm_Dumbbell_Row", "Pullups", "Barbell_Deadlift", "Romanian_Deadlift",
  "Barbell_Squat", "Leg_Press", "Leg_Extensions", "Lying_Leg_Curls", "Seated_Leg_Curl", "Dumbbell_Lunges", "Barbell_Hip_Thrust", "Standing_Calf_Raises", "Seated_Calf_Raise", "Thigh_Abductor", "Thigh_Adductor",
  "Dumbbell_Shoulder_Press", "Barbell_Shoulder_Press", "Side_Lateral_Raise", "Face_Pull", "Barbell_Curl", "Dumbbell_Bicep_Curl", "Hammer_Curls", "Triceps_Pushdown", "Triceps_Pushdown_-_Rope_Attachment", "EZ-Bar_Skullcrusher", "Dips_-_Triceps_Version",
  "Crunches", "Plank", "Cable_Crunch", "Hanging_Leg_Raise", "Jogging_Treadmill", "Bicycling_Stationary", "Elliptical_Trainer"]);

const thumb = x => x.imgs ? `<img class="thumb" loading="lazy" alt="" src="${esc(IMG_BASE + encodeURI(x.id))}/0.jpg">` : `<span class="thumb none">tuo</span>`;
const exRow = (x, act, i) => `<li data-act="${act}" data-i="${i}">${thumb(x)}<span>${esc(x.name)}<br><span class="mute">${esc(muscleText(x.p))} · ${EQUIP_NAMES[x.equip]}</span></span></li>`;
const filterSelects = (m, e) => `<div class="grid"><label>Muscolo<select id="gm"><option value="">Tutti</option>${MUSCLE_NAMES.map((n, i) => `<option value="${i}" ${String(i) === String(m) ? "selected" : ""}>${n}</option>`).join("")}</select></label>
  <label>Attrezzo<select id="ge"><option value="">Tutti</option>${Object.entries(EQUIP_NAMES).map(([k, n]) => `<option value="${k}" ${k === e ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>`;
function viewCatalog() {
  return `<div class="card"><h2>Esercizi</h2><label>Cerca<input id="gq" type="search" placeholder="es. panca, squat, curl" autocomplete="off" value="${esc(catFilter.q)}"></label>
  ${filterSelects(catFilter.m, catFilter.e)}<div id="cat-out">${catalogRows()}</div>
  <button class="wide" data-act="gym-custom">Non c'è: crea un esercizio</button></div>`;
}
function catalogRows() {
  catList = findExercises(catFilter.q, catFilter.m, catFilter.e);
  return `<p class="mute">${catList.length} ${catList.length === 1 ? "esercizio" : "esercizi"}. Le foto richiedono internet.</p><ul class="list ex-list">${catList.slice(0, catShown).map((x, i) => exRow(x, "gym-info", i)).join("")}</ul>
  ${catList.length > catShown ? `<button class="wide" data-act="gym-more">Mostra altri</button>` : ""}`;
}

// ---------- scheda di un esercizio ----------
let howText = {}, infoId = "";
const howLang = () => db.howLang === "en" ? "en" : "it";
function instructionsHtml(id) {
  const lang = howLang(), all = howText[lang];
  const pick = `<div class="row seg lang" role="group" aria-label="Lingua delle istruzioni">${[["it", "Italiano"], ["en", "English"]].map(([k, n]) =>
    `<button data-act="how-lang" data-l="${k}" class="${k === lang ? "on" : ""}" aria-pressed="${k === lang}">${n}</button>`).join("")}</div>`;
  if (all === undefined) return `<p class="mute">Carico le istruzioni…</p>`;
  if (all === null) return pick + `<p class="mute">Istruzioni non disponibili senza connessione.</p>`;
  // la traduzione non copre ancora tutti gli esercizi: dove manca resta l'inglese
  const missing = lang === "it" && !all[id]?.length && howText.en?.[id]?.length;
  const steps = missing ? howText.en[id] : all[id] || [];
  if (!steps.length) return "";
  return `<h3>${lang === "en" ? "How to do it" : "Come si fa"}</h3>${pick}${missing ? `<p class="mute">Questo esercizio non è ancora tradotto: per ora è in inglese.</p>` : ""}<ol class="steps" lang="${missing ? "en" : lang}">${steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol>`;
}
async function loadInstructions() {
  const lang = howLang();
  for (const l of lang === "it" ? ["en", "it"] : ["en"]) if (!howText[l]) try {
    const res = await fetch(`exercises-${l}.json`);
    howText[l] = res.ok ? await res.json() : null;
  } catch { howText[l] = null; }
  const box = $("#how");
  if (box) box.innerHTML = instructionsHtml(infoId);
}
function dialogInfo(id, back) {
  const x = exById(id);
  if (!x) return;
  infoId = id;
  const own = id.startsWith("c_");
  const photos = x.imgs ? `<div class="ex-photos">${[0, 1].slice(0, x.imgs).map(n => `<img class="pimg" alt="${n ? "Fine" : "Inizio"} del movimento" src="${esc(IMG_BASE + encodeURI(x.id))}/${n}.jpg">`).join("")}</div>` : "";
  openDialog(`<h2>${esc(x.name)}</h2>${x.en ? `<p class="mute">In inglese: ${esc(x.en)}</p>` : ""}${photos}
  ${exerciseMap(x)}
  <p><b>Principali:</b> ${esc(muscleText(x.p)) || "nessuno"}${x.s.length ? `<br><b>Aiutano:</b> ${esc(muscleText(x.s))}` : ""}</p>
  <p><b>${EQUIP_NAMES[x.equip]}.</b> ${EQUIP_INFO[x.equip] || ""}</p>
  ${["mach", "bar", "db", "cable"].includes(x.equip) ? `<p class="mute">Macchine e pesi liberi nella maggior parte delle persone danno risultati simili (ACSM 2026): scegli quello che fai volentieri e senza dolore.</p>` : ""}
  ${db.gym.days.length && !back ? `<button class="primary wide" data-act="gym-to-day" data-id="${esc(id)}">Aggiungi alla scheda</button>` : ""}
  ${back && back !== closeDialog ? `<button class="wide" data-act="gym-back">Torna indietro</button>` : ""}
  ${own ? `<button class="wide" data-act="gym-custom" data-id="${esc(id)}">Modifica</button>` : `<div id="how">${instructionsHtml(id)}</div>`}`);
  infoBack = back || null;
  if (!own) loadInstructions();
}
let infoBack = null;

// ---------- giorni ed esercizi della scheda ----------
let edit = null; // { day, item, ex }
function dialogDay(d) {
  edit = { day: d };
  openDialog(`<h2>${d ? "Modifica giorno" : "Nuovo giorno"}</h2>
  <label>Nome<input id="dname" maxlength="40" value="${esc(d ? d.name : `Giorno ${String.fromCharCode(65 + db.gym.days.length % 26)}`)}"></label>
  <label>Volte a settimana<input id="dper" type="number" inputmode="decimal" min="0.5" max="7" step="0.5" value="${d ? d.perWeek : 1}"></label>
  <label>Durata dei pesi in minuti (vuoto = la stimo dalle serie)<input id="dmin" type="number" inputmode="numeric" min="5" max="300" value="${d?.minutes || ""}"></label>
  <label>Intensità<select id="deff">${EFFORTS.map(([n], i) => `<option value="${i}" ${i === (d?.effort || 0) ? "selected" : ""}>${n}</option>`).join("")}</select></label>
  <p class="mute">Normale: più esercizi da 8 a 15 ripetizioni. Impegnativa: squat e stacchi. Molto intensa: powerlifting o bodybuilding al massimo.</p>
  <button class="primary wide" data-act="gym-save-day">Salva</button>${d ? `<button class="wide" data-act="gym-del-day">Elimina il giorno</button>` : ""}`);
}
function dialogPick(title, onPick, onBack) {
  edit = { ...edit, onPick, onBack };
  openDialog(`<h2>${esc(title)}</h2><label>Cerca<input id="pq2" type="search" placeholder="es. panca, lat machine" autocomplete="off"></label>
  <ul class="list ex-list" id="pick-out"></ul>${onBack ? `<button class="wide" data-act="gym-pick-back">Annulla</button>` : `<button class="wide" data-act="gym-custom">Non c'è: crea un esercizio</button>`}`);
  renderPick("");
}
let picks = [];
function renderPick(q) {
  picks = findExercises(q, "", "").slice(0, 20);
  $("#pick-out").innerHTML = picks.map((x, i) => exRow(x, "gym-pick", i)).join("") || `<li>Nessun risultato</li>`;
}
function dialogItem(d, item, exId) {
  const ex = exById(item?.ex || exId), x = item || { sets: 3, reps: "8-12", kg: null, rest: 90, minutes: ex?.kind === "k" ? 15 : null, note: "" };
  edit = { day: d, item, ex };
  const n = (id, label, v, extra = "") => `<label>${label}<input id="${id}" type="number" inputmode="decimal" min="0" ${extra} value="${v ?? ""}"></label>`;
  openDialog(`<h2>${esc(ex.name)}</h2><button class="wide small" data-act="gym-info-item">Come si fa e muscoli</button>
  ${item ? "" : db.gym.days.length > 1 ? `<label>Giorno<select id="iday">${db.gym.days.map(o => `<option value="${o.id}" ${o === d ? "selected" : ""}>${esc(o.name)}</option>`).join("")}</select></label>` : ""}
  ${ex.kind === "k" ? n("imin", "Minuti", x.minutes) : `<div class="grid">${n("isets", "Serie", x.sets, 'step="1"')}<label>Ripetizioni<input id="ireps" maxlength="20" value="${esc(x.reps)}"></label>${n("ikg", "Carico in kg (facoltativo)", x.kg, 'step="any"')}${n("irest", "Recupero in secondi", x.rest)}</div>`}
  <label>Nota (facoltativa)<input id="inote" maxlength="80" value="${esc(x.note)}"></label>
  <button class="primary wide" data-act="gym-save-item">Salva</button>
  ${item ? `<div class="row"><button data-act="gym-up" ${d.items.indexOf(item) ? "" : "disabled"}>Sposta su</button><button data-act="gym-del-item">Elimina</button></div>` : ""}`);
}

// ---------- esercizio creato dall'utente ----------
let customDraft = null;
function dialogCustom(x, name) {
  customDraft = x;
  const boxes = (kind, list) => `<div class="grid">${MUSCLE_NAMES.map((n, i) => `<label class="check"><input type="checkbox" data-${kind}="${i}" ${list.includes(i) ? "checked" : ""}><span>${n}</span></label>`).join("")}</div>`;
  openDialog(`<h2>${x ? "Modifica esercizio" : "Nuovo esercizio"}</h2>
  <label>Nome<input id="cname" maxlength="60" value="${esc(x?.name || name || "")}"></label>
  <label>Attrezzo<select id="cequip">${Object.entries(EQUIP_NAMES).map(([k, n]) => `<option value="${k}" ${k === (x?.equip || "mach") ? "selected" : ""}>${n}</option>`).join("")}</select></label>
  <label>Tipo<select id="ckind">${[["c", "Forza"], ["k", "Cardio"], ["s", "Allungamento"]].map(([k, n]) => `<option value="${k}" ${k === (x?.kind || "c") ? "selected" : ""}>${n}</option>`).join("")}</select></label>
  ${effortSelect("gym-muscles")}
  <button class="wide" data-act="gym-custom-ai">✨ Trova i muscoli con l'IA</button><div id="ai-out"></div>
  <h3>Muscoli principali</h3>${boxes("cp", x?.p || [])}
  <h3>Muscoli che aiutano</h3>${boxes("cs", x?.s || [])}
  <button class="primary wide" data-act="gym-save-custom">Salva</button>${x ? `<button class="wide" data-act="gym-del-custom">Elimina</button>` : ""}`);
}
const muscleIdx = list => [...new Set((Array.isArray(list) ? list : []).map(m => MUSCLE_IDS.indexOf(m)).filter(i => i >= 0))];
function makeCustom(name, equip, kind, p, s) {
  const x = { id: "c_" + uid(), name, equip: EQUIP_NAMES[equip] ? equip : "other", kind, p, s: s.filter(m => !p.includes(m)), imgs: 0 };
  db.gym.custom.push(x);
  return x;
}

// ---------- importazione con l'IA ----------
let imp = null, impFiles = [];
function dialogImport() {
  imp = null; impFiles = [];
  openDialog(`<h2>Importa la scheda</h2>
  <label>Foto o PDF della scheda (anche più di uno)<input id="gfile" type="file" accept="image/*,application/pdf" multiple></label><p class="mute" id="gfiles"></p>
  <label>Oppure incolla il testo<textarea id="gtext" rows="4" placeholder="es. Lunedì: panca piana 4x8, lat machine 3x10…"></textarea></label>
  ${effortSelect("gym-import")}
  <button class="primary wide" data-act="gym-analyze">Leggi la scheda</button>
  <p class="mute">Quello che carichi va al servizio di IA scelto nelle Opzioni. Il PDF funziona con Gemini. Prima di salvare controlli tutto.</p><div id="ai-out"></div>`);
}
const fileDataUrl = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error("Non riesco a leggere il file.")); r.readAsDataURL(file); });
async function addImportFiles(files) {
  impFiles = [];
  for (const f of [...files].slice(0, 6)) {
    if (f.type === "application/pdf") {
      if (f.size > 8e6) throw new Error("PDF troppo grande (massimo 8 MB).");
      impFiles.push({ name: f.name, url: await fileDataUrl(f), pdf: true });
    } else impFiles.push({ name: f.name, url: await readImage(f, 1600) });
  }
  if ($("#gfiles")) $("#gfiles").textContent = impFiles.map(f => f.name).join(", ");
}
function importPrompt(text) {
  return `Sei un assistente per una scheda di palestra. Leggi la scheda ${text ? `scritta qui sotto` : `nei file allegati`} ed elenca, giorno per giorno, gli esercizi.
Per ogni esercizio: "scritto" è il nome come compare sulla scheda. "catalogo": se è lo stesso esercizio di una voce dell'elenco (stesso movimento e stesso attrezzo), copia quel nome ESATTO; altrimenti null.
Se "catalogo" è null compila "primari" e "secondari" (valori fra: ${MUSCLE_IDS.join(", ")}), "attrezzo" (fra: ${Object.keys(EQUIP_NAMES).join(", ")}) e "tipo" (c forza, k cardio, s allungamento).
"serie" è un numero, "ripetizioni" un testo come sulla scheda, "kg" e "recupero" (secondi) numeri, "minuti" solo per cardio. Non inventare: se un dato non c'è usa null.
"volte_a_settimana" è quante volte si fa quel giorno, se la scheda lo dice, altrimenti 1.
Elenco: ${EXERCISES.map(r => r[2]).join(" | ")}
${text ? `Scheda:\n"""${text}"""\n` : ""}Rispondi SOLO con JSON: {"giorni":[{"nome":"Giorno A","volte_a_settimana":1,"esercizi":[{"scritto":"","catalogo":null,"primari":[],"secondari":[],"attrezzo":null,"tipo":"c","serie":null,"ripetizioni":null,"kg":null,"recupero":null,"minuti":null,"nota":null}]}]}
Se non è una scheda di palestra: {"giorni":[]}`;
}
async function analyzeImport() {
  const text = $("#gtext").value.trim().slice(0, 6000);
  if (!impFiles.length && !text) throw new Error("Scegli una foto, un PDF, oppure incolla il testo.");
  if (impFiles.some(f => f.pdf) && db.ai.provider !== "gemini") throw new Error("Il PDF funziona solo con Gemini: fai una foto della scheda, oppure cambia servizio nelle Opzioni.");
  const data = await aiCall(aiCfg("gym-import"), importPrompt(text), impFiles.map(f => f.url));
  const byEn = new Map(EXERCISES.map(r => [r[2].toLowerCase(), r[0]]));
  const str = (v, n) => v == null ? "" : String(v).slice(0, n);
  const days = (Array.isArray(data.giorni) ? data.giorni : []).slice(0, 10).map((d, i) => ({
    name: str(d.nome, 40) || `Giorno ${i + 1}`, perWeek: clamp(Number(d.volte_a_settimana) || 1, 0.5, 7, 1),
    items: (Array.isArray(d.esercizi) ? d.esercizi : []).slice(0, 25).map(a => {
      const id = byEn.get(str(a.catalogo, 80).toLowerCase()) || null;
      const written = str(a.scritto || a.catalogo, 60) || "Esercizio";
      return { use: true, written, id,
        custom: { equip: EQUIP_NAMES[a.attrezzo] ? a.attrezzo : "other", kind: ["c", "k", "s"].includes(a.tipo) ? a.tipo : "c", p: muscleIdx(a.primari), s: muscleIdx(a.secondari) },
        sets: clamp(Math.round(Number(a.serie)) || 3, 1, 20, 3), reps: str(a.ripetizioni, 20), kg: clamp(Number(a.kg) || null, 0, 500, null),
        rest: a.recupero == null ? null : clamp(Number(a.recupero), 0, 900, null), minutes: clamp(Number(a.minuti) || null, 1, 300, null), note: str(a.nota, 80) };
    }),
  })).filter(d => d.items.length);
  if (!days.length) throw new Error("Non ho trovato esercizi. Prova con una foto più nitida o incolla il testo.");
  imp = days;
  dialogReview();
}
function dialogReview() {
  openDialog(`<h2>Controlla la scheda</h2><p class="mute">Togli la spunta a ciò che non vuoi. Con «Cambia» scegli un altro esercizio.</p>` +
    imp.map((d, i) => `<div class="item"><div class="grid"><label>Giorno<input maxlength="40" data-imp-name="${i}" value="${esc(d.name)}"></label><label>Volte a settimana<input type="number" min="0.5" max="7" step="0.5" data-imp-per="${i}" value="${d.perWeek}"></label></div>` +
      d.items.map((x, j) => {
        const ex = x.id && exById(x.id);
        return `<div class="imp-row"><label class="check"><input type="checkbox" data-imp-use="${i}.${j}" ${x.use ? "checked" : ""}><span><b>${esc(x.written)}</b><br><span class="mute">${ex ? `→ ${esc(ex.name)}` : `nuovo: ${esc(muscleText(x.custom.p)) || "muscoli non indicati"}`}<br>${x.minutes && (ex?.kind || x.custom.kind) === "k" ? `${x.minutes} min` : `${x.sets} × ${esc(x.reps || "?")}${x.kg ? `, ${x.kg} kg` : ""}`}</span></span></label><button class="small" data-act="gym-imp-change" data-at="${i}.${j}">Cambia</button></div>`;
      }).join("") + `</div>`).join("") +
    `<button class="primary wide" data-act="gym-imp-save" data-mode="add">${db.gym.days.length ? "Aggiungi alla scheda" : "Salva la scheda"}</button>
    ${db.gym.days.length ? `<button class="wide" data-act="gym-imp-save" data-mode="replace">Sostituisci la scheda attuale</button>` : ""}`);
}
function syncReview() {
  document.querySelectorAll("[data-imp-name]").forEach(el => imp[+el.dataset.impName].name = el.value.trim() || imp[+el.dataset.impName].name);
  document.querySelectorAll("[data-imp-per]").forEach(el => imp[+el.dataset.impPer].perWeek = clamp(num(el.value), 0.5, 7, 1));
  document.querySelectorAll("[data-imp-use]").forEach(el => { const [i, j] = el.dataset.impUse.split(".").map(Number); imp[i].items[j].use = el.checked; });
}
function saveImport(mode) {
  syncReview();
  if (!imp.some(d => d.items.some(x => x.use))) return toast("Nessun esercizio selezionato.");
  if (mode === "replace") { if (!confirm("Sostituire la scheda attuale con questa?")) return; db.gym.days = []; }
  for (const d of imp) {
    const items = d.items.filter(x => x.use).map(x => {
      let id = x.id;
      if (!id) {
        const c = x.custom, old = db.gym.custom.find(o => o.name.toLowerCase() === x.written.toLowerCase());
        id = (old || makeCustom(x.written, c.equip, c.kind, c.p, c.s)).id;
      }
      return { id: uid(), ex: id, sets: x.sets, reps: x.reps, kg: x.kg, rest: x.rest, minutes: x.minutes, note: x.note };
    });
    if (items.length) db.gym.days.push({ id: uid(), name: d.name, perWeek: d.perWeek, minutes: null, effort: 0, items });
  }
  imp = null; aiSug = null; gymSeg = "plan"; save(); closeDialog(); render(); toast("Scheda salvata.");
}

// controllo dei dati di un backup
function validGym(g) {
  const str = v => typeof v === "string", nr = v => v == null || typeof v === "number";
  const list = v => Array.isArray(v) && v.every(i => Number.isInteger(i) && i >= 0 && i < 17);
  if (g === undefined) return true;
  return !!g && Array.isArray(g.days) && Array.isArray(g.custom) && typeof g.tr === "object" && !!g.tr &&
    g.custom.every(c => str(c.id) && /^c_[a-z0-9]+$/.test(c.id) && str(c.name) && EQUIP_NAMES[c.equip] && ["c", "k", "s"].includes(c.kind) && list(c.p) && list(c.s)) &&
    g.days.every(d => /^[a-z0-9]+$/.test(d.id) && str(d.name) && typeof d.perWeek === "number" && nr(d.minutes) && Array.isArray(d.items) &&
      d.items.every(x => /^[a-z0-9]+$/.test(x.id) && str(x.ex) && typeof x.sets === "number" && str(x.reps ?? "") && nr(x.kg) && nr(x.rest) && nr(x.minutes) && str(x.note ?? ""))) &&
    Object.values(g.tr).every(t => Array.isArray(t) && t.every(str));
}

// ---------- eventi ----------
Object.assign(actions, {
  "gym-seg": el => { gymSeg = el.dataset.seg; render(); window.scrollTo(0, 0); },
  "gym-muscle": el => { catFilter = { q: "", m: el.dataset.m, e: "" }; catShown = 30; gymSeg = "catalog"; render(); window.scrollTo(0, 0); },
  "gym-more": () => { catShown += 40; $("#cat-out").innerHTML = catalogRows(); },
  "gym-info": el => dialogInfo(catList[+el.dataset.i].id),
  "gym-info-item": () => {
    // si torna al modulo senza perdere quello che si stava scrivendo
    const keep = [...document.querySelectorAll("#dlg-body input, #dlg-body select")].map(i => [i.id, i.value]), { day: d, item, ex } = edit;
    dialogInfo(ex.id, () => { dialogItem(d, item, ex.id); keep.forEach(([id, v]) => { if (id && $("#" + id)) $("#" + id).value = v; }); });
  },
  "gym-back": () => infoBack?.(),
  "gym-to-day": el => dialogItem(db.gym.days[0], null, el.dataset.id),
  "gym-new-day": () => dialogDay(null),
  "gym-day": el => dialogDay(gymDay(el.dataset.day)),
  "gym-save-day": () => {
    const d = edit.day || { id: uid(), items: [] };
    const min = num($("#dmin").value);
    Object.assign(d, { name: $("#dname").value.trim() || "Giorno", perWeek: clamp(num($("#dper").value), 0.5, 7, 1), minutes: min ? clamp(min, 5, 300, null) : null, effort: +$("#deff").value });
    if (!edit.day) db.gym.days.push(d);
    save(); closeDialog(); render();
  },
  "gym-del-day": () => { if (!confirm(`Eliminare «${edit.day.name}» e i suoi esercizi?`)) return; db.gym.days = db.gym.days.filter(d => d !== edit.day); save(); closeDialog(); render(); },
  "gym-add": el => { const d = gymDay(el.dataset.day); edit = { day: d }; dialogPick("Aggiungi un esercizio", x => dialogItem(d, null, x.id)); },
  "gym-pick": el => edit.onPick(picks[+el.dataset.i]),
  "gym-pick-back": () => edit.onBack(),
  "gym-item": el => { const d = gymDay(el.dataset.day); dialogItem(d, d.items.find(x => x.id === el.dataset.id)); },
  "gym-save-item": () => {
    const { item, ex } = edit, d = $("#iday") ? gymDay($("#iday").value) : edit.day;
    const x = item || { id: uid(), ex: ex.id, sets: 1, reps: "", kg: null, rest: null, minutes: null };
    if (ex.kind === "k") {
      const min = num($("#imin").value);
      if (!(min > 0 && min <= 300)) return toast("Scrivi i minuti.");
      x.minutes = min;
    } else {
      const sets = num($("#isets").value), kg = num($("#ikg").value), rest = num($("#irest").value);
      if (!(sets >= 1 && sets <= 20)) return toast("Le serie vanno da 1 a 20.");
      Object.assign(x, { sets: Math.round(sets), reps: $("#ireps").value.trim(), kg: kg > 0 ? Math.min(kg, 500) : null, rest: rest == null ? null : clamp(rest, 0, 900, null) });
    }
    x.note = $("#inote").value.trim();
    if (!item) d.items.push(x);
    save(); closeDialog(); render(); toast("Salvato.");
  },
  "gym-up": () => { const l = edit.day.items, i = l.indexOf(edit.item); [l[i - 1], l[i]] = [l[i], l[i - 1]]; save(); closeDialog(); render(); },
  "gym-del-item": () => { edit.day.items = edit.day.items.filter(x => x !== edit.item); save(); closeDialog(); render(); },
  "gym-custom": el => {
    const x = el.dataset.id && db.gym.custom.find(c => c.id === el.dataset.id);
    // se si stava cercando per un giorno, dopo il salvataggio si torna a quel giorno
    const from = $("#pq2") ? edit.day : null, name = ($("#pq2") || $("#gq"))?.value.trim();
    edit = { day: from };
    dialogCustom(x || null, name);
  },
  "gym-custom-ai": el => runAI(el, async () => {
    const name = $("#cname").value.trim();
    if (!name) throw new Error("Scrivi prima il nome dell'esercizio.");
    const data = await aiCall(aiCfg("gym-muscles"), `Esercizio di palestra: "${name}", attrezzo: ${EQUIP_NAMES[$("#cequip").value]}. Quali muscoli allena? Valori ammessi: ${MUSCLE_IDS.join(", ")}. Rispondi SOLO con JSON: {"primari":[],"secondari":[]}`);
    const p = muscleIdx(data.primari), s = muscleIdx(data.secondari);
    document.querySelectorAll("[data-cp]").forEach(c => c.checked = p.includes(+c.dataset.cp));
    document.querySelectorAll("[data-cs]").forEach(c => c.checked = s.includes(+c.dataset.cs) && !p.includes(+c.dataset.cs));
    $("#ai-out").innerHTML = `<p class="mute">${p.length ? "Muscoli segnati dall'IA: controllali." : "L'IA non ha riconosciuto l'esercizio."}</p>`;
  }),
  "gym-save-custom": () => {
    const name = $("#cname").value.trim().slice(0, 60), kind = $("#ckind").value, equip = $("#cequip").value;
    const checked = k => [...document.querySelectorAll(`[data-${k}]:checked`)].map(c => +c.dataset[k]);
    const p = checked("cp"), s = checked("cs").filter(m => !p.includes(m));
    if (!name) return toast("Scrivi il nome.");
    if (kind === "c" && !p.length) return toast("Segna almeno un muscolo principale.");
    let x = customDraft;
    if (x) Object.assign(x, { name, kind, equip, p, s }); else x = makeCustom(name, equip, kind, p, s);
    save(); render(); toast("Esercizio salvato.");
    edit?.day ? dialogItem(edit.day, null, x.id) : closeDialog();
  },
  "gym-del-custom": () => {
    if (!confirm("Eliminare l'esercizio? Sparisce anche dalla scheda.")) return;
    db.gym.custom = db.gym.custom.filter(c => c !== customDraft);
    db.gym.days.forEach(d => d.items = d.items.filter(x => x.ex !== customDraft.id));
    save(); closeDialog(); render();
  },
  "how-lang": el => {
    db.howLang = el.dataset.l; save();
    $("#how").innerHTML = instructionsHtml(infoId);
    loadInstructions();
  },
  "gym-import": dialogImport,
  "gym-sug-info": el => dialogInfo(el.dataset.id, closeDialog),
  "gym-sug-add": el => {
    const ai = el.dataset.src === "ai", s = (ai ? aiSug.list : localSug)[+el.dataset.i], d = gymDay(s.day);
    d.items.push({ id: uid(), ex: s.id, sets: s.sets, reps: s.reps, kg: null, rest: 90, minutes: null, note: "" });
    if (ai) aiSug.list.splice(+el.dataset.i, 1);
    save(); render(); toast(`Aggiunto a «${d.name}».`);
  },
  "gym-sug-ai": el => runAI(el, askSuggestions),
  "gym-analyze": el => runAI(el, analyzeImport),
  "gym-imp-change": el => {
    syncReview();
    const [i, j] = el.dataset.at.split(".").map(Number);
    dialogPick(`Al posto di «${imp[i].items[j].written}»`, x => { imp[i].items[j].id = x.id; dialogReview(); }, dialogReview);
  },
  "gym-imp-save": el => saveImport(el.dataset.mode),
});

document.addEventListener("input", ev => {
  if (ev.target.id === "gq") { catFilter.q = ev.target.value; catShown = 30; $("#cat-out").innerHTML = catalogRows(); }
  if (ev.target.id === "pq2") renderPick(ev.target.value);
});
document.addEventListener("change", async ev => {
  const el = ev.target;
  if (el.id === "gm" || el.id === "ge") { catFilter[el.id === "gm" ? "m" : "e"] = el.value; catShown = 30; $("#cat-out").innerHTML = catalogRows(); }
  if (el.id === "gfile") try { await addImportFiles(el.files); } catch (e) { toast(e.message); el.value = ""; }
  if (el.id === "gear") { db.gym.gear = el.value; aiSug = null; save(); render(); }
  if (el.id === "gym-on") { db.gymOn = el.checked; save(); applyGym(); render(); }
});

// la voce Palestra compare solo se attivata
function applyGym() {
  $('#tabs [data-tab="gym"]').hidden = !db.gymOn;
  if (!db.gymOn && tab === "gym") tab = "day";
}
applyGym();
