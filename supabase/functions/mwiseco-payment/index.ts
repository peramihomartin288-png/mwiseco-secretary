import "jsr:@supabase/functions-js/edge-runtime.d.ts"

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? ""
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const DVARY_LIVE_SECRET_KEY = Deno.env.get("DVARY_LIVE_SECRET_KEY") ?? ""
const DVARY_PAY_BASE_URL = (Deno.env.get("DVARY_PAY_BASE_URL") ?? "https://dvarytech.online/api/pay/v1").replace(/\/+$/, "")
const SECRETARY_EMAIL = "mwishowashambasec07@gmail.com"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-teacher-session, x-mwiseco-admin-session",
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
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

async function sha256(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))))
}

function serviceHeaders(extra: Record<string, string> = {}) {
  return { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, ...extra }
}

async function db(path: string, init: RequestInit = {}): Promise<Response> {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("Supabase server configuration is missing")
  const headers = new Headers(serviceHeaders())
  new Headers(init.headers).forEach((value, key) => headers.set(key, value))
  return await fetch(SUPABASE_URL + "/rest/v1/" + path, { ...init, headers })
}

async function rows(path: string): Promise<any[]> {
  const response = await db(path)
  if (!response.ok) {
    console.error("Payment database read failed", response.status)
    throw new Error("Imeshindikana kusoma taarifa za malipo.")
  }
  return await response.json()
}

async function write(path: string, method: string, body: unknown, prefer = "return=representation"): Promise<any[]> {
  const response = await db(path, {
    method,
    headers: { "Content-Type": "application/json", Prefer: prefer },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  if (!response.ok) {
    console.error("Payment database write failed", response.status, text.slice(0, 300))
    throw new Error("Imeshindikana kuhifadhi taarifa za malipo.")
  }
  return text ? JSON.parse(text) : []
}

type TeacherFreeTrial = { starts_at: string; ends_at: string }

async function getActiveTeacherFreeTrial(profileId: string): Promise<TeacherFreeTrial | null> {
  const now = encodeURIComponent(new Date().toISOString())
  const trials = await rows(
    "teacher_free_trials?select=starts_at,ends_at&profile_id=eq." +
    encodeURIComponent(profileId) + "&starts_at=lte." + now +
    "&ends_at=gt." + now + "&limit=1",
  )
  return trials[0] ?? null
}

function dateInTanzania(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Dar_es_Salaam",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(value))
}

async function includeActiveTeacherTrial(actor: Actor, subscription: any): Promise<any> {
  if (actor.type !== "teacher" || !actor.profileId) return subscription
  const trial = await getActiveTeacherFreeTrial(actor.profileId)
  if (!trial || (subscription && new Date(trial.ends_at).getTime() <= new Date(subscription.ends_at).getTime())) {
    return subscription
  }
  return {
    id: null,
    plan_code: "free_trial",
    amount_tzs: 0,
    duration_months: 0,
    starts_at: trial.starts_at,
    ends_at: trial.ends_at,
  }
}

type Actor = { type: "teacher" | "secretary"; profileId: string | null; name: string }

async function authenticate(req: Request): Promise<Actor | null> {
  const teacherToken = req.headers.get("x-teacher-session") ?? ""
  const secretaryToken = req.headers.get("x-mwiseco-admin-session") ?? ""
  const now = encodeURIComponent(new Date().toISOString())

  if (teacherToken) {
    if (!/^[a-f0-9]{64}$/i.test(teacherToken)) return null
    const tokenHash = await sha256(teacherToken)
    const sessionRows = await rows(
      "teacher_sessions?select=profile_id&token_hash=eq." + tokenHash +
      "&expires_at=gt." + now + "&limit=1",
    )
    const profileId = sessionRows[0]?.profile_id
    if (!profileId) return null
    const credential = await rows(
      "teacher_credentials?select=profile_id&profile_id=eq." + encodeURIComponent(profileId) +
      "&is_active=eq.true&limit=1",
    )
    if (!credential[0]) return null
    const profile = (await rows(
      "profiles?select=id,full_name&id=eq." + encodeURIComponent(profileId) + "&limit=1",
    ))[0]
    if (!profile) return null
    return { type: "teacher", profileId: String(profile.id), name: String(profile.full_name || "Mwalimu") }
  }

  if (secretaryToken) {
    if (!/^[a-f0-9]{64}$/i.test(secretaryToken)) return null
    const tokenHash = await sha256(secretaryToken)
    const sessionRows = await rows(
      "mwiseco_admin_sessions?select=email&token_hash=eq." + tokenHash +
      "&email=eq." + encodeURIComponent(SECRETARY_EMAIL) +
      "&expires_at=gt." + now + "&limit=1",
    )
    if (!sessionRows[0]) return null
    return { type: "secretary", profileId: null, name: "Secretary" }
  }

  return null
}

function normalizeTanzanianPhone(input: unknown): string {
  let value = String(input ?? "").replace(/[\s()-]/g, "")
  if (value.startsWith("+")) value = value.slice(1)
  if (value.startsWith("0")) value = "255" + value.slice(1)
  if (!/^255[6789]\d{8}$/.test(value)) {
    throw new Error("Weka namba ya simu ya Tanzania iliyo sahihi, mfano 2557XXXXXXXX.")
  }
  return value
}

async function handlePlans(app: unknown): Promise<Response> {
  const type = app === "teacher" ? "teacher" : app === "secretary" ? "secretary" : ""
  if (!type) return json({ error: "App haijatambulika." }, 400)
  const plans = await rows(
    "payment_plans?select=code,subscriber_type,display_name,amount_tzs,duration_months,currency&subscriber_type=eq." +
    type + "&is_active=eq.true&order=duration_months.asc",
  )
  return json({ plans, currency: "TZS", provider: "Dvary Pay", mode: "live" })
}

async function syncDvaryOrder(order: any): Promise<void> {
  const paymentId = String(order?.provider_reference ?? "");
  if (!paymentId || !order?.provider_external_id) return;

  try {
    const response = await fetch(DVARY_PAY_BASE_URL + "/payments/" + encodeURIComponent(paymentId), {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: "Bearer " + DVARY_LIVE_SECRET_KEY,
        "X-Api-Key": DVARY_LIVE_SECRET_KEY,
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      console.warn("Dvary status lookup returned", response.status);
      return;
    }

    const result = await response.json().catch(() => ({}));
    const payment = result?.data?.object ?? result?.data ?? result?.payment ?? result;
    if (String(payment?.order_id ?? "") !== String(order.provider_external_id)) {
      console.warn("Dvary status lookup order reference mismatch");
      return;
    }
    if (payment?.amount !== undefined && Number(payment.amount) !== Number(order.amount_tzs)) {
      console.warn("Dvary status lookup amount mismatch");
      return;
    }
    if (payment?.currency && String(payment.currency).toUpperCase() !== String(order.currency).toUpperCase()) {
      console.warn("Dvary status lookup currency mismatch");
      return;
    }

    const providerStatus = String(payment?.status ?? "").toLowerCase();
    if (providerStatus === "paid") {
      const transactionId = String(payment?.id ?? payment?.payment_id ?? paymentId);
      const rpcResponse = await db("rpc/complete_mwiseco_payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          p_order_id: order.id,
          p_provider_transaction_id: transactionId,
          p_provider_reference: String(payment?.reference ?? paymentId),
        }),
      });
      if (!rpcResponse.ok) {
        console.error("Dvary status activation failed", rpcResponse.status);
        return;
      }
      return;
    }

    if (["cancelled", "expired", "failed"].includes(providerStatus)) {
      await write(
        "payment_orders?id=eq." + encodeURIComponent(order.id) + "&status=in.(created,pending)",
        "PATCH",
        {
          status: providerStatus === "cancelled" ? "cancelled" : providerStatus,
          failure_reason: String(payment?.failure_reason ?? providerStatus).slice(0, 240),
        },
      );
    }
  } catch (error) {
    // Webhook remains the primary confirmation path; a temporary status API outage
    // must not turn a valid pending payment into a failed payment.
    console.warn("Dvary status refresh temporarily unavailable:", error instanceof Error ? error.message : "unknown");
  }
}

async function handleStatus(actor: Actor): Promise<Response> {
  const filter = actor.type === "teacher"
    ? "subscriber_type=eq.teacher&subscriber_id=eq." + encodeURIComponent(actor.profileId!)
    : "subscriber_type=eq.secretary&subscriber_id=is.null"
  const subscriptions = await rows(
    "payment_subscriptions?select=id,plan_code,amount_tzs,duration_months,starts_at,ends_at&" +
    filter + "&order=ends_at.desc&limit=1",
  )
  const latest = await includeActiveTeacherTrial(actor, subscriptions[0] ?? null)
  const active = Boolean(latest && new Date(latest.ends_at).getTime() > Date.now())
  const pendingFilter = actor.type === "teacher"
    ? "subscriber_type=eq.teacher&subscriber_id=eq." + encodeURIComponent(actor.profileId!)
    : "subscriber_type=eq.secretary&subscriber_id=is.null"
  let pending = await rows(
    "payment_orders?select=id,order_reference,provider_external_id,provider_reference,plan_code,amount_tzs,currency,status,created_at,expires_at,checkout_url&" +
    pendingFilter + "&status=in.(created,pending)&expires_at=gt." +
    encodeURIComponent(new Date().toISOString()) + "&order=created_at.desc&limit=1",
  )

  // If the webhook is delayed, reconcile a pending order directly with Dvary's
  // authenticated payment-status endpoint. Never activate from the USSD prompt.
  if (pending[0]) {
    await syncDvaryOrder(pending[0]);
    const refreshedSubscriptions = await rows(
      "payment_subscriptions?select=id,plan_code,amount_tzs,duration_months,starts_at,ends_at&" +
      filter + "&order=ends_at.desc&limit=1",
    );
    const refreshedLatest = await includeActiveTeacherTrial(actor, refreshedSubscriptions[0] ?? null);
    const refreshedPending = await rows(
      "payment_orders?select=id,order_reference,plan_code,amount_tzs,status,created_at,expires_at,checkout_url&" +
      pendingFilter + "&status=in.(created,pending)&expires_at=gt." +
      encodeURIComponent(new Date().toISOString()) + "&order=created_at.desc&limit=1",
    );
    const refreshedActive = Boolean(refreshedLatest && new Date(refreshedLatest.ends_at).getTime() > Date.now());
    return json({
      actor: { type: actor.type, name: actor.name },
      subscription: refreshedLatest,
      active: refreshedActive,
      pending_order: refreshedPending[0] ?? null,
    });
  }

  return json({ actor: { type: actor.type, name: actor.name }, subscription: latest, active, pending_order: null })
}

async function handleHistory(actor: Actor): Promise<Response> {
  const filter = actor.type === "teacher"
    ? "subscriber_type=eq.teacher&subscriber_id=eq." + encodeURIComponent(actor.profileId!)
    : "subscriber_type=eq.secretary&subscriber_id=is.null"
  const orders = await rows(
    "payment_orders?select=id,order_reference,plan_code,amount_tzs,currency,status,provider,created_at,paid_at,expires_at,payment_mode,provider_transaction_id&" +
    filter + "&order=created_at.desc&limit=30",
  )
  return json({ orders })
}

async function handleCreateOrder(actor: Actor, body: Record<string, unknown>): Promise<Response> {
  if (actor.type === "teacher" && actor.profileId) {
    const trial = await getActiveTeacherFreeTrial(actor.profileId)
    if (trial) {
      const paymentStartsAt = new Date(new Date(trial.ends_at).getTime() + 1)
      return json({
        error: "Akaunti yako iko kwenye Free Trial hadi " + dateInTanzania(trial.ends_at) +
          ". Malipo yataanza tarehe " + dateInTanzania(paymentStartsAt.toISOString()) + ".",
        free_trial_ends_at: trial.ends_at,
      }, 403)
    }
  }

  // Live mode: only use the activated Dvary live secret key.
  const paymentMode = "live"
  const paymentSecret = DVARY_LIVE_SECRET_KEY
  const expectedPrefix = "dvsk_live_"
  if (!paymentSecret || !paymentSecret.startsWith(expectedPrefix)) {
    return json({ error: "Dvary Pay Live Secret Key haijawekwa au si sahihi kwenye Supabase Secrets." }, 503)
  }

  const payerPhone = normalizeTanzanianPhone(body.payer_phone)
  const planCode = String(body.plan_code ?? "")
  const plan = (await rows(
    "payment_plans?select=code,subscriber_type,amount_tzs,duration_months,currency,is_active&code=eq." +
    encodeURIComponent(planCode) + "&is_active=eq.true&limit=1",
  ))[0]
  if (!plan || plan.subscriber_type !== actor.type) {
    return json({ error: "Kifurushi ulichochagua si sahihi kwa akaunti hii." }, 400)
  }

  // Expire old open orders before checking for an active request.
  const subscriberFilter = actor.type === "teacher"
    ? "subscriber_type=eq.teacher&subscriber_id=eq." + encodeURIComponent(actor.profileId!)
    : "subscriber_type=eq.secretary&subscriber_id=is.null"
  const now = encodeURIComponent(new Date().toISOString())
  await write(
    "payment_orders?" + subscriberFilter + "&status=in.(created,pending)&expires_at=lte." + now,
    "PATCH",
    { status: "expired", failure_reason: "Payment request expired before confirmation" },
  )
  const pendingOrders = await rows(
    "payment_orders?select=id,order_reference&" + subscriberFilter +
    "&status=in.(created,pending)&expires_at=gt." + now + "&order=created_at.desc&limit=1",
  )
  if (pendingOrders[0]) {
    return json({
      error: "Tayari kuna ombi la malipo linalosubiri. Subiri uthibitisho wa Dvary au muda wake uishe.",
      pending_order: pendingOrders[0],
    }, 409)
  }

  // Use the server-side plan price; the browser cannot submit or override the amount.
  const externalId = "MWI" + Date.now().toString(36).toUpperCase() + crypto.randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase()
  const orderPayload = {
    subscriber_type: actor.type,
    subscriber_id: actor.profileId,
    created_from_app: actor.type,
    plan_code: plan.code,
    amount_tzs: plan.amount_tzs,
    duration_months: plan.duration_months,
    currency: "TZS",
    provider: "dvary",
    payment_mode: paymentMode,
    status: "created",
    provider_external_id: externalId,
  }
  const order = (await write("payment_orders", "POST", orderPayload))[0]
  if (!order?.id) throw new Error("Oda ya malipo haikuundwa.")

  try {
    // Direct Mobile Money Push: Dvary LIVE credentials are used in both documented auth headers.
    // LIVE mode may send a real USSD prompt and collect real money.
    const payload = {
      amount: Number(plan.amount_tzs),
      currency: "TZS",
      order_id: externalId,
      description: "Mwiseco " + actor.type + " subscription - " + String(plan.code),
      customer: { phone: payerPhone },
      metadata: {
        mwiseco_order_id: String(order.id),
        order_reference: String(order.order_reference),
        subscriber_type: actor.type,
        plan_code: String(plan.code),
      },
    }

    const pushResponse = await fetch(DVARY_PAY_BASE_URL + "/payments/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: "Bearer " + paymentSecret,
        "X-Api-Key": paymentSecret,
        "Idempotency-Key": externalId,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    })
    const result = await pushResponse.json().catch(() => ({}))
    const payment = result?.data?.object ?? result?.data ?? result?.payment ?? result
    const paymentId = payment?.id ? String(payment.id) : String(payment?.payment_id ?? "")
    const providerStatus = String(payment?.status ?? result?.status ?? "").toLowerCase()
    const explicitlyRejected =
      result?.success === false ||
      ["failed", "rejected", "declined", "cancelled", "canceled"].includes(providerStatus) ||
      (!pushResponse.ok && pushResponse.status >= 400 && pushResponse.status < 500)

    if (explicitlyRejected) {
      const reason = String(result?.message || result?.error?.message || result?.error || "Dvary imekataa ombi la malipo").slice(0, 240)
      await write(
        "payment_orders?id=eq." + encodeURIComponent(order.id) + "&status=in.(created,pending)",
        "PATCH",
        { status: "failed", failure_reason: reason },
      )
      console.error("Dvary Push explicitly rejected", pushResponse.status, reason)
      return json({ error: "Dvary imekataa kuanzisha ombi la USSD. Hakiki namba na jaribu tena baadaye." }, 502)
    }

    // A timeout or provider 5xx is ambiguous: Dvary may already have accepted the
    // request. Keep the order pending so a late webhook can still activate it.
    const acceptedOrUncertain = pushResponse.ok || pushResponse.status >= 500
    if (!acceptedOrUncertain) {
      return json({ error: "Dvary haijatoa uthibitisho wa ombi. Tafadhali angalia hali ya malipo kabla ya kujaribu tena." }, 502)
    }

    const update: Record<string, unknown> = { status: "pending" }
    if (paymentId) update.provider_reference = paymentId
    await write(
      "payment_orders?id=eq." + encodeURIComponent(order.id) + "&status=in.(created,pending)",
      "PATCH",
      update,
    )

    return json({
      ok: true,
      order_id: order.id,
      order_reference: order.order_reference,
      amount_tzs: plan.amount_tzs,
      plan_code: plan.code,
      status: "pending",
      payment_id: paymentId || null,
      message: paymentId
        ? "Ombi limetumwa. Fuata maelekezo ya Dvary kwenye simu yako; akaunti itafunguliwa baada ya uthibitisho."
        : "Ombi linathibitishwa na Dvary. Usitume ombi jingine kwa sasa; hali itasasishwa baada ya uthibitisho.",
      payment_mode: paymentMode,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Payment request response uncertain"
    // Do not mark an ambiguous network failure as failed: the provider may have
    // accepted the push and may still deliver a valid paid webhook.
    await write(
      "payment_orders?id=eq." + encodeURIComponent(order.id) + "&status=in.(created,pending)",
      "PATCH",
      { status: "pending", failure_reason: "Provider response uncertain; awaiting confirmation" },
    ).catch(() => [])
    console.warn("Dvary Push result is uncertain; order kept pending:", message.slice(0, 180))
    return json({
      ok: true,
      order_id: order.id,
      order_reference: order.order_reference,
      amount_tzs: plan.amount_tzs,
      plan_code: plan.code,
      status: "pending",
      payment_id: null,
      message: "Majibu ya Dvary bado hayajathibitishwa. Usirudie ombi; subiri taarifa ya hali ya malipo.",
      payment_mode: paymentMode,
    }, 202)
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)
  try {
    const body = await req.json().catch(() => ({}))
    const action = String(body?.action ?? "")
    if (action === "plans") return await handlePlans(body?.app)
    const actor = await authenticate(req)
    if (!actor) return json({ error: "Kikao kimeisha au hakijathibitishwa. Ingia tena." }, 401)
    if (action === "status") return await handleStatus(actor)
    if (action === "history") return await handleHistory(actor)
    if (action === "create_order") return await handleCreateOrder(actor, body)
    return json({ error: "Ombi halijatambulika." }, 400)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Payment service error"
    console.error("Mwiseco payment error:", message)
    const status = message.includes("Secrets") ? 503 : 500
    return json({ error: message }, status)
  }
})
