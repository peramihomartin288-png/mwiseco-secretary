import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
const ADMIN_SESSION_KEY = 'mwiseco_admin_session'

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('MWISECO: VITE_SUPABASE_URL na VITE_SUPABASE_ANON_KEY hazipo kwenye .env.local')
}

/**
 * Requests made while the secretary custom session exists are proxied through
 * the server-side session validator. Public pages without a secretary session
 * continue using the normal Supabase anon client.
 */
const secureFetch: typeof fetch = async (input, init) => {
  const request = new Request(input, init)
  const headers = new Headers(request.headers)
  const token = typeof window !== 'undefined'
    ? window.localStorage.getItem(ADMIN_SESSION_KEY)
    : null

  const targetUrl = new URL(request.url)
  const projectOrigin = new URL(supabaseUrl).origin

  if (token && targetUrl.origin === projectOrigin) {
    if (targetUrl.pathname.startsWith('/rest/v1/')) {
      const restPath = targetUrl.pathname.slice('/rest/v1/'.length)
      const proxyUrl = new URL(
        '/functions/v1/mwiseco-admin-api/rest/v1/' + restPath,
        supabaseUrl,
      )
      proxyUrl.search = targetUrl.search
      // Query parameter is a reliable fallback when custom headers are stripped by a proxy.
      proxyUrl.searchParams.set('__mwiseco_method', request.method.toUpperCase())
      headers.set('x-mwiseco-admin-session', token)
      // Supabase Edge Function gateways reject GET/HEAD on function routes.
      // Tunnel the original REST verb in a header and POST to the function.
      headers.set('x-mwiseco-original-method', request.method.toUpperCase())
      const body = ['GET', 'HEAD'].includes(request.method.toUpperCase()) ? undefined : await request.arrayBuffer()
      return fetch(new Request(proxyUrl.toString(), {
        method: 'POST',
        headers,
        body,
        signal: request.signal,
        redirect: request.redirect,
        cache: 'no-store',
      }))
    }

    if (targetUrl.pathname.startsWith('/functions/v1/')) {
      headers.set('x-mwiseco-admin-session', token)
    }
  }

  return fetch(new Request(request, { headers }))
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: secureFetch },
})
