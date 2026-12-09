import "jsr:@supabase/functions-js/edge-runtime.d.ts"

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? ""
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const SECRETARY_EMAIL = "mwishowashambasec07@gmail.com"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-mwiseco-admin-session",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  })

const encoder = new TextEncoder()

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
}

async function sha256(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))))
}

function serviceHeaders(extra: Record<string, string> = {}) {
  return {
    apikey: SERVICE_KEY,
    Authorization: "Bearer " + SERVICE_KEY,
    ...extra,
  }
}

async function rows(path: string): Promise<any[]> {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("Supabase server configuration is missing")
  const response = await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    headers: serviceHeaders(),
  })
  if (!response.ok) throw new Error("Imeshindikana kuthibitisha kikao cha Secretary.")
  return await response.json()
}

async function authenticateSecretary(req: Request): Promise<boolean> {
  const token = req.headers.get("x-mwiseco-admin-session") ?? ""
  if (!/^[a-f0-9]{64}$/i.test(token)) return false

  const tokenHash = await sha256(token)
  const expiresAt = encodeURIComponent(new Date().toISOString())
  const sessions = await rows(
    "mwiseco_admin_sessions?select=email&token_hash=eq." + tokenHash +
    "&email=eq." + encodeURIComponent(SECRETARY_EMAIL) +
    "&expires_at=gt." + expiresAt + "&limit=1",
  )
  return sessions.length > 0
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)

  try {
    if (!await authenticateSecretary(req)) {
      return json({ error: "Kikao cha Secretary hakijathibitishwa. Ingia tena." }, 401)
    }

    if (!SUPABASE_URL || !SERVICE_KEY) {
      return json({ error: "Supabase server configuration is missing" }, 503)
    }

    // This RPC creates temporary test orders, validates activation and expiry,
    // then deletes every test order/subscription before returning. It never calls AzamPay.
    const response = await fetch(SUPABASE_URL + "/rest/v1/rpc/run_mwiseco_mock_payment_tests", {
      method: "POST",
      headers: serviceHeaders({ "Content-Type": "application/json" }),
      body: "{}",
    })
    const result = await response.json().catch(() => ({}))

    if (!response.ok || result?.ok !== true) {
      console.error("Mwiseco mock payment test failed", response.status)
      return json({ error: "Jaribio la Mock Sandbox halikukamilika. Kagua Supabase logs." }, 502)
    }

    return json(result)
  } catch (error) {
    console.error("Mwiseco mock test error:", error instanceof Error ? error.message : "unknown")
    return json({ error: "Imeshindikana kuendesha jaribio la Mock Sandbox." }, 500)
  }
})
