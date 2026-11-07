import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout'

type AssistantAction = { label: string; url: string }
type ChatMessage = { role: 'user' | 'assistant'; content: string; actions?: AssistantAction[]; fast?: boolean }
type HistoryRow = { id: number; role: 'user' | 'assistant'; content: string; created_at: string }
type DataEvent = { id: number; table_name: string; operation: string; created_at: string }

const API_URL = import.meta.env.VITE_SUPABASE_URL as string
const API_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string
const SESSION_KEY = 'mwiseco_admin_session'

const starters = [
  'Nataka kwenda kwenye sehemu ya report.',
  'Nataka kupakia matokeo ya Kidato cha Kwanza mwaka 2026 kupitia Excel.',
  'Nieleze tofauti kati ya Supabase na GitHub.',
]

export default function PeramihoAssistance() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [error, setError] = useState('')
  const [newEvents, setNewEvents] = useState<DataEvent[]>([])
  const [lastEventId, setLastEventId] = useState(0)
  const bottomRef = useRef<HTMLDivElement>(null)

  const request = useCallback(async (payload: Record<string, unknown>) => {
    const token = localStorage.getItem(SESSION_KEY)
    if (!token) throw new Error('Kikao cha Secretary hakipo. Tafadhali ingia tena.')
    const response = await fetch(`${API_URL}/functions/v1/peramiho-assistance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: API_KEY, 'x-mwiseco-admin-session': token },
      body: JSON.stringify(payload),
      cache: 'no-store',
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data?.error || 'Imeshindikana kupata jibu la AI.')
    return data
  }, [])

  const loadHistory = useCallback(async () => {
    try {
      const data = await request({ action: 'history' })
      const rows = Array.isArray(data.messages) ? data.messages as HistoryRow[] : []
      setMessages(rows.map(row => ({ role: row.role, content: row.role === "assistant" ? row.content.replaceAll("**", "") : row.content })))
      const events = Array.isArray(data.events) ? data.events as DataEvent[] : []
      if (events.length) setLastEventId(Math.max(...events.map(item => item.id)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kupakia historia.')
    } finally {
      setLoadingHistory(false)
    }
  }, [request])

  const checkNewEvents = useCallback(async () => {
    try {
      const data = await request({ action: 'history' })
      const events = Array.isArray(data.events) ? data.events as DataEvent[] : []
      const unseen = events.filter(item => item.id > lastEventId)
      if (unseen.length) {
        setNewEvents(current => [...unseen, ...current].slice(0, 8))
        setLastEventId(Math.max(...events.map(item => item.id)))
      }
    } catch {
      // A temporary notification refresh failure should not interrupt chat.
    }
  }, [lastEventId, request])

  useEffect(() => { void loadHistory() }, [loadHistory])
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, sending])
  useEffect(() => {
    const timer = window.setInterval(() => { void checkNewEvents() }, 45000)
    return () => window.clearInterval(timer)
  }, [checkNewEvents])

  const sendMessage = async (event?: FormEvent, suggested?: string) => {
    event?.preventDefault()
    const message = (suggested ?? draft).trim()
    if (!message || sending) return
    setDraft('')
    setError('')
    setMessages(current => [...current, { role: 'user', content: message }])
    setSending(true)
    try {
      const data = await request({ message })
      if (typeof data?.reply !== 'string') throw new Error('Jibu la AI halijatambulika.')
      setMessages(current => [...current, {
        role: 'assistant',
        content: data.reply,
        actions: Array.isArray(data.actions) ? data.actions as AssistantAction[] : [],
        fast: data.fast === true,
      }])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hitilafu imetokea. Jaribu tena.')
    } finally {
      setSending(false)
    }
  }

  const clearLocalView = () => {
    setMessages([])
    setError('')
  }

  return (
    <AppLayout>
      <div className="mx-auto flex max-w-5xl flex-col gap-5 pb-8">
        <section className="overflow-hidden rounded-3xl bg-slate-950 p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1 text-[11px] font-semibold text-emerald-200">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> AI SECRETARY INTELLIGENCE
              </span>
              <h1 className="mt-4 text-2xl font-bold sm:text-3xl">Peramiho Assistance</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
                Msaidizi wa Secretary anayeelewa mfumo, Supabase, GitHub, matokeo, ripoti na maswali ya kawaida.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm">
              <p className="font-semibold text-emerald-200">AI Multi-Model</p>
              <p className="mt-1 text-xs text-slate-400">OpenRouter · Gemini · Groq · Together · Cloudflare</p>
            </div>
          </div>
        </section>

        {newEvents.length > 0 && (
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
            <div className="flex items-center justify-between gap-3">
              <p className="font-bold">Taarifa mpya zimeonekana Supabase</p>
              <button type="button" onClick={() => setNewEvents([])} className="text-xs font-semibold underline">Funga</button>
            </div>
            <ul className="mt-2 space-y-1">
              {newEvents.slice(0, 5).map(item => (
                <li key={item.id}>• {item.table_name}: {item.operation.toLowerCase()} · {new Date(item.created_at).toLocaleString()}</li>
              ))}
            </ul>
          </section>
        )}

        <section className="flex min-h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-bold text-slate-900">Mazungumzo</h2>
              <p className="mt-1 text-xs text-slate-500">Historia inahifadhiwa kwa kikao chako cha Secretary.</p>
            </div>
            <button type="button" onClick={clearLocalView} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
              Ficha mazungumzo
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
            {loadingHistory && <p className="text-center text-sm text-slate-400">Inapakia historia...</p>}
            {messages.length === 0 && !loadingHistory && (
              <div className="mx-auto max-w-xl py-8 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-2xl">✦</div>
                <h3 className="mt-4 text-lg font-bold text-slate-900">Karibu! Mimi ni Peramiho Assistance.</h3>
                <p className="mt-2 text-sm text-slate-500">Uliza swali au niambie ukurasa unaotaka kufungua.</p>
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
                <div className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 sm:max-w-[82%] ${item.role === 'user' ? 'bg-blue-700 text-white' : 'border border-slate-200 bg-slate-50 text-slate-800'}`}>
                  <div className="mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wide opacity-60">
                    <span>{item.role === 'user' ? 'Secretary' : 'Peramiho Assistance'}</span>
                    {item.fast && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">Fast response</span>}
                  </div>
                  {item.content}
                  {item.actions?.map(action => (
                    <Link key={action.url} to={action.url} className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 font-semibold text-blue-800 hover:bg-blue-100">
                      <span>{action.label}</span><span aria-hidden="true">↗</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            {sending && <div className="text-sm text-slate-500">Peramiho Assistance inaandika...</div>}
            {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
            <div ref={bottomRef} />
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
            <p className="mt-2 text-[11px] text-slate-400">Maswali ya kawaida hujibiwa bila kusoma database. Kwa mabadiliko ya taarifa, update/delete huhitaji uthibitisho wako wa wazi.</p>
          </form>
        </section>
      </div>
    </AppLayout>
  )
}
