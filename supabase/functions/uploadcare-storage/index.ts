import "jsr:@supabase/functions-js/edge-runtime.d.ts"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-mwiseco-admin-session",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } })

const SECRETARY_EMAIL = "mwishowashambasec07@gmail.com"

async function sha256(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")
}

async function getCustomSecretary(req: Request) {
  const token = req.headers.get("x-mwiseco-admin-session") || ""
  const url = Deno.env.get("SUPABASE_URL")
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  if (!token || !/^[a-f0-9]{64}$/i.test(token) || !url || !serviceKey) return null

  const tokenHash = await sha256(token)
  const now = new Date()
  const query = new URLSearchParams({
    select: "email",
    token_hash: "eq." + tokenHash,
    expires_at: "gt." + now.toISOString(),
    limit: "1",
  })
  const headers = { apikey: serviceKey, Authorization: "Bearer " + serviceKey }
  const response = await fetch(url + "/rest/v1/mwiseco_admin_sessions?" + query.toString(), { headers })
  if (!response.ok) throw new Error("Could not validate secretary session")
  const rows = await response.json()
  if (rows?.[0]?.email !== SECRETARY_EMAIL) return null

  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString()
  await fetch(url + "/rest/v1/mwiseco_admin_sessions?token_hash=eq." + tokenHash, {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ last_seen_at: now.toISOString(), expires_at: expiresAt }),
  })
  return { user: { email: SECRETARY_EMAIL }, role: "Secretary" }
}

async function getUserAndRole(req: Request) {
  const custom = await getCustomSecretary(req)
  if (custom) return custom

  const url = Deno.env.get("SUPABASE_URL")
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY")
  const authorization = req.headers.get("authorization") || ""
  if (!url || !anonKey || !authorization.startsWith("Bearer ")) {
    throw new Error("Authentication is required")
  }
  const authResponse = await fetch(url + "/auth/v1/user", {
    headers: { apikey: anonKey, Authorization: authorization },
  })
  if (!authResponse.ok) throw new Error("Invalid or expired session")
  const user = await authResponse.json()
  const profileResponse = await fetch(
    url + "/rest/v1/profiles?id=eq." + encodeURIComponent(user.id) + "&select=role",
    { headers: { apikey: anonKey, Authorization: authorization } },
  )
  if (!profileResponse.ok) throw new Error("Could not verify account permissions")
  const profiles = await profileResponse.json()
  return { user, role: profiles?.[0]?.role ?? null }
}

async function hasActiveSecretarySubscription(): Promise<boolean> {
  const url = Deno.env.get("SUPABASE_URL")
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  if (!url || !serviceKey) throw new Error("Could not verify Secretary subscription")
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

const allowedProjects: Record<string, { suffix: string; maxBytes: number; mime: RegExp }> = {
  events: { suffix: "", maxBytes: 5 * 1024 * 1024, mime: /^image\/(jpeg|png|webp)$/i },
  announcements: { suffix: "", maxBytes: 20 * 1024 * 1024, mime: /^(image\/(jpeg|png|webp)|application\/pdf)$/i },
  library: { suffix: "_2", maxBytes: 30 * 1024 * 1024, mime: /^(application\/pdf|image\/(jpeg|png|webp)|application\/(msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document|vnd\.ms-excel|vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.presentationml\.presentation))$/i },
  profiles: { suffix: "_2", maxBytes: 2 * 1024 * 1024, mime: /^image\/(jpeg|png|webp)$/i },
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)

  try {
    const { role } = await getUserAndRole(req)
    if (role === "Secretary" && !await hasActiveSecretarySubscription()) {
      return json({ error: "SUBSCRIPTION_REQUIRED" }, 402)
    }
    const contentType = req.headers.get("content-type") || ""
    const multipart = contentType.includes("multipart/form-data")
    let action = "", project = "", file: File | null = null, uuid = ""

    if (multipart) {
      const form = await req.formData()
      action = String(form.get("action") || "")
      project = String(form.get("project") || "")
      const candidate = form.get("file")
      file = candidate instanceof File ? candidate : null
    } else {
      const body = await req.json()
      action = String(body.action || "")
      project = String(body.project || "")
      uuid = String(body.uuid || "")
    }

    const config = allowedProjects[project]
    if (!config) return json({ error: "Unsupported project" }, 400)

    const isAdmin = role === "Secretary" || role === "Admin"
    if (action === "delete" && !isAdmin) return json({ error: "Admin permission required" }, 403)
    if (action === "upload" && project !== "profiles" && !isAdmin) {
      return json({ error: "Admin permission required for this upload area" }, 403)
    }

    const publicKey = Deno.env.get("UPLOADCARE_PUBLIC_KEY" + config.suffix)
    const secretKey = Deno.env.get("UPLOADCARE_SECRET_KEY" + config.suffix)
    if (!publicKey || !secretKey) return json({ error: "Uploadcare secrets are not configured for " + project }, 500)

    if (action === "upload") {
      if (!file) return json({ error: "Chagua faili la kupakia" }, 400)
      if (file.size <= 0 || file.size > config.maxBytes) return json({ error: "Ukubwa wa faili haukubaliki kwa sehemu hii" }, 413)
      if (!config.mime.test(file.type)) return json({ error: "Aina ya faili hairuhusiwi kwa sehemu hii" }, 415)

      const payload = new FormData()
      payload.append("UPLOADCARE_PUB_KEY", publicKey)
      payload.append("UPLOADCARE_STORE", "1")
      payload.append("file", file, file.name)
      const response = await fetch("https://upload.uploadcare.com/base/", { method: "POST", body: payload })
      const result = await response.json()
      if (!response.ok) return json({ error: result?.detail || result?.error || "Uploadcare upload failed" }, response.status)
      const fileUuid = Object.values(result)[0]
      if (typeof fileUuid !== "string" || !/^[0-9a-f-]{36}$/i.test(fileUuid)) return json({ error: "Uploadcare did not return a valid UUID" }, 502)
      return json({ uuid: fileUuid, url: `https://ucarecdn.com/${fileUuid}/` })
    }

    if (action === "delete") {
      if (!/^[0-9a-f-]{36}$/i.test(uuid)) return json({ error: "Invalid file UUID" }, 400)
      const response = await fetch(`https://api.uploadcare.com/files/${uuid}/storage/`, {
        method: "DELETE",
        headers: {
          "Accept": "application/vnd.uploadcare-v0.7+json",
          "Authorization": `Uploadcare.Simple ${publicKey}:${secretKey}`,
        },
      })
      if (!response.ok && response.status !== 404) return json({ error: await response.text() || "Uploadcare delete failed" }, response.status)
      return json({ deleted: true })
    }
    return json({ error: "Unsupported action" }, 400)
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected error" }, 401)
  }
})
