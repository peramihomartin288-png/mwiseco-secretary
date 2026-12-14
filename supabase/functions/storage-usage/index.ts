import "jsr:@supabase/functions-js/edge-runtime.d.ts"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-mwiseco-admin-session",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } })
const SECRETARY_EMAIL = "mwishowashambasec07@gmail.com"

async function sha256(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")
}
async function hasActiveSecretarySubscription(url: string, serviceKey: string): Promise<boolean> {
  const now = new Date().toISOString()
  const query = new URLSearchParams({
    select: "id",
    subscriber_type: "eq.secretary",
    subscriber_id: "is.null",
    starts_at: "lte." + now,
    ends_at: "gt." + now,
    limit: "1",
  })
  const response = await fetch(url + "/rest/v1/payment_subscriptions?" + query, {
    headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey },
  })
  if (!response.ok) throw new Error("Could not verify Secretary subscription")
  const rows = await response.json()
  return Array.isArray(rows) && rows.length > 0
}

async function requireAdmin(req: Request) {
  const url = Deno.env.get("SUPABASE_URL")
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  const token = req.headers.get("x-mwiseco-admin-session") || ""
  if (url && serviceKey && /^[a-f0-9]{64}$/i.test(token)) {
    const hash = await sha256(token)
    const query = new URLSearchParams({ select: "email", token_hash: "eq." + hash, expires_at: "gt." + new Date().toISOString(), limit: "1" })
    const headers = { apikey: serviceKey, Authorization: "Bearer " + serviceKey }
    const response = await fetch(url + "/rest/v1/mwiseco_admin_sessions?" + query, { headers })
    if (!response.ok) throw new Error("Imeshindikana kuthibitisha kikao cha Katibu (" + response.status + ")")
    const rows = await response.json()
    if (rows?.[0]?.email === SECRETARY_EMAIL) {
      if (!await hasActiveSecretarySubscription(url, serviceKey)) throw new Error("SUBSCRIPTION_REQUIRED")
      await fetch(url + "/rest/v1/mwiseco_admin_sessions?token_hash=eq." + hash, {
        method: "PATCH", headers: { ...headers, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ last_seen_at: new Date().toISOString(), expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString() }),
      })
      return url
    }
  }
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY")
  const authorization = req.headers.get("authorization") || ""
  if (!url || !anon || !authorization.startsWith("Bearer ")) throw new Error("Kikao cha Katibu hakipo. Ingia tena.")
  const auth = await fetch(url + "/auth/v1/user", { headers: { apikey: anon, Authorization: authorization } })
  if (!auth.ok) throw new Error("Kikao kimeisha. Ingia tena.")
  const user = await auth.json()
  const profile = await fetch(url + "/rest/v1/profiles?id=eq." + encodeURIComponent(user.id) + "&select=role", { headers: { apikey: anon, Authorization: authorization } })
  if (!profile.ok) throw new Error("Imeshindikana kuthibitisha ruhusa za akaunti.")
  const rows = await profile.json()
  if (!["Secretary", "Admin"].includes(rows?.[0]?.role)) throw new Error("Huruhusiwi kuona matumizi ya backend.")
  if (rows?.[0]?.role === "Secretary" && !await hasActiveSecretarySubscription(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "")) {
    throw new Error("SUBSCRIPTION_REQUIRED")
  }
  return url
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405)
  try {
    const url = await requireAdmin(req)
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
    if (!serviceKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY haijawekwa kwenye Edge Function secrets.")
    const dbRes = await fetch(url + "/rest/v1/rpc/get_storage_usage_metrics", {
      method: "POST",
      headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey, "Content-Type": "application/json" },
      body: "{}",
    })
    if (!dbRes.ok) throw new Error("Supabase metrics RPC imeshindwa (" + dbRes.status + "): " + (await dbRes.text()).slice(0, 300))
    const db = await dbRes.json()

    const projects = [
      { name: "Matukio na Matangazo", pub: Deno.env.get("UPLOADCARE_PUBLIC_KEY"), secret: Deno.env.get("UPLOADCARE_SECRET_KEY") },
      { name: "Maktaba na Walimu", pub: Deno.env.get("UPLOADCARE_PUBLIC_KEY_2"), secret: Deno.env.get("UPLOADCARE_SECRET_KEY_2") },
    ]
    let totalBytes = 0, totalFiles = 0
    const uploadcare = []
    for (const project of projects) {
      if (!project.pub || !project.secret) {
        uploadcare.push({ name: project.name, configured: false, files: null, bytes: null, error: "API keys hazijaunganishwa" })
        continue
      }
      try {
        let next: string | null = "https://api.uploadcare.com/files/?limit=1000"
        let bytes = 0, files = 0, pages = 0
        while (next && pages < 100) {
          const response: Response = await fetch(next, { headers: {
            "Accept": "application/vnd.uploadcare-v0.7+json",
            "Authorization": `Uploadcare.Simple ${project.pub}:${project.secret}`,
          }})
          if (!response.ok) throw new Error("Uploadcare API " + response.status + ": " + (await response.text()).slice(0, 200))
          const data: { results?: Array<{ size?: number | string | null }>; next?: string | null } = await response.json()
          for (const file of (data.results || [])) { bytes += Number(file.size || 0); files++ }
          next = data.next || null
          pages++
        }
        totalBytes += bytes; totalFiles += files
        uploadcare.push({ name: project.name, configured: true, files, bytes, complete: !next, error: null })
      } catch (error) {
        uploadcare.push({ name: project.name, configured: true, files: null, bytes: null, complete: false, error: error instanceof Error ? error.message : "Uploadcare API error" })
      }
    }
    const dbQuota = 500 * 1024 * 1024
    const storageQuota = 1024 * 1024 * 1024
    return json({
      plan: "Free",
      supabase: {
        ...db,
        quotas: { database_bytes: dbQuota, storage_bytes: storageQuota, egress_bytes: 5 * 1024 * 1024 * 1024, cached_egress_bytes: 5 * 1024 * 1024 * 1024 },
        bandwidth: { used_bytes: null, quota_bytes: 5 * 1024 * 1024 * 1024, status: "requires_usage_api" },
        checked_at: new Date().toISOString(),
      },
      uploadcare: {
        projects: uploadcare, total_bytes: totalBytes, total_files: totalFiles,
        quota_bytes: null, bandwidth: { used_bytes: null, quota_bytes: null, status: "requires_project_api_token" },
        checked_at: new Date().toISOString(),
      },
      notices: [
        "Supabase quota inaonyesha mpango wa Free wa organization hii; hakikisha inaendana na subscription ikiwa imebadilishwa.",
        "Bandwidth halisi inahitaji takwimu za Usage/Billing API.",
        "Uploadcare file storage imejumlishwa kutoka orodha ya mafaili ya projects mbili.",
      ],
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Storage metrics failed"
    const status = message === "SUBSCRIPTION_REQUIRED" ? 402 : /ruhusiwi|permission|Admin|Huruhusiwi/i.test(message) ? 403 : /kikao|ingia tena|authentication/i.test(message) ? 401 : 502
    return json({ error: message }, status)
  }
})
