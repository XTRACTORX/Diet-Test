// Collegamento ai servizi di IA. La chiave resta solo sul telefono (localStorage).
const AI_PRESETS = {
  gemini: { name: "Google Gemini", model: "gemini-3.8-flash", base: "https://generativelanguage.googleapis.com/v1beta" },
  deepseek: { name: "DeepSeek", model: "deepseek-flash", base: "https://api.deepseek.com" },
  custom: { name: "Altro (compatibile OpenAI)", model: "", base: "https://openrouter.ai/api/v1" },
};

// livelli che ogni servizio accetta davvero; "" = quello predefinito
const EFFORT_LEVELS = {
  gemini: [["low", "Basso"], ["medium", "Medio"], ["high", "Alto"]],
  deepseek: [["off", "Spento"], ["low", "Basso"], ["high", "Alto"], ["max", "Massimo"]],
  custom: [["low", "Basso"], ["medium", "Medio"], ["high", "Alto"]],
};

async function aiCall(cfg, prompt, imageDataUrl) {
  if (!cfg?.key) throw new Error("Manca la API key: inseriscila in Opzioni.");
  const preset = AI_PRESETS[cfg.provider] || AI_PRESETS.gemini;
  const model = cfg.model || preset.model;
  const base = (cfg.base || preset.base).replace(/\/+$/, "");
  let url, headers, body;
  const files = [].concat(imageDataUrl || []).filter(Boolean);

  if (cfg.provider === "gemini") {
    const parts = [{ text: prompt }];
    for (const file of files) {
      const [meta, data] = file.split(",");
      parts.push({ inline_data: { mime_type: meta.slice(5, meta.indexOf(";")), data } });
    }
    url = `${base}/models/${encodeURIComponent(model)}:generateContent`;
    headers = { "Content-Type": "application/json", "x-goog-api-key": cfg.key };
    body = { contents: [{ role: "user", parts }], generationConfig: { responseMimeType: "application/json" } };
    if (cfg.effort) body.generationConfig.thinkingConfig = { thinkingLevel: cfg.effort };
  } else {
    if (!model) throw new Error("Scrivi il nome del modello in Opzioni.");
    const content = files.length
      ? [{ type: "text", text: prompt }, ...files.map(url => ({ type: "image_url", image_url: { url } }))]
      : prompt;
    url = `${base}/chat/completions`;
    headers = { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` };
    body = { model, messages: [{ role: "user", content }] };
    if (cfg.provider === "deepseek") {
      const think = cfg.effort || cfg.think || "high";
      body.thinking = { type: think === "off" ? "disabled" : "enabled" };
      if (think !== "off") body.reasoning_effort = think;
    } else if (cfg.effort) body.reasoning_effort = cfg.effort;
  }

  let res, ignored = false;
  const send = () => fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout?.(240000) });
  try {
    res = await send();
    // alcuni modelli non accettano la scelta dell'impegno: si riprova senza
    if (res.status === 400 && cfg.effort && cfg.provider !== "deepseek") {
      delete body.generationConfig?.thinkingConfig;
      delete body.reasoning_effort;
      res = await send();
      ignored = res.ok;
    }
  } catch (err) {
    if (err.name === "TimeoutError") throw new Error("L'IA non ha risposto in tempo. Riprova.");
    throw new Error(cfg.provider === "deepseek" && base === AI_PRESETS.deepseek.base
      ? "DeepSeek non risponde al browser. Serve il \"ponte\" (vedi Opzioni) oppure usa Gemini."
      : "Connessione non riuscita: controlla internet e l'indirizzo del servizio.");
  }
  if (!res.ok) {
    const why = { 400: "richiesta rifiutata (controlla modello e chiave)", 401: "API key non valida", 402: "credito esaurito",
      403: "accesso negato (controlla la chiave)", 404: "modello o indirizzo non trovato", 429: "troppe richieste, aspetta un minuto" }[res.status];
    throw new Error(`Errore ${res.status}: ${why || "il servizio ha un problema, riprova"}.`);
  }
  const json = await res.json();
  const text = cfg.provider === "gemini"
    ? (json.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || "").join("")
    : json.choices?.[0]?.message?.content || "";
  aiCall.reasoned = !!json.choices?.[0]?.message?.reasoning_content;
  const data = parseJson(text);
  if (ignored && typeof toast === "function") toast("Questo modello non permette di scegliere l'impegno: ho usato quello predefinito.");
  return data;
}

function parseJson(text) {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("L'IA ha risposto in modo non leggibile. Riprova.");
  try { return JSON.parse(text.slice(a, b + 1)); }
  catch { throw new Error("L'IA ha risposto in modo non leggibile. Riprova."); }
}

const UNITS_HINT = "kcal; prot, carb, zuc, fib, fat, sat in grammi; na, k, ca, fe, mg, zn, p, vC, vE, b1, b2, b3, b6 in mg; se, vA, vD, fol, b12 in microgrammi; carb = carboidrati disponibili, senza le fibre (come nelle etichette europee); vA in retinolo equivalenti; water = acqua contenuta, in grammi";
const GROUP_HINT = `"gruppo" è uno fra "frutta_verdura" (non succhi né patate), "legumi", "legumi_secchi", "pesce", "carne_rossa", "carne_lavorata", oppure null`;
const AI_GROUPS = { frutta_verdura: "fv", legumi: "leg", legumi_secchi: "legs", pesce: "fish", carne_rossa: "red", carne_lavorata: "proc" };
const SUGAR_HINT = "In zuc non contare gli zuccheri naturalmente presenti in frutta fresca intera, verdura e latte o yogurt bianco.";

// Converte l'oggetto {chiave: valore} dell'IA nel vettore usato dall'app
function toVector(obj) {
  const max = { kcal: 902, prot: 100, carb: 100, zuc: 100, fib: 90, fat: 100, sat: 100, na: 40000, water: 100 };
  return NKEYS.map(k => {
    const raw = obj?.[k];
    if (raw === null || raw === undefined || raw === "") return null;
    const v = Number(raw);
    return isFinite(v) && v >= 0 ? Math.min(v, max[k] ?? 100000) : null;
  });
}

function mealPrompt(description, catalog) {
  return `Sei un assistente per un diario alimentare. ${description ? `L'utente descrive: "${description}".` : "Guarda la foto."}
Elenca ogni alimento presente con una stima dei grammi della porzione mangiata.
Se un alimento corrisponde a una voce di questo catalogo, copia il nome ESATTO in "catalogo"; altrimenti metti null e fornisci "per100" con i valori per 100 g (${UNITS_HINT}; null se non lo sai).
Attento a crudo/cotto. Considera anche olio e condimenti probabili.
${SUGAR_HINT}
Per gli alimenti fuori catalogo ${GROUP_HINT}.
Catalogo: ${catalog.join(" | ")}
Rispondi SOLO con JSON: {"alimenti":[{"nome":"...","grammi":0,"catalogo":null,"gruppo":null,"per100":{"kcal":0,"prot":0}}]}
Se non riconosci cibo: {"alimenti":[]}`;
}

function foodPrompt(name) {
  return `Valori nutrizionali medi per 100 g di "${name}" (${UNITS_HINT}). Usa null se non hai un dato affidabile.
${SUGAR_HINT}
${GROUP_HINT}.
Rispondi SOLO con JSON: {"gruppo":null,"per100":{${NKEYS.map(k => `"${k}":0`).join(",")}}}`;
}

function targetsPrompt(p, base, notes) {
  return `Adulto: sesso ${p.sex}, ${p.age} anni, ${p.weight} kg, ${p.height} cm, massa grassa ${p.bf || "non nota"} %, fattore di attività ${p.activity}, obiettivi: ${Object.keys(p.goals || {}).filter(k => p.goals[k]).join(", ") || "nessuno"}.
${notes ? `Note dell'utente: "${notes}".` : ""}
Fabbisogni giornalieri già calcolati con le linee guida EFSA (${UNITS_HINT}): ${JSON.stringify(base)}.
zuc è il limite di zuccheri liberi (aggiunti e dei succhi). na è il sodio in mg (nell'app si vede come sale). fv è frutta e verdura in grammi, mai sotto 400.
Le calorie non possono scendere sotto ${Math.round(energy(p).floor)}. Proteine*4 + carboidrati*4 + grassi*9 deve dare le calorie.
Proponi modifiche solo dove età, attività, obiettivi o note le giustificano. Non sostituirti a un medico.
Rispondi SOLO con JSON: {"valori":{"chiave":numero},"spiegazione":"massimo 3 frasi in italiano"}`;
}
