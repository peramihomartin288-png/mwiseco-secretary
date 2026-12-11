import { useState, useEffect, useCallback } from 'react'

const SESSION_KEY = 'mwiseco_admin_session'
const AWAY_SINCE_KEY = 'mwiseco_away_since'
const AWAY_TIMEOUT_MS = 15 * 60 * 1000
const API_URL = import.meta.env.VITE_SUPABASE_URL
const API_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

async function authRequest(body: Record<string, unknown>) {
  const response = await fetch(`${API_URL}/functions/v1/mwiseco-admin-api`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: API_KEY,
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  })

  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result?.error || 'Imeshindikana kuthibitisha akaunti')
  return result
}

function clearLegacySession() {
  localStorage.removeItem('mwiseco_secretary')
  localStorage.removeItem('mwiseco_email')
  localStorage.removeItem('mwiseco_last_active')
}

export function useAuth() {
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [hasActiveSubscription, setHasActiveSubscription] = useState(false)
  const [loading, setLoading] = useState(true)

  const endSession = useCallback(async () => {
    const token = localStorage.getItem(SESSION_KEY)
    try {
      if (token) await authRequest({ action: 'logout', token })
    } catch {
      // Clear local state even if the network is unavailable.
    } finally {
      localStorage.removeItem(SESSION_KEY)
      localStorage.removeItem(AWAY_SINCE_KEY)
      clearLegacySession()
      setIsLoggedIn(false)
    }
  }, [])

  useEffect(() => {
    let active = true

    const checkAuth = async () => {
      clearLegacySession()
      const token = localStorage.getItem(SESSION_KEY)
      if (!token) {
        if (active) {
          setIsLoggedIn(false)
          setLoading(false)
        }
        return
      }

      const awaySince = Number(localStorage.getItem(AWAY_SINCE_KEY) || 0)
      if (awaySince && Date.now() - awaySince >= AWAY_TIMEOUT_MS) {
        localStorage.removeItem(SESSION_KEY)
        localStorage.removeItem(AWAY_SINCE_KEY)
        if (active) {
          setIsLoggedIn(false)
          setLoading(false)
        }
        return
      }

      try {
        await authRequest({ action: 'verify', token })
        const billing = await authRequest({ action: 'billing_status', token }).catch(() => ({ active: false }))
        if (active) setHasActiveSubscription(billing.active === true)
        if (awaySince) localStorage.removeItem(AWAY_SINCE_KEY)
        if (active) setIsLoggedIn(true)
      } catch {
        localStorage.removeItem(SESSION_KEY)
        localStorage.removeItem(AWAY_SINCE_KEY)
        if (active) { setIsLoggedIn(false); setHasActiveSubscription(false) }
      } finally {
        if (active) setLoading(false)
      }
    }

    void checkAuth()
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!isLoggedIn) return

    const verifySession = async () => {
      const token = localStorage.getItem(SESSION_KEY)
      if (!token) {
        setIsLoggedIn(false)
        return
      }
      try {
        await authRequest({ action: 'verify', token })
        const billing = await authRequest({ action: 'billing_status', token }).catch(() => ({ active: false }))
        setHasActiveSubscription(billing.active === true)
      } catch {
        localStorage.removeItem(SESSION_KEY)
        localStorage.removeItem(AWAY_SINCE_KEY)
        setIsLoggedIn(false)
        setHasActiveSubscription(false)
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (!localStorage.getItem(AWAY_SINCE_KEY)) {
          localStorage.setItem(AWAY_SINCE_KEY, String(Date.now()))
        }
        return
      }

      const awaySince = Number(localStorage.getItem(AWAY_SINCE_KEY) || 0)
      if (awaySince && Date.now() - awaySince >= AWAY_TIMEOUT_MS) {
        void endSession()
        return
      }

      localStorage.removeItem(AWAY_SINCE_KEY)
      void verifySession()
    }

    const handlePageHide = () => {
      if (!localStorage.getItem(AWAY_SINCE_KEY)) {
        localStorage.setItem(AWAY_SINCE_KEY, String(Date.now()))
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', handlePageHide)

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void verifySession()
    }, 30_000)

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', handlePageHide)
    }
  }, [isLoggedIn, endSession])

  const signIn = async (email: string, password: string) => {
    const result = await authRequest({ action: 'login', email, password })
    if (!result?.token) throw new Error('Seva haikuanzisha kikao salama')
    localStorage.setItem(SESSION_KEY, result.token)
    localStorage.removeItem(AWAY_SINCE_KEY)
    clearLegacySession()
    localStorage.setItem('mwiseco_last_active', String(Date.now()))
    const billing = await authRequest({ action: 'billing_status', token: result.token }).catch(() => ({ active: false }))
    setHasActiveSubscription(billing.active === true)
    setIsLoggedIn(true)
  }

  const signOut = async () => {
    await endSession()
  }

  return { isLoggedIn, hasActiveSubscription, loading, signIn, signOut }
}
