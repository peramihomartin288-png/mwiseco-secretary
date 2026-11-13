/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, @typescript-eslint/no-unused-vars, no-unused-vars, prefer-const */
import { useState, useEffect } from 'react'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import DownloadAppButton from '../components/DownloadAppButton'

export default function Login() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [schoolData, setSchoolData] = useState<any>(null)
  const [isFetching, setIsFetching] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const { signIn } = useAuth()

  const SECRETARY_EMAIL = 'mwishowashambasec07@gmail.com'

  useEffect(() => {
    const fetchSettings = async () => {
      const { data, error } = await supabase.from('settings').select('*').limit(1).single()
      if (!error && data) setSchoolData(data)
      setIsFetching(false)
    }
    fetchSettings()
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await signIn(SECRETARY_EMAIL, password)
      window.location.href = '/dashboard'
    } catch (err: any) {
      setError(err.message || 'Nenosiri si sahihi')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#071426] text-white selection:bg-cyan-300/30">
      {/* Ambient background */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-blue-600/20 blur-[120px]" />
        <div className="absolute -bottom-56 right-[-8rem] h-[38rem] w-[38rem] rounded-full bg-cyan-500/10 blur-[130px]" />
        <div className="absolute inset-0 opacity-[0.045]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.45) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.45) 1px, transparent 1px)', backgroundSize: '48px 48px' }} />
      </div>

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1440px] flex-col px-5 py-6 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.07] p-1.5 shadow-lg shadow-black/20">
              <img src="/logo.png" alt="Mwisho wa Shamba school logo" className="h-full w-full object-contain" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-[0.16em] text-white">MWISECO</p>
              <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400">School administration</p>
            </div>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-emerald-300/15 bg-emerald-300/[0.06] px-3 py-2 text-xs font-medium text-emerald-200 sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,.8)]" />
            Mfumo wa usimamizi
          </div>
        </header>

        <section className="grid flex-1 items-center gap-12 py-12 lg:grid-cols-[1.1fr_.9fr] lg:gap-20 lg:py-16">
          {/* Welcome panel */}
          <div className="mx-auto w-full max-w-2xl lg:mx-0">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/[0.07] px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.17em] text-cyan-200">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" /><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4" /></svg>
              Official school portal
            </div>
            <h1 className="max-w-xl text-4xl font-semibold leading-[1.12] tracking-tight text-white sm:text-5xl lg:text-6xl">
              Usimamizi wa shule,
              <span className="mt-2 block bg-gradient-to-r from-cyan-200 via-blue-300 to-indigo-300 bg-clip-text text-transparent">kwa ufanisi na uhakika.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-slate-300 sm:text-lg sm:leading-8">
              Karibu kwenye mfumo rasmi wa Secretary wa Mwisho wa Shamba Secondary School. Ingia kwa usalama ili kuendelea na shughuli za usimamizi wa shule.
            </p>

            <div className="mt-10 grid max-w-xl gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-4 backdrop-blur-sm">
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-blue-400/10 text-blue-200">
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3l8 4v5c0 4.5-3.4 7.5-8 9-4.6-1.5-8-4.5-8-9V7l8-4z" /><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4" /></svg>
                </div>
                <p className="text-sm font-semibold text-white">Ufikiaji salama</p>
                <p className="mt-1 text-xs leading-5 text-slate-400">Taarifa za shule zinalindwa kwa uthibitishaji wa akaunti.</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-4 backdrop-blur-sm">
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-200">
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="4" width="18" height="16" rx="2" /><path strokeLinecap="round" strokeLinejoin="round" d="M8 8h8M8 12h8M8 16h4" /></svg>
                </div>
                <p className="text-sm font-semibold text-white">Sehemu moja ya kazi</p>
                <p className="mt-1 text-xs leading-5 text-slate-400">Fikia huduma muhimu za Secretary kupitia mfumo mmoja.</p>
              </div>
            </div>
          </div>

          {/* Login card */}
          <div className="mx-auto w-full max-w-[480px] lg:ml-auto">
            <div className="relative overflow-hidden rounded-[28px] border border-white/[0.14] bg-[#10243b]/90 p-6 shadow-[0_30px_100px_rgba(0,0,0,.42)] backdrop-blur-2xl sm:p-9">
              <div className="absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/80 to-transparent" />
              <div className="absolute -right-24 -top-24 h-56 w-56 rounded-full bg-blue-500/10 blur-3xl" />
              <div className="relative">
                <div className="mb-8 flex items-center gap-4">
                  <div className="flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.07] p-2 shadow-inner">
                    <img src="/logo.png" alt="Nembo ya shule" className="h-full w-full object-contain" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-200">Secretary portal</p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white">Karibu tena</h2>
                    <p className="mt-1 text-xs text-slate-400">Ingia kwenye akaunti yako</p>
                  </div>
                </div>

                <div className="mb-7 rounded-xl border border-white/[0.08] bg-white/[0.035] px-4 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Taasisi</p>
                  <p className="mt-1 text-sm font-medium text-slate-200">Mwisho wa Shamba Secondary School</p>
                </div>

                <form onSubmit={handleLogin} className="space-y-5">
                  <div>
                    <label htmlFor="secretary-password" className="mb-2 block text-sm font-medium text-slate-200">Nenosiri <span className="text-slate-500">/ Password</span></label>
                    <div className="group relative">
                      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-slate-500 transition-colors group-focus-within:text-cyan-300">
                        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="4" y="10" width="16" height="11" rx="2" /><path strokeLinecap="round" strokeLinejoin="round" d="M8 10V7a4 4 0 118 0v3M12 14v3" /></svg>
                      </div>
                      <input
                        id="secretary-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        autoComplete="current-password"
                        autoFocus
                        placeholder="Weka nenosiri lako"
                        className="w-full rounded-xl border border-white/10 bg-[#08182b]/80 py-4 pl-12 pr-12 text-base text-white outline-none transition-all placeholder:text-slate-600 hover:border-white/20 focus:border-cyan-300/60 focus:bg-[#08182b] focus:ring-4 focus:ring-cyan-300/10"
                      />
                      <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Ficha nenosiri' : 'Onyesha nenosiri'} aria-pressed={showPassword} className="absolute inset-y-0 right-0 flex items-center px-4 text-slate-500 transition-colors hover:text-cyan-200 focus:outline-none focus-visible:text-cyan-200">
                        {showPassword ? (
                          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8" /><path strokeLinecap="round" strokeLinejoin="round" d="M9.9 5.2A10.7 10.7 0 0112 5c4.5 0 8 3 9.5 7a10.5 10.5 0 01-3 4.4M6.2 6.2A10.7 10.7 0 002.5 12c1.3 4 5 7 9.5 7 1.2 0 2.3-.2 3.3-.6" /></svg>
                        ) : (
                          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" /><circle cx="12" cy="12" r="3" /></svg>
                        )}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.08] p-3.5 text-sm text-rose-200">
                      <svg className="mt-0.5 h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9" /><path strokeLinecap="round" d="M12 8v5m0 3h.01" /></svg>
                      <span>{error}</span>
                    </div>
                  )}

                  <button type="submit" disabled={loading} className="group relative flex w-full items-center justify-center gap-3 overflow-hidden rounded-xl bg-gradient-to-r from-blue-600 via-blue-500 to-cyan-500 px-5 py-4 text-sm font-bold tracking-wide text-white shadow-lg shadow-blue-950/40 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-900/50 focus:outline-none focus-visible:ring-4 focus-visible:ring-cyan-200/30 disabled:cursor-not-allowed disabled:opacity-60">
                    <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/15 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
                    <span className="relative flex items-center gap-2">
                      {loading ? <><svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.4 0 0 5.4 0 12h4z" /></svg>Inaingia kwenye mfumo...</> : <>Ingia kwenye mfumo <svg className="h-5 w-5 transition-transform group-hover:translate-x-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m-6-6l6 6-6 6" /></svg></>}
                    </span>
                  </button>
                </form>

                <div className="my-6 flex items-center gap-3">
                  <div className="h-px flex-1 bg-white/[0.08]" />
                  <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-slate-600">Au</span>
                  <div className="h-px flex-1 bg-white/[0.08]" />
                </div>
                <div className="flex justify-center">
                  <DownloadAppButton />
                </div>

                <div className="mt-7 flex items-center justify-center gap-2 text-[11px] text-slate-500">
                  <svg className="h-4 w-4 text-emerald-300/80" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" /><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4" /></svg>
                  Muunganisho salama · Taarifa zako zinalindwa
                </div>
              </div>
            </div>
            <p className="mt-5 text-center text-[11px] leading-5 text-slate-500">Kwa matumizi ya watumishi walioidhinishwa wa shule pekee.</p>
          </div>
        </section>

        <footer className="relative flex flex-col items-center justify-between gap-3 border-t border-white/[0.08] py-5 text-center sm:flex-row sm:text-left">
          <div className="text-xs text-slate-500">
            <span className="font-medium text-slate-300">{schoolData?.school_name || 'Mwisho wa Shamba Secondary School'}</span>
            <span className="mx-2 text-slate-700">·</span>
            © {new Date().getFullYear()} Haki zote zimehifadhiwa
          </div>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
            {schoolData?.contact_phone && <span>{schoolData.contact_phone}</span>}
            {schoolData?.contact_email && <span>{schoolData.contact_email}</span>}
            <span className="text-slate-400">Volunteer Web Developer: Martin Isaya Peramiho</span>
          </div>
        </footer>
      </div>
    </main>
  )
}
