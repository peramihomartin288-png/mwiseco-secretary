import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
const ADMIN_SESSION_KEY = 'mwiseco_admin_session'

// Tables whose current Supabase RLS policies explicitly allow public SELECT.
// Keep private/admin-only tables out of this list.
const PUBLIC_READ_TABLES = new Set([
  'announcements',
  'events',
  'exam_centres',
  'forms',
  'library',
  'profiles',
  'report_info',
  'results_necta',
  'results_school',
  'settings',
  'subjects',
  'terminal_results',
])

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('MWISECO: VITE_SUPABASE_URL na VITE_SUPABASE_ANON_KEY hazipo kwenye .env.local')
}

function sessionError(message: string, code: string, status = 401) {
  return new Response(JSON.stringify({
    message,
    details: 'Ombi halikutumwa kwenye database. Ingia tena kwenye mfumo wa Secretary.',
    hint: 'Thibitisha kikao cha Katibu kisha ujaribu tena.',
    code,
  }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

/**
 * Public reads use the normal Supabase Data API and are filtered by RLS.
 * All writes and non-public resources MUST pass through the Secretary-session
 * validator and the server-side service-role proxy. Never fall back to anon
 * INSERT/UPDATE/DELETE when the browser has no Secretary session.
 */
const secureFetch: typeof fetch = async (input, init) => {
  const request = new Request(input, init)
  const headers = new Headers(request.headers)
  const token = typeof window !== 'undefined'
    ? window.localStorage.getItem(ADMIN_SESSION_KEY)
    : null

  const targetUrl = new URL(request.url)
  const projectOrigin = new URL(supabaseUrl).origin

  if (targetUrl.origin === projectOrigin && targetUrl.pathname.startsWith('/rest/v1/')) {
    const restPath = targetUrl.pathname.slice('/rest/v1/'.length)
    const resource = restPath.split('/')[0]
    const method = request.method.toUpperCase()
    const isRead = method === 'GET' || method === 'HEAD'
    const canReadDirectly = isRead && PUBLIC_READ_TABLES.has(resource)
    // This single RPC is callable with the public key because it validates a
    // short-lived random Secretary session token before any database write.
    const allowedSecretaryImportRpcs = new Set([
      '/rest/v1/rpc/secretary_import_school_results',
      '/rest/v1/rpc/secretary_import_school_results_v2',
    ])
    const canCallSecretaryImportDirectly =
      allowedSecretaryImportRpcs.has(targetUrl.pathname) && method === 'POST'

    // All other writes and private resources remain behind the authenticated admin proxy.
    if (!canReadDirectly && !canCallSecretaryImportDirectly) {
      if (!token) {
        return sessionError(
          'Kikao cha Katibu hakipo au kimeisha. Ingia tena kabla ya kuhifadhi matokeo.',
          'MWISECO_SESSION_REQUIRED',
        )
      }

      const proxyUrl = new URL(
        '/functions/v1/mwiseco-admin-api/rest/v1/' + restPath,
        supabaseUrl,
      )
      proxyUrl.search = targetUrl.search
      proxyUrl.searchParams.set('__mwiseco_method', method)
      headers.set('x-mwiseco-admin-session', token)
      headers.set('x-mwiseco-original-method', method)
      // Carry the REST resource explicitly because some Edge routing layers
      // normalize req.url to the function root and strip the path suffix.
      headers.set('x-mwiseco-rest-path', restPath)

      // The proxy transport is always POST, but GET/HEAD must carry no body.
      // Strip transport framing inherited from the original request: a stale
      // Content-Length: 0 on the POST wrapper can cause Edge Runtime to reject
      // the request as an invalid body before proxyRest handles the real method.
      headers.delete('content-length')
      headers.delete('transfer-encoding')
      const isBodylessRead = method === 'GET' || method === 'HEAD'
      const bodyBytes = isBodylessRead ? null : await request.arrayBuffer()
      // Supabase Edge rejects a POST transport with Content-Length: 0 before
      // the function handler runs. Send a tiny JSON envelope for proxied reads;
      // proxyRest consumes and discards it because the effective method is GET/HEAD.
      const body = isBodylessRead
        ? new TextEncoder().encode('{}')
        : bodyBytes && bodyBytes.byteLength > 0 ? bodyBytes : undefined
      if (isBodylessRead) headers.set('content-type', 'application/json')
      else if (!body) headers.delete('content-type')
      const proxyRequest = new Request(proxyUrl.toString(), {
        method: 'POST',
        headers,
        ...(body ? { body } : {}),
        signal: request.signal,
        redirect: request.redirect,
        cache: 'no-store',
      })
      const proxyResponse = await fetch(proxyRequest)

      // The Edge Function returns { error } for rejected sessions. Normalize it
      // to PostgREST's error shape so supabase-js never displays undefined fields.
      if (!proxyResponse.ok) {
        const payload = await proxyResponse.clone().json().catch(() => null)
        if (payload?.error && !payload?.message) {
          return new Response(JSON.stringify({
            message: String(payload.error),
            details: '',
            hint: 'Ingia tena kwenye mfumo wa Secretary kisha ujaribu tena.',
            code: 'MWISECO_PROXY_ERROR',
          }), {
            status: proxyResponse.status,
            headers: new Headers(proxyResponse.headers),
          })
        }
      }
      return proxyResponse
    }
  }

  if (token && targetUrl.origin === projectOrigin && targetUrl.pathname.startsWith('/functions/v1/')) {
    headers.set('x-mwiseco-admin-session', token)
  }

  return fetch(new Request(request, { headers }))
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: secureFetch },
})
