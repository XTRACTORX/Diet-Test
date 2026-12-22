// "Ponte" per DeepSeek: da incollare in un Cloudflare Worker (piano gratuito).
// Inoltra la richiesta a DeepSeek e aggiunge i permessi che il browser richiede.
// NON salva e non registra la tua chiave. Non va caricato insieme all'app.

const SITO = "https://TUONOME.github.io"; // <-- il tuo indirizzo, senza / finale e senza percorso

export default {
  async fetch(request) {
    const cors = {
      "Access-Control-Allow-Origin": SITO,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    };
    if (request.headers.get("Origin") !== SITO) return new Response("Non consentito", { status: 403 });
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "POST" || new URL(request.url).pathname !== "/chat/completions")
      return new Response("Non trovato", { status: 404, headers: cors });

    const res = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: request.headers.get("Authorization") || "" },
      body: request.body,
    });
    return new Response(res.body, { status: res.status, headers: { ...cors, "Content-Type": res.headers.get("Content-Type") || "application/json" } });
  },
};
