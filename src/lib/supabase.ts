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

/**
 * Public reads use the normal Supabase Data API and are filtered by the
 * existing RLS SELECT policies. Writes and non-public resources still pass
 * through the Secretary session validator.
 *
 * annual_results, messages, admin_settings and the custom-session tables are
 * intentionally NOT public-read resources.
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
      const resource = restPath.split('/')[0]
      const method = request.method.toUpperCase()
      const isRead = method === 'GET' || method === 'HEAD'
      const canReadDirectly = isRead && PUBLIC_READ_TABLES.has(resource)

      // Do not route ordinary public SELECT queries through the Edge Function:
      // its POST tunnel was causing the dashboard's read requests to fail.
      // Supabase still enforces RLS on these direct anon-key reads.
      if (!canReadDirectly) {
        const proxyUrl = new URL(
          '/functions/v1/mwiseco-admin-api/rest/v1/' + restPath,
          supabaseUrl,
        )
        proxyUrl.search = targetUrl.search
        proxyUrl.searchParams.set('__mwiseco_method', method)
        headers.set('x-mwiseco-admin-session', token)
        headers.set('x-mwiseco-original-method', method)
        const body = ['GET', 'HEAD'].includes(method) ? undefined : await request.arrayBuffer()
        return fetch(new Request(proxyUrl.toString(), {
          method: 'POST',
          headers,
          body,
          signal: request.signal,
          redirect: request.redirect,
          cache: 'no-store',
        }))
      }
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
