import { useState } from 'react'
import type { FormEvent } from 'react'
import AppLayout from '../components/layout/AppLayout'

type ChatMessage = { role: 'user' | 'assistant'; content: string }

const API_URL = import.meta.env.VITE_SUPABASE_URL as string
const API_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string
const SESSION_KEY = 'mwiseco_admin_session'

const starters = [
  'Nieleze jinsi Supabase na GitHub vinavyoshirikiana.',
  'Nisaidie kuelewa tatizo la Edge Function.',
  'Nipe hatua za kuchunguza usalama wa database.',
]

export default function PeramihoAssistance() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const sendMessage = async (event?: FormEvent, suggested?: string) => {
    event?.preventDefault()
    const message = (suggested ?? draft).trim()
    if (!message || sending) return

    const token = localStorage.getItem(SESSION_KEY)
    if (!token) {
      setError('Kikao cha Secretary hakipo. Tafadhali ingia tena.')
      return
    }

    setDraft('')
    setError('')
    setMessages(current => [...current, { role: 'user', content: message }])
    setSending(true)

    try {
      const response = await fetch(`${API_URL}/functions/v1/peramiho-assistance`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: API_KEY,
          'x-mwiseco-admin-session': token,
        },
        body: JSON.stringify({ message }),
        cache: 'no-store',
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data?.error || 'Imeshindikana kupata jibu la AI.')
      if (typeof data?.reply !== 'string') throw new Error('Jibu la AI halijatambulika.')
      setMessages(current => [...current, { role: 'assistant', content: data.reply }])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hitilafu imetokea. Jaribu tena.')
    } finally {
      setSending(false)
    }
  }

  return (
    <AppLayout>
      <div className="mx-auto flex max-w-5xl flex-col gap-5 pb-8">
        <section className="overflow-hidden rounded-3xl bg-slate-950 p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1 text-[11px] font-semibold text-emerald-200">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> AI ASSISTANT
              </span>
              <h1 className="mt-4 text-2xl font-bold sm:text-3xl">Peramiho Assistance</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
                Msaidizi wa kiufundi wa Secretary kwa maswali kuhusu Supabase, GitHub na mfumo wa shule.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm">
              <p className="font-semibold text-emerald-200">GLM-4.7-Flash</p>
              <p className="mt-1 text-xs text-slate-400">Cloudflare Workers AI</p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Toleo la kwanza la mazungumzo</p>
          <p className="mt-1 leading-6">
            Kwa sasa AI inajibu maswali ya kiufundi. Bado haijaunganishwa na zana za kusoma moja kwa moja Supabase au GitHub, na haiwezi kufanya mabadiliko. Usitume nywila, API tokens au taarifa binafsi za wanafunzi.
          </p>
        </section>

        <section className="flex min-h-[430px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-bold text-slate-900">Mazungumzo</h2>
              <p className="mt-1 text-xs text-slate-500">Majibu kwa Kiswahili au Kiingereza</p>
            </div>
            <button type="button" onClick={() => { setMessages([]); setError('') }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
              Futa mazungumzo
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
            {messages.length === 0 && (
              <div className="mx-auto max-w-xl py-8 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-2xl">✦</div>
                <h3 className="mt-4 text-lg font-bold text-slate-900">Karibu! Mimi ni Peramiho Assistance.</h3>
                <p className="mt-2 text-sm text-slate-500">Una swali gani kuhusu mfumo wa Secretary?</p>
                <div className="mt-6 flex flex-col gap-2 text-left">
                  {starters.map(item => (
                    <button key={item} type="button" onClick={() => void sendMessage(undefined, item)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700 transition hover:border-blue-300 hover:bg-blue-50">
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((item, index) => (
              <div key={index} className={`flex ${item.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 sm:max-w-[80%] ${item.role === 'user' ? 'bg-blue-700 text-white' : 'border border-slate-200 bg-slate-50 text-slate-800'}`}>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wide opacity-60">{item.role === 'user' ? 'Secretary' : 'Peramiho Assistance'}</p>
                  {item.content}
                </div>
              </div>
            ))}
            {sending && <div className="text-sm text-slate-500">Peramiho Assistance inaandika...</div>}
            {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
          </div>

          <form onSubmit={sendMessage} className="border-t border-slate-100 p-3 sm:p-4">
            <div className="flex items-end gap-2">
              <textarea
                value={draft}
                onChange={event => setDraft(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage() } }}
                rows={2}
                maxLength={4000}
                placeholder="Andika swali lako hapa..."
                className="min-h-[48px] flex-1 resize-y rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              />
              <button type="submit" disabled={sending || !draft.trim()} className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                {sending ? '...' : 'Tuma'}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">Usitume taarifa za siri. Mazungumzo haya yanahifadhiwa kwenye ukurasa huu pekee wakati wa matumizi.</p>
          </form>
        </section>
      </div>
    </AppLayout>
  )
}
