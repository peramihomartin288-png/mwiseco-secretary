import "jsr:@supabase/functions-js/edge-runtime.d.ts"

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? ""
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const WEBHOOK_SECRET = Deno.env.get("DVARY_WEBHOOK_SECRET_KEY") ?? ""
const encoder = new TextEncoder()

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  })

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

function safeEqual(a: string, b: string): boolean {
  const left = encoder.encode(a)
  const right = encoder.encode(b)
  let diff = left.length ^ right.length
  const length = Math.max(left.length, right.length)
  for (let i = 0; i < length; i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0)
  return diff === 0
}

async function verifySignature(rawBody: string, header: string): Promise<boolean> {
  if (!WEBHOOK_SECRET || !header) return false
  const parts = Object.fromEntries(header.split(",").map((part) => {
    const index = part.indexOf("=")
    return index < 0 ? [part.trim(), ""] : [part.slice(0, index).trim(), part.slice(index + 1).trim()]
  }))
  const timestamp = Number(parts.t)
  const supplied = String(parts.v1 ?? "").toLowerCase()
  if (!Number.isInteger(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300 || !/^[a-f0-9]{64}$/.test(supplied)) {
    return false
  }
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(String(timestamp) + "." + rawBody)))
  return safeEqual(hex(signed), supplied)
}

async function db(path: string, init: RequestInit = {}): Promise<Response> {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("Supabase server credentials are missing")
  const headers = new Headers({
    apikey: SERVICE_KEY,
    Authorization: "Bearer " + SERVICE_KEY,
  })
  new Headers(init.headers).forEach((value, key) => headers.set(key, value))
  return await fetch(SUPABASE_URL + "/rest/v1/" + path, { ...init, headers })
}

type JsonObject = Record<string, unknown>

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function asJsonObject(value: unknown): JsonObject {
  return isJsonObject(value) ? value : {}
}

async function rows(path: string): Promise<JsonObject[]> {
  const response = await db(path)
  if (!response.ok) throw new Error("Payment lookup failed")
  const value: unknown = await response.json()
  if (!Array.isArray(value) || value.some((row: unknown) => !isJsonObject(row))) {
    throw new Error("Payment lookup returned an invalid response")
  }
  return value as JsonObject[]
}

async function write(path: string, method: string, body: unknown): Promise<JsonObject[]> {
  const response = await db(path, {
    method,
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  if (!response.ok) {
    console.error("Dvary webhook database write failed", response.status, text.slice(0, 300))
    throw new Error("Payment confirmation could not be saved")
  }
  const value: unknown = text ? JSON.parse(text) : []
  if (!Array.isArray(value) || value.some((row: unknown) => !isJsonObject(row))) {
    throw new Error("Payment write returned an invalid response")
  }
  return value as JsonObject[]
}


async function recordEvent(eventId: string, eventType: string): Promise<void> {
  const response = await db("payment_webhook_events?on_conflict=provider,event_id", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "resolution=ignore-duplicates,return=minimal",
    },
    body: JSON.stringify({ provider: "dvary", event_id: eventId, event_type: eventType }),
  })
  if (!response.ok) {
    const text = await response.text()
    console.error("Dvary webhook event record failed", response.status, text.slice(0, 300))
    throw new Error("Payment event could not be recorded")
  }
}

async function recordEvent(eventId: string, eventType: string): Promise<void> {
  const response = await db("payment_webhook_events?on_conflict=provider,event_id", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "resolution=ignore-duplicates,return=minimal",
    },
    body: JSON.stringify({ provider: "dvary", event_id: eventId, event_type: eventType }),
  })
  if (!response.ok) {
    const text = await response.text()
    console.error("Dvary webhook event record failed", response.status, text.slice(0, 300))
    throw new Error("Payment event could not be recorded")
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)
  try {
    if (!WEBHOOK_SECRET) return json({ error: "Webhook endpoint is not configured" }, 503)

    const rawBody = await req.text()
    const signature = req.headers.get("X-Dvary-Signature") ?? ""
    if (!await verifySignature(rawBody, signature)) return json({ error: "Invalid webhook signature" }, 401)

    let parsedPayload: unknown
    try { parsedPayload = JSON.parse(rawBody) as unknown } catch { return json({ error: "Invalid JSON payload" }, 400) }
    if (!isJsonObject(parsedPayload)) {
      return json({ error: "Invalid webhook payload" }, 400)
    }
    const payload = parsedPayload

    const eventId = String(payload.id ?? req.headers.get("X-Dvary-Delivery") ?? "")
    const eventType = String(payload.type ?? req.headers.get("X-Dvary-Event") ?? "")
    if (!eventId || !eventType) return json({ error: "Webhook event id/type missing" }, 400)

    const existing = await rows(
      "payment_webhook_events?select=event_id&provider=eq.dvary&event_id=eq." +
      encodeURIComponent(eventId) + "&limit=1",
    )
    if (existing.length) return json({ ok: true, duplicate: true }, 200)

    const data = asJsonObject(payload.data)
    const object = asJsonObject(data.object ?? payload.data ?? payload.payment ?? {})
    const metadata = asJsonObject(object.metadata)
    const externalId = String(object.order_id ?? metadata.order_reference ?? "")
    if (!externalId) {
      await recordEvent(eventId, eventType)
      return json({ ok: true, ignored: true }, 200)
    }

    let order = (await rows(
      "payment_orders?select=id,amount_tzs,currency,status,provider_external_id,order_reference&provider=eq.dvary&provider_external_id=eq." +
      encodeURIComponent(externalId) + "&limit=1",
    ))[0]

    // Some provider event versions carry the Mwiseco order reference in metadata.
    if (!order && metadata.order_reference) {
      order = (await rows(
        "payment_orders?select=id,amount_tzs,currency,status,provider_external_id,order_reference&provider=eq.dvary&order_reference=eq." +
        encodeURIComponent(String(metadata.order_reference)) + "&limit=1",
      ))[0]
    }
    if (!order) return json({ error: "Payment order not found" }, 404)

    const isPaid = eventType === "payment.paid" || String(object?.status ?? "").toLowerCase() === "paid"
    const suppliedAmount = object?.amount
    const suppliedCurrency = String(object?.currency ?? "").trim().toUpperCase()

    if (isPaid && (
      suppliedAmount === undefined ||
      suppliedAmount === null ||
      String(suppliedAmount).trim() === "" ||
      !Number.isFinite(Number(suppliedAmount)) ||
      !suppliedCurrency
    )) {
      return json({ error: "Paid event must include a valid amount and currency" }, 400)
    }
    if (suppliedAmount !== undefined && Number(order.amount_tzs) !== Number(suppliedAmount)) {
      return json({ error: "Payment amount does not match order" }, 409)
    }
    if (suppliedCurrency && suppliedCurrency !== String(order.currency).trim().toUpperCase()) {
      return json({ error: "Payment currency does not match order" }, 409)
    }

    if (isPaid) {
      const transactionId = String(object?.id ?? object?.payment_id ?? "")
      if (!transactionId) return json({ error: "Dvary payment id missing" }, 400)

      const rpcResponse = await db("rpc/complete_mwiseco_payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          p_order_id: String(order.id ?? ""),
          p_provider_transaction_id: transactionId,
          p_provider_reference: eventId,
        }),
      })
      const rpcText = await rpcResponse.text()
      if (!rpcResponse.ok) {
        console.error("Dvary payment activation RPC failed", rpcResponse.status, rpcText.slice(0, 300))
        return json({ error: "Payment confirmation needs retry" }, 503)
      }
      await recordEvent(eventId, eventType)
      return json({ ok: true, payment_status: "paid" }, 200)
    }

    if (eventType === "payment.failed" || eventType === "payment.expired" || eventType === "payment.cancelled") {
      const failure = String(object?.failure_reason ?? eventType).slice(0, 240)
      const status = eventType === "payment.expired"
        ? "expired"
        : eventType === "payment.cancelled" ? "cancelled" : "failed"
      await write(
        "payment_orders?id=eq." + encodeURIComponent(String(order.id ?? "")) + "&status=in.(created,pending)",
        "PATCH",
        { status, failure_reason: failure },
      )
      await recordEvent(eventId, eventType)
      return json({ ok: true, payment_status: status }, 200)
    }

    await recordEvent(eventId, eventType)
    return json({ ok: true, ignored: true }, 200)
  } catch (error) {
    console.error("Dvary webhook processing error:", error instanceof Error ? error.message : "unknown")
    return json({ error: "Webhook processing failed" }, 500)
  }
})
