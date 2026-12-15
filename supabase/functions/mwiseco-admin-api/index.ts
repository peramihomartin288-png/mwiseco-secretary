import "jsr:@supabase/functions-js/edge-runtime.d.ts"

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? ""
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const SECRETARY_EMAIL = "mwishowashambasec07@gmail.com"
const SESSION_MS = 15 * 60 * 1000
const PASSWORD_ITERATIONS = 310000
const encoder = new TextEncoder()

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-mwiseco-admin-session, x-mwiseco-original-method, x-mwiseco-rest-path, prefer, range, accept-profile, content-profile, if-match, if-none-match",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Max-Age": "86400",
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  })

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

function fromHex(value: string): Uint8Array {
  if (!/^(?:[a-f0-9]{2})+$/i.test(value)) throw new Error("Invalid encoded value")
  return new Uint8Array(value.match(/.{2}/g)!.map((x) => parseInt(x, 16)))
}

async function sha256(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))))
}

function safeEqual(a: string, b: string): boolean {
  const left = encoder.encode(a)
  const right = encoder.encode(b)
  let diff = left.length ^ right.length
  const length = Math.max(left.length, right.length)
  for (let i = 0; i < length; i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0)
  return diff === 0
}

async function derivePasswordHash(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"])
  const safeSalt = new Uint8Array(salt)
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: safeSalt, iterations, hash: "SHA-256" },
    key,
    256,
  )
  return hex(new Uint8Array(bits))
}

function serviceHeaders(extra: Record<string, string> = {}) {
  return {
    apikey: SERVICE_KEY,
    Authorization: "Bearer " + SERVICE_KEY,
    ...extra,
  }
}

async function db(path: string, init: RequestInit = {}): Promise<Response> {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("Server credentials are not configured")
  const headers = new Headers(serviceHeaders())
  new Headers(init.headers).forEach((value, key) => headers.set(key, value))
  return await fetch(SUPABASE_URL + "/rest/v1/" + path, { ...init, headers })
}

async function getSession(token: string, renew = true): Promise<{ email: string; expiresAt: string } | null> {
  if (!/^[a-f0-9]{64}$/i.test(token)) return null
  const tokenHash = await sha256(token)
  const now = new Date()
  const expiresAt = new Date(Date.now() + SESSION_MS).toISOString()
  const query = new URLSearchParams({
    select: "email,expires_at",
    token_hash: "eq." + tokenHash,
    email: "eq." + SECRETARY_EMAIL,
    expires_at: "gt." + now.toISOString(),
    limit: "1",
  })

  // Verify and renew in one database round-trip instead of SELECT followed by PATCH.
  // The filters ensure only a valid, unexpired Secretary session can be extended.
  const response = renew
    ? await db("mwiseco_admin_sessions?" + query.toString(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ last_seen_at: now.toISOString(), expires_at: expiresAt }),
      })
    : await db("mwiseco_admin_sessions?" + query.toString())

  if (!response.ok) throw new Error("Session verification failed")
  const rows = await response.json()
  const row = rows?.[0]
  if (!row || row.email !== SECRETARY_EMAIL) return null
  return { email: row.email, expiresAt: row.expires_at || expiresAt }
}
async function hasActiveSecretarySubscription(): Promise<boolean> {
  const now = encodeURIComponent(new Date().toISOString())
  const response = await db(
    "payment_subscriptions?select=id&subscriber_type=eq.secretary&subscriber_id=is.null&starts_at=lte." +
    now + "&ends_at=gt." + now + "&order=ends_at.desc&limit=1",
  )
  if (!response.ok) throw new Error("Subscription verification failed")
  const rows = await response.json()
  return Array.isArray(rows) && rows.length > 0
}

async function recordFailedLogin(ipHash: string) {
  await db("mwiseco_admin_login_attempts", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ ip_hash: ipHash }),
  })
}

async function handleLogin(body: Record<string, unknown>, req: Request): Promise<Response> {
  const email = String(body.email ?? "").trim().toLowerCase()
  const password = typeof body.password === "string" ? body.password : ""
  if (email !== SECRETARY_EMAIL || password.length < 1 || password.length > 1024) {
    return json({ error: "Barua pepe au nenosiri si sahihi" }, 401)
  }

  const ip = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim()
  const ipHash = await sha256(ip)
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString()
  const oldCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  await db("mwiseco_admin_login_attempts?attempted_at=lt." + encodeURIComponent(oldCutoff), { method: "DELETE" })
  const attemptsQuery = new URLSearchParams({
    select: "id",
    ip_hash: "eq." + ipHash,
    attempted_at: "gte." + cutoff,
    limit: "8",
  })
  const attemptsResponse = await db("mwiseco_admin_login_attempts?" + attemptsQuery.toString())
  if (!attemptsResponse.ok) throw new Error("Login protection is temporarily unavailable")
  const attempts = await attemptsResponse.json()
  if (attempts.length >= 8) return json({ error: "Majaribio mengi ya kuingia. Subiri dakika 15 kisha ujaribu tena." }, 429)

  const credentialQuery = new URLSearchParams({
    select: "salt,password_hash,iterations",
    email: "eq." + email,
    limit: "1",
  })
  const credentialResponse = await db("mwiseco_admin_credentials?" + credentialQuery.toString())
  if (!credentialResponse.ok) throw new Error("Could not verify administrator credentials")
  const credentials = (await credentialResponse.json())?.[0]

  let valid = false
  if (credentials) {
    const iterations = Number(credentials.iterations)
    if (iterations >= 100000 && iterations <= 1000000) {
      const calculated = await derivePasswordHash(password, fromHex(credentials.salt), iterations)
      valid = safeEqual(calculated, String(credentials.password_hash))
    }
  } else {
    // One-time migration from the old password column. The password is never returned to the browser.
    const legacyQuery = new URLSearchParams({ select: "password", email: "eq." + email, limit: "1" })
    const legacyResponse = await db("admin_settings?" + legacyQuery.toString())
    if (!legacyResponse.ok) throw new Error("Could not verify the existing password")
    const legacyRow = (await legacyResponse.json())?.[0]
    const legacyPassword = typeof legacyRow?.password === "string" ? legacyRow.password : ""
    valid = legacyPassword.length > 0 && safeEqual(password, legacyPassword)

    if (valid) {
      const salt = crypto.getRandomValues(new Uint8Array(16))
      const passwordHash = await derivePasswordHash(password, salt, PASSWORD_ITERATIONS)
      const saveHash = await db("mwiseco_admin_credentials?on_conflict=email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          email,
          salt: hex(salt),
          password_hash: passwordHash,
          iterations: PASSWORD_ITERATIONS,
          updated_at: new Date().toISOString(),
        }),
      })
      if (!saveHash.ok) throw new Error("Could not secure the existing password")
      const clearLegacy = await db("admin_settings?email=eq." + encodeURIComponent(email), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ password: null }),
      })
      if (!clearLegacy.ok) throw new Error("Password was verified but legacy password cleanup failed")
    }
  }

  if (!valid) {
    await recordFailedLogin(ipHash)
    return json({ error: "Barua pepe au nenosiri si sahihi" }, 401)
  }

  await db("mwiseco_admin_login_attempts?ip_hash=eq." + ipHash, { method: "DELETE" })
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32))
  const token = hex(tokenBytes)
  const tokenHash = await sha256(token)
  const expiresAt = new Date(Date.now() + SESSION_MS).toISOString()
  const createSession = await db("mwiseco_admin_sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({
      token_hash: tokenHash,
      email,
      expires_at: expiresAt,
    }),
  })
  if (!createSession.ok) throw new Error("Could not create a secure session")
  return json({ token, email, expiresAt })
}


async function executeAcademicRpc(
  functionName: string,
  args: Record<string, unknown>,
  fallbackMessage: string,
): Promise<Response> {
  const response = await db("rpc/" + functionName, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  })
  const result = await response.text()
  if (!response.ok) {
    let message = fallbackMessage
    try {
      const payload = JSON.parse(result)
      message = payload?.message || payload?.error || fallbackMessage
    } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
    console.error("academic RPC failed", functionName, response.status, result.slice(0, 500))
    return json({ error: message }, response.status)
  }
  let data: unknown = null
  try { data = result ? JSON.parse(result) : null } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
  return json({ ok: true, data })
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function handleAuth(req: Request): Promise<Response> {
  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: "Invalid request body" }, 400)
  }
  const action = String(body.action ?? "")
  if (action === "login") return await handleLogin(body, req)

  const token = String(body.token ?? req.headers.get("x-mwiseco-admin-session") ?? "")

  // Billing status is readable after login so unpaid Secretaries can reach checkout.
  if (action === "billing_status") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Kikao cha Katibu kimeisha. Ingia tena." }, 401)
    return json({ active: await hasActiveSecretarySubscription() })
  }

  // Every Secretary operation except login/session verification/logout requires
  // a currently active, server-confirmed subscription.
  if (action !== "verify" && action !== "logout") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Kikao cha Katibu kimeisha. Ingia tena." }, 401)
    if (!await hasActiveSecretarySubscription()) {
      return json({ code: "SUBSCRIPTION_REQUIRED", error: "Akaunti ya Secretary inahitaji kifurushi hai. Tafadhali lipia ili kuendelea." }, 402)
    }
  }
  if (action === "financial_report") {
    const fromDate = String(body.from_date ?? "")
    const toDate = String(body.to_date ?? "")
    const isValidDate = (value: string) => {
      if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false
      const parsed = new Date(value + "T00:00:00.000Z")
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    }
    if (!isValidDate(fromDate) || !isValidDate(toDate) || fromDate > toDate) {
      return json({ error: "Chagua tarehe sahihi ya mwanzo na mwisho." }, 400)
    }
    const fromMs = Date.parse(fromDate + "T00:00:00.000Z")
    const toExclusiveMs = Date.parse(toDate + "T00:00:00.000Z") + 86400000
    if (toExclusiveMs - fromMs > 731 * 86400000) {
      return json({ error: "Ripoti ya malipo haiwezi kuzidi kipindi cha miaka miwili. Chagua tarehe fupi." }, 400)
    }

    const orders: Record<string, unknown>[] = []
    const pageSize = 1000
    const maxRows = 20000
    for (let offset = 0; ; offset += pageSize) {
      const query = new URLSearchParams({
        select: "order_reference,subscriber_type,created_from_app,plan_code,amount_tzs,currency,provider,status,created_at,paid_at",
        created_at: "gte." + new Date(fromMs).toISOString(),
        order: "created_at.desc",
      })
      query.append("created_at", "lt." + new Date(toExclusiveMs).toISOString())
      const response = await db("payment_orders?" + query.toString(), {
        headers: { Range: offset + "-" + (offset + pageSize - 1), "Range-Unit": "items" },
      })
      if (!response.ok) {
        const detail = await response.text()
        console.error("financial report read failed", response.status, detail.slice(0, 500))
        return json({ error: "Imeshindikana kusoma ripoti ya malipo kwa sasa." }, 502)
      }
      const page = await response.json()
      if (!Array.isArray(page)) return json({ error: "Majibu ya ripoti ya malipo si sahihi." }, 502)
      orders.push(...page)
      if (page.length < pageSize) break
      if (orders.length >= maxRows) {
        return json({ error: "Ripoti ina zaidi ya rekodi 20,000. Punguza kipindi cha tarehe kisha ujaribu tena." }, 413)
      }
    }

    const summary = {
      total_orders: orders.length,
      paid_orders: 0,
      pending_orders: 0,
      failed_orders: 0,
      expired_orders: 0,
      cancelled_orders: 0,
      paid_amount_tzs: 0,
    }
    for (const order of orders) {
      const status = String(order.status ?? "").toLowerCase()
      if (status === "paid") {
        summary.paid_orders++
        summary.paid_amount_tzs += Number(order.amount_tzs) || 0
      } else if (status === "pending" || status === "created") {
        summary.pending_orders++
      } else if (status === "failed") {
        summary.failed_orders++
      } else if (status === "expired") {
        summary.expired_orders++
      } else if (status === "cancelled" || status === "canceled") {
        summary.cancelled_orders++
      }
    }
    return json({ ok: true, from_date: fromDate, to_date: toDate, summary, orders })
  }

  if (action === "import_students") {
    const payload = body.payload as Record<string, unknown>
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Taarifa za import hazijakamilika." }, 400)
    }
    const formId = String(payload.form_id ?? "")
    const academicYear = String(payload.academic_year ?? "")
    const rows = payload.rows
    if (!UUID_PATTERN.test(formId) || !/^[0-9]{4}$/.test(academicYear) ||
        !Array.isArray(rows) || rows.length < 1 || rows.length > 5000) {
      return json({ error: "Kidato, mwaka na orodha halali ya wanafunzi vinahitajika." }, 400)
    }
    return await executeAcademicRpc(
      "import_students_batch",
      { p_form_id: formId, p_academic_year: academicYear, p_rows: rows },
      "Imeshindikana kuingiza wanafunzi.",
    )
  }

  if (action === "import_student_subjects") {
    const payload = body.payload as Record<string, unknown>
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Taarifa za import ya masomo hazijakamilika." }, 400)
    }
    const formId = String(payload.form_id ?? "")
    const academicYear = String(payload.academic_year ?? "")
    const rows = payload.rows
    if (!UUID_PATTERN.test(formId) || !/^[0-9]{4}$/.test(academicYear) ||
        !Array.isArray(rows) || rows.length < 1 || rows.length > 5000) {
      return json({ error: "Kidato, mwaka na orodha halali ya wanafunzi vinahitajika." }, 400)
    }
    return await executeAcademicRpc(
      "import_student_subjects_batch",
      { p_form_id: formId, p_academic_year: academicYear, p_rows: rows },
      "Imeshindikana kuingiza masomo ya wanafunzi.",
    )
  }

  if (action === "save_student_record") {
    const payload = body.payload as Record<string, unknown>
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Taarifa za mwanafunzi hazijakamilika." }, 400)
    }
    const studentId = String(payload.student_id ?? "")
    const fullName = String(payload.full_name ?? "").trim()
    const sex = String(payload.sex ?? "").toUpperCase()
    const subjectIds = payload.subject_ids
    if (!UUID_PATTERN.test(studentId) || fullName.length < 2 || fullName.length > 180 ||
        !["F","M"].includes(sex) || !Array.isArray(subjectIds) || subjectIds.length > 17 ||
        subjectIds.some((id) => typeof id !== "string" || !UUID_PATTERN.test(id))) {
      return json({ error: "Jina, jinsia au masomo ya mwanafunzi si sahihi." }, 400)
    }
    const session = await getSession(token, true)
    if (!session) return json({ error: "Kikao cha Katibu kimeisha. Ingia tena." }, 401)
    return await executeAcademicRpc(
      "save_student_record",
      {
        p_student_id: studentId,
        p_full_name: fullName,
        p_sex: sex,
        p_subject_ids: [...new Set(subjectIds as string[])],
        p_actor: session.email,
      },
      "Imeshindikana kuhifadhi taarifa za mwanafunzi.",
    )
  }

  if (action === "save_teacher_academic_assignments") {
    const payload = body.payload as Record<string, unknown>
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Taarifa za mgawanyo wa mwalimu hazijakamilika." }, 400)
    }
    const teacherId = String(payload.teacher_id ?? "")
    const academicYear = String(payload.academic_year ?? "")
    const formIds = payload.form_ids
    const subjectIds = payload.subject_ids
    if (!UUID_PATTERN.test(teacherId) || !/^[0-9]{4}$/.test(academicYear) ||
        !Array.isArray(formIds) || formIds.length < 1 || formIds.length > 4 ||
        !Array.isArray(subjectIds) || subjectIds.length < 1 || subjectIds.length > 17 ||
        formIds.some((id) => typeof id !== "string" || !UUID_PATTERN.test(id)) ||
        subjectIds.some((id) => typeof id !== "string" || !UUID_PATTERN.test(id))) {
      return json({ error: "Chagua mwalimu, mwaka, vidato na masomo sahihi." }, 400)
    }
    return await executeAcademicRpc(
      "save_teacher_academic_assignments",
      {
        p_teacher_id: teacherId,
        p_academic_year: academicYear,
        p_form_ids: [...new Set(formIds as string[])],
        p_subject_ids: [...new Set(subjectIds as string[])],
      },
      "Imeshindikana kuhifadhi mgawanyo wa mwalimu.",
    )
  }

  if (action === "deactivate_teacher_profile") {
    const payload = body.payload as Record<string, unknown>
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Taarifa za kuzima akaunti hazijakamilika." }, 400)
    }
    const teacherId = String(payload.teacher_id ?? "")
    const reason = String(payload.reason ?? "").trim().slice(0, 500)
    if (!UUID_PATTERN.test(teacherId)) {
      return json({ error: "Kitambulisho cha mwalimu si sahihi." }, 400)
    }
    const session = await getSession(token, true)
    if (!session) return json({ error: "Kikao cha Katibu kimeisha. Ingia tena." }, 401)
    return await executeAcademicRpc(
      "deactivate_teacher_profile",
      { p_teacher_id: teacherId, p_actor_email: session.email, p_reason: reason },
      "Imeshindikana kuzima akaunti ya mwalimu.",
    )
  }

  if (action === "advance_academic_year") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Kikao cha Katibu kimeisha. Ingia tena." }, 401)

    const payload = body.payload as Record<string, unknown>
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Taarifa za mwaka wa masomo hazijakamilika." }, 400)
    }

    const fromYear = Number(payload.from_year)
    const toYear = Number(payload.to_year)
    if (!Number.isInteger(fromYear) || !Number.isInteger(toYear) ||
        fromYear < 2000 || fromYear > 9998 || toYear !== fromYear + 1) {
      return json({ error: "Miaka ya masomo si sahihi. Mwaka mpya lazima ufuate mwaka wa sasa." }, 400)
    }

    const response = await db("rpc/advance_students_academic_year", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_from_year: fromYear, p_to_year: toYear }),
    })
    const result = await response.text()
    if (!response.ok) {
      let message = "Imeshindikana kuendeleza wanafunzi."
      try { message = JSON.parse(result)?.message || message } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
      console.error("academic year progression failed", response.status, result.slice(0, 500))
      return json({ error: message }, response.status)
    }

    let data: unknown = {}
    try { data = result ? JSON.parse(result) : {} } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
    return json({ ok: true, data })
  }
  if (action === "save_teacher_forms") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Kikao cha Katibu kimeisha. Ingia tena." }, 401)
    const teacherId = String(body.teacher_id ?? "").trim()
    const forms = body.forms
    if (!teacherId || !Array.isArray(forms) || forms.length > 4 ||
        forms.some((form) => !["Form 1", "Form 2", "Form 3", "Form 4"].includes(form))) {
      return json({ error: "Chagua mwalimu na vidato sahihi (Form 1–4)." }, 400)
    }
    const lookup = new URLSearchParams({
      select: "id,role",
      id: "eq." + teacherId,
      limit: "1",
    })
    const teacherResponse = await db("profiles?" + lookup.toString())
    if (!teacherResponse.ok) return json({ error: "Imeshindikana kuthibitisha mwalimu." }, 502)
    const teacherRows = await teacherResponse.json()
    const profile = teacherRows?.[0]
    if (!profile) return json({ error: "Mwalimu huyu hakupatikana kwenye profiles." }, 404)
    const credentialQuery = new URLSearchParams({
      select: "profile_id",
      profile_id: "eq." + teacherId,
      is_active: "eq.true",
      limit: "1",
    })
    const credentialResponse = await db("teacher_credentials?" + credentialQuery.toString())
    if (!credentialResponse.ok) return json({ error: "Imeshindikana kuthibitisha akaunti ya PIN ya mwalimu." }, 502)
    const credentialRows = await credentialResponse.json()
    if (!credentialRows?.[0]) return json({ error: "Mwalimu huyu hana akaunti ya PIN iliyo hai." }, 404)
    const update = await db("profiles?id=eq." + encodeURIComponent(teacherId), {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ forms }),
    })
    const result = await update.text()
    if (!update.ok) {
      console.error("teacher forms update failed", update.status, result.slice(0, 400))
      return json({ error: "Imeshindikana kuhifadhi vidato vya mwalimu.", details: result.slice(0, 400) }, update.status)
    }
    return json({ ok: true, data: result ? JSON.parse(result) : [] })
  }
  if (action === "save_exam_centre_summary") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Session imeisha. Ingia tena." }, 401)
    const payload = body.payload as Record<string, unknown>
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Taarifa za kituo hazijakamilika" }, 400)
    }
    const schoolNumber = String(payload.school_number ?? "").trim()
    const examType = String(payload.exam_type ?? "").trim()
    const form = String(payload.form ?? "").trim()
    const year = String(payload.year ?? "").trim()
    const numericFields = ["total_passed","centre_gpa","div_1","div_2","div_3","div_4","div_0"]
    if (!schoolNumber || !examType || !form || year.length !== 4 || !Number.isInteger(Number(year))) {
      return json({ error: "Namba ya shule, mtihani, kidato na mwaka vinahitajika" }, 400)
    }
    const safe: Record<string, string | number> = {
      school_number: schoolNumber, exam_type: examType, form, year
    }
    for (const field of numericFields) {
      const value = Number(payload[field] ?? 0)
      if (!Number.isFinite(value) || value < 0) return json({ error: "Taarifa si sahihi: " + field }, 400)
      safe[field] = value
    }
    const query = new URLSearchParams({ on_conflict: "school_number,exam_type,year,form" })
    const response = await db("exam_centres?" + query.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(safe),
    })
    const result = await response.text()
    if (!response.ok) {
      console.error("exam_centres summary save failed", response.status, result.slice(0, 500))
      return json({ error: "Imeshindikana kuhifadhi kundi kwenye orodha ya matokeo", details: result.slice(0, 500) }, response.status)
    }
    return json({ ok: true, data: result ? JSON.parse(result) : [] })
  }
  if (action === "delete_school_results") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Session imeisha. Ingia tena." }, 401)
    const payload = body.payload as Record<string, unknown>
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Taarifa za kufuta matokeo hazijakamilika" }, 400)
    }
    const examType = String(payload.exam_type ?? "").trim()
    const year = String(payload.year ?? "").trim()
    const form = String(payload.form ?? "").trim()
    const schoolNumber = String(payload.school_number ?? "").trim()
    if (!examType || year.length !== 4 || !/^\d{4}$/.test(year) || !form ||
        !/^[A-Za-z0-9-]+$/.test(schoolNumber)) {
      return json({ error: "Aina ya mtihani, mwaka, kidato na namba halali ya shule vinahitajika" }, 400)
    }
    const response = await db("rpc/delete_school_result_group", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        p_exam_type: examType,
        p_year: year,
        p_form: form,
        p_school_number: schoolNumber,
      }),
    })
    const result = await response.text()
    if (!response.ok) {
      console.error("school results delete failed", response.status, result.slice(0, 500))
      return json({ error: "Supabase imeshindwa kufuta kundi la matokeo", details: result.slice(0, 500) }, response.status)
    }
    return json({ ok: true, data: result ? JSON.parse(result) : {} })
  }
  if (action === "verify") {
    const session = await getSession(token, true)
    return session ? json({ valid: true, expiresAt: session.expiresAt }) : json({ valid: false }, 401)
  }
  if (action === "save_report_info") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Session imeisha. Ingia tena." }, 401)
    const payload = body.payload as Record<string, unknown>
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Taarifa za ripoti hazijakamilika" }, 400)
    }
    const form = String(payload.form ?? "").trim()
    const examType = String(payload.exam_type ?? "").trim()
    const year = String(payload.year ?? "").trim()
    if (!form || !examType || !/^\d{4}$/.test(year)) {
      return json({ error: "Kidato, aina ya mtihani na mwaka vinahitajika" }, 400)
    }
    const fields = ["school_name","council_name","phone","email","postal_address","report_date","school_closed_date","school_open_date","return_items","class_teacher_name","class_teacher_comment","class_teacher_signature","headteacher_name","headteacher_comment","headteacher_signature"]
    const safe: Record<string, unknown> = { form, exam_type: examType, year, updated_at: new Date().toISOString() }
    for (const field of fields) {
      if (Object.prototype.hasOwnProperty.call(payload, field)) {
        const value = payload[field]
        if (value !== null && typeof value !== "string") return json({ error: "Taarifa si sahihi: " + field }, 400)
        safe[field] = value
      }
    }
    const response = await db("report_info?on_conflict=form,exam_type,year", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(safe),
    })
    const result = await response.text()
    if (!response.ok) {
      console.error("report_info save failed", response.status, result.slice(0, 500))
      return json({ error: "Imeshindikana kuhifadhi taarifa za ripoti" }, response.status)
    }
    return json({ ok: true, data: result ? JSON.parse(result) : [] })
  }
  if (action === "import_school_results") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Kikao cha Secretary kimeisha. Ingia tena." }, 401)
    const payload = body.payload as Record<string, unknown>
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Taarifa za kuingiza matokeo hazijakamilika." }, 400)
    }
    const rows = payload.rows
    const examType = String(payload.exam_type ?? "").trim()
    const form = String(payload.form ?? "").trim()
    const year = String(payload.year ?? "").trim()
    const schoolNumber = String(payload.school_number ?? "").trim()
    if (!examType || !form || !/^\\d{4}$/.test(year) || !schoolNumber || !Array.isArray(rows) || rows.length < 1 || rows.length > 1000) {
      return json({ error: "Aina ya mtihani, kidato, mwaka, namba ya shule na orodha ya wanafunzi vinahitajika." }, 400)
    }
    const response = await db("rpc/secretary_import_school_results_v2", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        p_token: token,
        p_exam_type: examType,
        p_form: form,
        p_year: year,
        p_school_number: schoolNumber,
        p_rows: rows,
        p_replace_existing: payload.replace_existing === true,
      }),
    })
    const result = await response.text()
    if (!response.ok) {
      let message = "Imeshindikana kuhifadhi matokeo ya shule."
      try { message = JSON.parse(result)?.message || message } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
      console.error("school results import failed", response.status, result.slice(0, 500))
      return json({ error: message }, response.status)
    }
    let data: unknown = {}
    try { data = result ? JSON.parse(result) : {} } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
    return json({ ok: true, data })
  }
  if (action === "delete_result_request") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Kikao cha Secretary kimeisha. Ingia tena." }, 401)
    const requestId = String(body.requestId ?? "")
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) return json({ error: "Kitambulisho cha ombi si sahihi." }, 400)
    const response = await db("result_requests?id=eq." + encodeURIComponent(requestId), {
      method: "DELETE",
      headers: { Prefer: "return=representation" },
    })
    const result = await response.text()
    if (!response.ok) {
      console.error("result request delete failed", response.status, result.slice(0, 500))
      return json({ error: "Imeshindikana kufuta ombi la matokeo.", details: result.slice(0, 500) }, response.status)
    }
    let deleted: unknown[] = []
    try { deleted = result ? JSON.parse(result) : [] } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
    if (!Array.isArray(deleted) || deleted.length === 0) {
      return json({ error: "Ombi halikupatikana au tayari limefutwa." }, 404)
    }
    // results_school is intentionally independent; pushed results remain after this cascade delete.
    return json({ ok: true, deleted: true, preserved_pushed_results: true })
  }
  if (action === "publish_exam_results") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Kikao cha Secretary kimeisha. Ingia tena." }, 401)
    const requestId = String(body.requestId ?? "")
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) return json({ error: "Kitambulisho cha mtihani si sahihi." }, 400)
    const response = await db("rpc/publish_teacher_exam_results", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_request_id: requestId }),
    })
    const result = await response.text()
    if (!response.ok) {
      let message = "Imeshindikana kuchapisha matokeo."
      try { message = JSON.parse(result)?.message || JSON.parse(result)?.hint || message } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
      console.error("exam publication failed", response.status, result.slice(0, 500))
      return json({ error: message }, response.status)
    }
    let payload: unknown = {}
    try { payload = result ? JSON.parse(result) : {} } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
    return json({ ok: true, data: payload })
  }
  if (action === "publish_timetable") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Kikao cha Katibu kimeisha. Ingia tena." }, 401)
    if (!await hasActiveSecretarySubscription()) {
      return json({ code: "SUBSCRIPTION_REQUIRED", error: "Akaunti ya Secretary inahitaji kifurushi hai." }, 402)
    }
    const timetableId = String(body.timetable_id ?? "")
    if (!/^[0-9a-f-]{36}$/i.test(timetableId)) {
      return json({ error: "Kitambulisho cha Draft si sahihi." }, 400)
    }
    const response = await db("rpc/publish_timetable_atomic", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_timetable_id: timetableId }),
    })
    const result = await response.text()
    if (!response.ok) {
      let message = "Imeshindikana kuchapisha ratiba."
      try { message = JSON.parse(result)?.message || JSON.parse(result)?.hint || message } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
      console.error("timetable publication failed", response.status, result.slice(0, 500))
      return json({ error: message }, response.status)
    }
    return json({ ok: true, data: result ? JSON.parse(result) : null })
  }
  if (action === "delete_timetable_draft") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Kikao cha Katibu kimeisha. Ingia tena." }, 401)

    const timetableId = String(body.timetable_id ?? "")
    if (!/^[0-9a-f-]{36}$/i.test(timetableId)) {
      return json({ error: "Kitambulisho cha Draft si sahihi." }, 400)
    }

    // Parent deletion cascades to timetable_slots in one database operation.
    const response = await db("timetables?id=eq." + encodeURIComponent(timetableId) + "&status=eq.draft", {
      method: "DELETE",
      headers: { Prefer: "return=representation" },
    })
    const result = await response.text()
    if (!response.ok) {
      console.error("timetable draft delete failed", response.status, result.slice(0, 500))
      let message = "Imeshindikana kufuta Draft."
      try { message = JSON.parse(result)?.message || JSON.parse(result)?.hint || message } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
      return json({ error: message }, response.status)
    }
    let rows: unknown[] = []
    try { rows = result ? JSON.parse(result) : [] } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
    if (!rows.length) return json({ error: "Draft haipo tena au tayari imechapishwa. Sasisha historia ujaribu tena." }, 404)
    return json({ ok: true })
  }
  if (action === "save_timetable_draft") {
    const session = await getSession(token, true)
    if (!session) return json({ error: "Kikao cha Katibu kimeisha. Ingia tena." }, 401)

    const timetableId = body.timetable_id == null ? null : String(body.timetable_id)
    const formId = String(body.form_id ?? "")
    const academicYear = String(body.academic_year ?? "")
    const streams = body.streams
    const slots = body.slots
    if (!/^[0-9a-f-]{36}$/i.test(formId) ||
        (timetableId !== null && !/^[0-9a-f-]{36}$/i.test(timetableId)) ||
        !/^20[0-9]{2}$/.test(academicYear) ||
        !Array.isArray(streams) || streams.length < 2 || streams.length > 10 ||
        new Set(streams).size !== streams.length ||
        streams.some((stream) => !/^[A-J]$/.test(String(stream))) ||
        !Array.isArray(slots) || slots.length > 550) {
      return json({ error: "Taarifa za ratiba si sahihi. Hakikisha mikondo ni 2–10." }, 400)
    }

    const response = await db("rpc/save_timetable_draft", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        p_timetable_id: timetableId,
        p_form_id: formId,
        p_academic_year: academicYear,
        p_streams: streams,
        p_created_by_email: session.email,
        p_slots: slots,
      }),
    })
    const result = await response.text()
    if (!response.ok) {
      let message = "Imeshindikana kuhifadhi ratiba kiotomatiki."
      try { message = JSON.parse(result)?.message || JSON.parse(result)?.hint || message } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
      console.error("timetable autosave failed", response.status, result.slice(0, 500))
      return json({ error: message }, response.status)
    }
    let id: unknown = null
    try { id = result ? JSON.parse(result) : null } catch { /* Keep the existing fallback when optional JSON parsing fails. */ }
    return json({ ok: true, id })
  }
  if (action === "logout") {
    if (/^[a-f0-9]{64}$/i.test(token)) {
      const tokenHash = await sha256(token)
      await db("mwiseco_admin_sessions?token_hash=eq." + tokenHash, { method: "DELETE" })
    }
    return json({ ok: true })
  }
  return json({ error: "Unsupported action" }, 400)
}

const allowedTables = new Set([
  "announcements", "annual_results", "events", "exam_centres", "forms", "library",
  "academic_subject_groups", "academic_group_members", "academic_lesson_plans", "academic_resources",
  "academic_assessments", "academic_assessment_questions", "academic_notices",
  "messages", "profiles", "report_info", "results_necta", "results_school",
  "results_report", "results_school_internal", "student_annual_results", "student_terminal_results",
  "settings", "subjects", "terminal_results", "admin_settings",
  "student_import_batches", "students", "student_subjects", "student_form_history", "student_registration_map",
  "student_subject_approval_history", "student_subject_change_audit",
  "result_requests", "result_request_subjects", "result_request_students",
  "teacher_result_entries", "teacher_result_progress", "teacher_notifications", "teacher_mark_audit", "teacher_profile_deactivation_audit",
  "teaching_allocations_2027", "teacher_form_subjects", "timetables", "timetable_slots",
])

async function proxyRest(req: Request, restPath: string, url: URL): Promise<Response> {
  const token = req.headers.get("x-mwiseco-admin-session") || ""
  const session = await getSession(token, true)
  if (!session) return json({ error: "Session imeisha. Ingia tena." }, 401)
  if (!await hasActiveSecretarySubscription()) {
    return json({ code: "SUBSCRIPTION_REQUIRED", error: "Akaunti ya Secretary inahitaji kifurushi hai. Tafadhali lipia ili kuendelea." }, 402)
  }

  const table = decodeURIComponent(restPath.split("/")[0] || "")
  if (!allowedTables.has(table) || restPath.includes("/rpc/") || table === "rpc") {
    return json({ error: "Resource is not allowed" }, 403)
  }

  const method = (req.headers.get("x-mwiseco-original-method") || url.searchParams.get("__mwiseco_method") || req.method).toUpperCase()
  if (!["GET", "HEAD", "POST", "PATCH", "DELETE"].includes(method)) {
    return json({ error: "Method not allowed" }, 405)
  }

  if (table === "admin_settings") {
    const safeSelect = url.searchParams.get("select")?.replace(/\s/g, "") === "id,email,created_at"
    if (method !== "GET" || !safeSelect) return json({ error: "Only non-sensitive admin settings fields can be read" }, 403)
  }

  const contentLength = Number(req.headers.get("content-length") || "0")
  if (contentLength > 20 * 1024 * 1024) return json({ error: "Request is too large" }, 413)

  const target = new URL(SUPABASE_URL + "/rest/v1/" + restPath)
  target.search = url.search
  target.searchParams.delete("__mwiseco_method")
  const forwardHeaders = new Headers({
    apikey: SERVICE_KEY,
    Authorization: "Bearer " + SERVICE_KEY,
  })
  for (const name of [
    "accept", "content-type", "prefer", "range", "accept-profile",
    "content-profile", "if-match", "if-none-match", "range-unit",
  ]) {
    const value = req.headers.get(name)
    if (value) forwardHeaders.set(name, value)
  }

  const bodyBytes = ["GET", "HEAD"].includes(method) ? null : await req.arrayBuffer()
  // Empty ArrayBuffers can be rejected as invalid request bodies by the upstream REST fetch.
  const body = bodyBytes && bodyBytes.byteLength > 0 ? bodyBytes : undefined
  // Forward Content-Type only when a request body is actually present.
  if (!body) forwardHeaders.delete("content-type")
  const upstream = await fetch(target, { method, headers: forwardHeaders, body })
  if (!upstream.ok) {
    const diagnostic = await upstream.clone().text()
    console.error("MWISECO REST upstream error", method, restPath, upstream.status, diagnostic.slice(0, 500))
  }
  const responseHeaders = new Headers(corsHeaders)
  for (const name of ["content-type", "content-range", "preference-applied", "etag", "cache-control", "location"]) {
    const value = upstream.headers.get(name)
    if (value) responseHeaders.set(name, value)
  }
  responseHeaders.set("Cache-Control", "no-store")
  const responseBody = method === "HEAD" ? null : await upstream.arrayBuffer()
  return new Response(responseBody, { status: upstream.status, headers: responseHeaders })
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: "Server credentials are not configured" }, 500)

  try {
    const url = new URL(req.url)
    const marker = "/functions/v1/mwiseco-admin-api"
    const markerIndex = url.pathname.indexOf(marker)
    const suffix = markerIndex >= 0 ? url.pathname.slice(markerIndex + marker.length) : ""
    // Explicit resource header survives edge routers that normalize req.url.
    const explicitRestPath = req.headers.get("x-mwiseco-rest-path") || ""
    const routedRestPath = explicitRestPath || (suffix.startsWith("/rest/v1/") ? suffix.slice("/rest/v1/".length) : "")

    if (routedRestPath) {
      return await proxyRest(req, routedRestPath, url)
    }

    if (suffix === "" || suffix === "/") {
      if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)
      return await handleAuth(req)
    }

    return json({ error: "Not found" }, 404)
  } catch (error) {
    console.error("MWISECO admin API error:", error instanceof Error ? error.message : "unknown")
    return json({ error: "Huduma haipatikani kwa sasa. Jaribu tena." }, 500)
  }
})
