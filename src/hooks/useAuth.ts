import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

export function useAuth() {
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Kagua kama ameingia kwenye localStorage
    const checkAuth = () => {
      const loggedIn = localStorage.getItem('mwiseco_secretary') === 'true'
      setIsLoggedIn(loggedIn)
      setLoading(false)
    }

    checkAuth()
  }, [])

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase
      .from('admin_settings')
      .select('*')
      .eq('email', email)
      .eq('password', password)
      .maybeSingle()

    if (error || !data) {
      throw new Error('Barua pepe au nenosiri si sahihi')
    }

    localStorage.setItem('mwiseco_secretary', 'true')
    localStorage.setItem('mwiseco_email', email)
    setIsLoggedIn(true)
  }

  const signOut = () => {
    localStorage.removeItem('mwiseco_secretary')
    localStorage.removeItem('mwiseco_email')
    setIsLoggedIn(false)
  }

  return { isLoggedIn, loading, signIn, signOut }
}
