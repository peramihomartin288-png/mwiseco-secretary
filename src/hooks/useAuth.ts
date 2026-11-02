import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

const SESSION_TIMEOUT_MS = 5 * 60 * 1000 // Dakika 5 kwa milliseconds

export function useAuth() {
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const checkAuth = () => {
      const loggedIn = localStorage.getItem('mwiseco_secretary') === 'true'
      const lastActive = localStorage.getItem('mwiseco_last_active')
      
      if (loggedIn && lastActive) {
        const now = new Date().getTime()
        const timePassed = now - parseInt(lastActive, 10)
        
        // Kama muda umepita dakika 5, toa mtumiaji
        if (timePassed > SESSION_TIMEOUT_MS) {
          localStorage.removeItem('mwiseco_secretary')
          localStorage.removeItem('mwiseco_email')
          localStorage.removeItem('mwiseco_last_active')
          setIsLoggedIn(false)
        } else {
          setIsLoggedIn(true)
        }
      } else {
        setIsLoggedIn(false)
      }
      setLoading(false)
    }

    checkAuth()
  }, [])

  // Sasisha muda wa mwisho wa mtumiaji kuwa active
  const updateActivity = () => {
    if (localStorage.getItem('mwiseco_secretary') === 'true') {
      localStorage.setItem('mwiseco_last_active', new Date().getTime().toString())
    }
  }

  // Weka event listeners kwa ajili ya kufuatilia activity
  useEffect(() => {
    if (isLoggedIn) {
      // Sasisha muda kila mtumiaji anapofanya kitu
      window.addEventListener('mousemove', updateActivity)
      window.addEventListener('keydown', updateActivity)
      window.addEventListener('click', updateActivity)
      window.addEventListener('scroll', updateActivity)
      
      // Angalia kila sekunde kama muda umepita
      const interval = setInterval(() => {
        const lastActive = localStorage.getItem('mwiseco_last_active')
        if (lastActive) {
          const now = new Date().getTime()
          const timePassed = now - parseInt(lastActive, 10)
          if (timePassed > SESSION_TIMEOUT_MS) {
            localStorage.removeItem('mwiseco_secretary')
            localStorage.removeItem('mwiseco_email')
            localStorage.removeItem('mwiseco_last_active')
            setIsLoggedIn(false)
          }
        }
      }, 1000)

      return () => {
        window.removeEventListener('mousemove', updateActivity)
        window.removeEventListener('keydown', updateActivity)
        window.removeEventListener('click', updateActivity)
        window.removeEventListener('scroll', updateActivity)
        clearInterval(interval)
      }
    }
  }, [isLoggedIn])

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
    localStorage.setItem('mwiseco_last_active', new Date().getTime().toString())
    setIsLoggedIn(true)
  }

  const signOut = () => {
    localStorage.removeItem('mwiseco_secretary')
    localStorage.removeItem('mwiseco_email')
    localStorage.removeItem('mwiseco_last_active')
    setIsLoggedIn(false)
  }

  return { isLoggedIn, loading, signIn, signOut }
}
