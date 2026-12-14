import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import webpush from "npm:web-push@3.6.7"

const URL = Deno.env.get("SUPABASE_URL") ?? ""
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const VAPID_SUBJECT = (Deno.env.get("VAPID_SUBJECT") ?? "").replace(/^mailto:\s*</, "mailto:").replace(/>$/, "")
const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC_KEY") ?? ""
const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE_KEY") ?? ""
const SECRETARY_EMAIL = "mwishowashambasec07@gmail.com"
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-mwiseco-admin-session",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
})
const hash = async (value: string) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("")
}
async function db(path: string, init: RequestInit = {}) {
  return fetch(URL + "/rest/v1/" + path, {
    ...init,
    headers: {
      apikey: KEY, Authorization: "Bearer " + KEY,
      ...(init.headers || {}),
    },
  })
}
async function rows(path: string) {
  const response = await db(path)
  if (!response.ok) throw new Error("Database read failed")
  return response.json()
}

async function hasActiveSecretarySubscription(): Promise<boolean> {
  const now = encodeURIComponent(new Date().toISOString())
  const response = await db(
    "payment_subscriptions?select=id&subscriber_type=eq.secretary&subscriber_id=is.null&starts_at=lte." +
    now + "&ends_at=gt." + now + "&order=ends_at.desc&limit=1",
  )
  if (!response.ok) throw new Error("Subscription verification failed")
  const subscriptions = await response.json()
  return Array.isArray(subscriptions) && subscriptions.length > 0
}
type PushDeliveryResult = { configured: boolean; subscriptions: number; sent: number; failed: number; expired: number }

function vapidConfigurationIsValid(): boolean {
  if (!VAPID_SUBJECT || !VAPID_PUBLIC || !VAPID_PRIVATE) return false
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE)
    return true
  } catch {
    return false
  }
}

async function deliverPush(filter: string, payload: Record<string, unknown>): Promise<PushDeliveryResult> {
  if (!vapidConfigurationIsValid()) return { configured: false, subscriptions: 0, sent: 0, failed: 0, expired: 0 }
  let subscriptions: any[]
  try {
    subscriptions = await rows("staff_push_subscriptions?select=id,endpoint,p256dh,auth&" + filter)
  } catch {
    console.error("Push subscription lookup failed")
    return { configured: true, subscriptions: 0, sent: 0, failed: 1, expired: 0 }
  }
  const outcomes = await Promise.all(subscriptions.map(async (item: any) => {
    try {
      await webpush.sendNotification({ endpoint: item.endpoint, keys: { p256dh: item.p256dh, auth: item.auth } }, JSON.stringify(payload))
      return "sent"
    } catch (error) {
      const status = Number((error as { statusCode?: number })?.statusCode ?? 0)
      if (status === 404 || status === 410) {
        try { await db("staff_push_subscriptions?id=eq." + encodeURIComponent(item.id), { method: "DELETE" }) } catch { /* stale endpoint cleanup is best effort */ }
        return "expired"
      }
      console.error("Push delivery failed", status)
      return "failed"
    }
  }))
  return {
    configured: true,
    subscriptions: subscriptions.length,
    sent: outcomes.filter((item: string) => item === "sent").length,
    failed: outcomes.filter((item: string) => item === "failed").length,
    expired: outcomes.filter((item: string) => item === "expired").length,
  }
}

async function push(profileId: string, payload: Record<string, unknown>) {
  return deliverPush("owner_type=eq.teacher&owner_profile_id=eq." + encodeURIComponent(profileId), payload)
}

async function pushSecretary(payload: Record<string, unknown>) {
  return deliverPush("owner_type=eq.secretary&owner_email=eq." + encodeURIComponent(SECRETARY_EMAIL), payload)
}
async function broadcastTeacherInbox(profileId: string, payload: Record<string, unknown>) {
  try {
    const response = await fetch(URL.replace(/\/$/, "") + "/realtime/v1/api/broadcast", {
      method: "POST",
      headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{
          topic: "teacher-inbox:" + profileId,
          event: "chat_update",
          payload,
        }],
      }),
    })
    if (!response.ok) console.error("Teacher inbox realtime broadcast failed", response.status, (await response.text()).slice(0, 250))
  } catch (error) {
    console.error("Teacher inbox realtime broadcast request failed", error)
  }
}

async function notifyTeacher(profileId: string, title: string, message: string, payload: Record<string, unknown>) {
  const notificationResult = await db("staff_notifications", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({
      recipient_type: "teacher", recipient_profile_id: profileId,
      title, message, event_type: "staff_message", payload,
    }),
  })
  if (!notificationResult.ok) {
    console.error("Could not save teacher notification", notificationResult.status, (await notificationResult.text()).slice(0, 250))
  } else {
    await broadcastTeacherInbox(profileId, payload)
  }
  const pushResult = await push(profileId, {
    title,
    body: message,
    url: "/taarifa",
    tag: "staff-message-" + crypto.randomUUID(),
  })
  if (!pushResult.sent) {
    console.warn("Secretary-to-teacher push was not delivered", {
      profileId,
      subscriptions: pushResult.subscriptions,
      sent: pushResult.sent,
      failed: pushResult.failed,
      expired: pushResult.expired,
      configured: pushResult.configured,
    })
  }
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)
  if (!URL || !KEY) return json({ error: "Server credentials are not configured" }, 500)
  try {
    const body = await req.json()
    const action = String(body.action ?? "")
    const token = String(body.token ?? req.headers.get("x-mwiseco-admin-session") ?? "")
    if (!/^[a-f0-9]{64}$/i.test(token)) return json({ error: "Session imeisha. Ingia tena." }, 401)
    const sessionHash = await hash(token)
    const sessionRows = await rows("mwiseco_admin_sessions?select=email,expires_at&token_hash=eq." + sessionHash + "&email=eq." + encodeURIComponent(SECRETARY_EMAIL) + "&expires_at=gt." + encodeURIComponent(new Date().toISOString()) + "&limit=1")
    if (!sessionRows.length) return json({ error: "Session imeisha. Ingia tena." }, 401)
    const now = new Date()
    const renewedUntil = new Date(now.getTime() + 15 * 60 * 1000).toISOString()
    const renewed = await db("mwiseco_admin_sessions?token_hash=eq." + sessionHash + "&email=eq." + encodeURIComponent(SECRETARY_EMAIL) + "&expires_at=gt." + encodeURIComponent(now.toISOString()), {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ last_seen_at: now.toISOString(), expires_at: renewedUntil }),
    })
    if (!renewed.ok) return json({ error: "Session imeisha. Ingia tena." }, 401)
    if (!await hasActiveSecretarySubscription()) {
      return json({ code: "SUBSCRIPTION_REQUIRED", error: "Akaunti ya Secretary inahitaji kifurushi hai. Tafadhali lipia ili kuendelea." }, 402)
    }

    if (action === "staff_push_config") {
      const configured = vapidConfigurationIsValid()
      return json({ configured, publicKey: configured ? VAPID_PUBLIC : "" })
    }
    if (action === "staff_push_test") {
      const result = await pushSecretary({
        title: "MWISECO Secretary",
        body: "Arifa za simu zimeunganishwa kikamilifu kwenye kifaa hiki.",
        url: "/dashboard/staff-communication",
        tag: "mwiseco-secretary-push-test",
      })
      if (!result.configured) return json({ error: "Mipangilio ya VAPID haijakamilika au si sahihi.", ...result }, 503)
      if (result.subscriptions === 0) return json({ error: "Kifaa hiki hakijasajiliwa kupokea arifa.", ...result }, 409)
      if (result.sent === 0) return json({ error: "Arifa ya majaribio haikutumwa. Hakiki VAPID key na subscription.", ...result }, 502)
      return json({ ok: true, ...result })
    }
    if (action === "staff_list_teachers") {
      const credentials = await rows("teacher_credentials?select=profile_id&is_active=eq.true")
      const ids: string[] = [...new Set<string>(credentials.map((row: any) => String(row.profile_id)))]
      if (!ids.length) return json({ teachers: [] })
      const teachers = await rows("profiles?select=id,full_name,role,subject&id=in.(" + ids.map((id: string) => encodeURIComponent(id)).join(",") + ")&order=full_name.asc")
      return json({ teachers })
    }
    if (action === "staff_list_messages") {
      const profileId = String(body.teacherProfileId ?? "")
      if (!/^[0-9a-f-]{36}$/i.test(profileId)) return json({ error: "Chagua mwalimu sahihi." }, 400)
      const messages = await rows("staff_messages?select=id,conversation_id,sender_type,sender_profile_id,sender_email,recipient_type,recipient_profile_id,recipient_email,body,created_at,read_at&conversation_id=eq." + encodeURIComponent(profileId) + "&order=created_at.asc&limit=150")
      return json({ messages })
    }
    if (action === "staff_send_message") {
      const profileId = String(body.teacherProfileId ?? "")
      const message = String(body.message ?? "").trim()
      if (!/^[0-9a-f-]{36}$/i.test(profileId) || !message || message.length > 4000) return json({ error: "Chagua mwalimu na andika ujumbe wa herufi 1 hadi 4000." }, 400)
      const validTeacher = await rows("teacher_credentials?select=profile_id&profile_id=eq." + encodeURIComponent(profileId) + "&is_active=eq.true&limit=1")
      if (!validTeacher.length) return json({ error: "Mwalimu hana akaunti hai." }, 404)
      const inserted = await db("staff_messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({
          conversation_id: profileId, sender_type: "secretary", sender_email: SECRETARY_EMAIL,
          recipient_type: "teacher", recipient_profile_id: profileId, body: message,
        }),
      })
      const result = await inserted.text()
      if (!inserted.ok) return json({ error: "Imeshindikana kutuma ujumbe." }, inserted.status)
      await notifyTeacher(profileId, "Ujumbe mpya kutoka Secretary", message.slice(0, 180), { conversationId: profileId })
      return json({ ok: true, message: result ? JSON.parse(result)[0] : null })
    }
    if (action === "staff_notify_result_request") {
      const profileId = String(body.teacherProfileId ?? "")
      const requestId = String(body.requestId ?? "")
      const requestSubjectId = String(body.requestSubjectId ?? "")
      const title = String(body.title ?? "Ombi jipya la matokeo").slice(0, 160)
      const message = String(body.message ?? "").trim().slice(0, 500)
      if (!/^[0-9a-f-]{36}$/i.test(profileId) || !/^[0-9a-f-]{36}$/i.test(requestId) ||
          !/^[0-9a-f-]{36}$/i.test(requestSubjectId) || !message) {
        return json({ error: "Taarifa za ombi hazijakamilika." }, 400)
      }
      const validTeacher = await rows("teacher_credentials?select=profile_id&profile_id=eq." + encodeURIComponent(profileId) + "&is_active=eq.true&limit=1")
      if (!validTeacher.length) return json({ error: "Mwalimu hana akaunti hai." }, 404)
      await notifyTeacher(profileId, title, message, { requestId, requestSubjectId, type: "result_request" })
      return json({ ok: true })
    }
    if (action === "staff_mark_read") {
      const id = String(body.messageId ?? "")
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Ujumbe haujatambuliwa." }, 400)
      const response = await db("staff_messages?id=eq." + encodeURIComponent(id) + "&recipient_type=eq.secretary&recipient_email=eq." + encodeURIComponent(SECRETARY_EMAIL), {
        method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ read_at: new Date().toISOString() }),
      })
      return response.ok ? json({ ok: true }) : json({ error: "Imeshindikana kusasisha ujumbe." }, 500)
    }
    if (action === "staff_list_notifications") {
      const notifications = await rows("staff_notifications?select=id,title,message,event_type,payload,created_at,read_at&recipient_type=eq.secretary&recipient_email=eq." + encodeURIComponent(SECRETARY_EMAIL) + "&order=created_at.desc&limit=60")
      return json({ notifications })
    }
    if (action === "staff_read_notification") {
      const id = String(body.notificationId ?? "")
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Taarifa haijatambuliwa." }, 400)
      const response = await db("staff_notifications?id=eq." + encodeURIComponent(id) + "&recipient_type=eq.secretary&recipient_email=eq." + encodeURIComponent(SECRETARY_EMAIL), {
        method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ read_at: new Date().toISOString() }),
      })
      return response.ok ? json({ ok: true }) : json({ error: "Imeshindikana kusasisha taarifa." }, 500)
    }
    if (action === "staff_push_subscribe") {
      const sub = body.subscription && typeof body.subscription === "object" ? body.subscription : {}
      const endpoint = String(sub.endpoint ?? "")
      const p256dh = String(sub.keys?.p256dh ?? "")
      const auth = String(sub.keys?.auth ?? "")
      if (!endpoint.startsWith("https://") || endpoint.length > 2048 || !p256dh || !auth) return json({ error: "Push subscription si sahihi." }, 400)
      const response = await db("staff_push_subscriptions?on_conflict=endpoint", {
        method: "POST", headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ owner_type: "secretary", owner_email: SECRETARY_EMAIL, endpoint, p256dh, auth, user_agent: String(body.userAgent ?? "").slice(0,300), updated_at: new Date().toISOString() }),
      })
      return response.ok ? json({ ok: true }) : json({ error: "Imeshindikana kuhifadhi push subscription." }, 500)
    }
    if (action === "staff_push_unsubscribe") {
      const endpoint = String(body.endpoint ?? "")
      if (!endpoint.startsWith("https://") || endpoint.length > 2048) return json({ error: "Endpoint si sahihi." }, 400)
      const response = await db("staff_push_subscriptions?owner_type=eq.secretary&owner_email=eq." + encodeURIComponent(SECRETARY_EMAIL) + "&endpoint=eq." + encodeURIComponent(endpoint), { method: "DELETE" })
      return response.ok ? json({ ok: true }) : json({ error: "Imeshindikana kuzima push." }, 500)
    }
    return json({ error: "Unsupported action" }, 400)
  } catch (error) {
    console.error("Staff communication API error", error instanceof Error ? error.message : "unknown")
    return json({ error: "Huduma haipatikani kwa sasa. Jaribu tena." }, 500)
  }
})
