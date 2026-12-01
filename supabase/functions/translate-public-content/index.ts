import "jsr:@supabase/functions-js/edge-runtime.d.ts"

// Configure TRANSLATION_ENDPOINT and optionally TRANSLATION_API_KEY as Edge Function secrets.
// Supabase JWT verification is enabled by default for this function.
const endpoint = Deno.env.get("TRANSLATION_ENDPOINT") ?? ""
const apiKey = Deno.env.get("TRANSLATION_API_KEY") ?? ""

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  })

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)
  if (!endpoint) return json({ error: "Translation service is not configured" }, 503)

  let body: Record<string, unknown>
  try { body = await req.json() } catch { return json({ error: "Invalid JSON" }, 400) }

  const q = typeof body.text === "string" ? body.text.trim() : ""
  const source = body.source
  const target = body.target
  if (!q || q.length > 5000) return json({ error: "Text is required and must be 5000 characters or fewer" }, 400)
  if (!["sw", "en"].includes(String(source)) || !["sw", "en"].includes(String(target)) || source === target) {
    return json({ error: "Only Swahili and English language pairs are supported" }, 400)
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q, source, target, ...(apiKey ? { api_key: apiKey } : {}) }),
    })
    if (!response.ok) return json({ error: "Translation service returned an error", status: response.status }, 502)
    const data = await response.json()
    const translatedText = typeof data?.translatedText === "string" ? data.translatedText.trim() : ""
    if (!translatedText) return json({ error: "Translation response was empty" }, 502)
    return json({ translatedText })
  } catch {
    return json({ error: "Translation service unavailable" }, 502)
  }
})
