import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout'
import './PeramihoAssistance.css'

type AssistantAction = { label: string; url: string }
type ApprovalInfo = { id: string; expires_at: string; operation: string; table: string; summary: string; preview?: Record<string, unknown>[]; proposed?: Record<string, unknown> }
type AgentProcess = { fast?: boolean; plan?: { goal?: string; mode?: string; execution_stage?: string }; toolActivity: string[]; verification: { tool?: string; status?: string; verified?: boolean; model?: string; tools?: string[] }[] }
type ChatMessage = { role: 'user' | 'assistant'; content: string; actions?: AssistantAction[]; fast?: boolean; approval?: ApprovalInfo; process?: AgentProcess }
type HistoryRow = { id: number; role: 'user' | 'assistant'; content: string; created_at: string }
type DataEvent = { id: number; table_name: string; operation: string; created_at: string }
type LiveStep = { id: string; label: string; status: 'running' | 'completed' | 'failed'; detail?: string }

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
  const [liveSteps, setLiveSteps] = useState<LiveStep[]>([])
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [error, setError] = useState('')
  const [newEvents, setNewEvents] = useState<DataEvent[]>([])
  const [lastEventId, setLastEventId] = useState(0)
  const bottomRef = useRef<HTMLDivElement>(null)
  const activeRequestRef = useRef<AbortController | null>(null)

  const request = useCallback(async (payload: Record<string, unknown>) => {
    const token = localStorage.getItem(SESSION_KEY)
    if (!token) throw new Error('Kikao cha Secretary hakipo. Tafadhali ingia tena.')
    const response = await fetch(`${API_URL}/functions/v1/peramiho-assistance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: API_KEY, 'x-mwiseco-admin-session': token },
      body: JSON.stringify(payload),
      cache: 'no-store',
      signal: AbortSignal.timeout(120000),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data?.error || 'Imeshindikana kupata jibu la AI.')
    return data
  }, [])

  const requestWithProgress = useCallback(async (payload: Record<string, unknown>, onProgress: (step: LiveStep) => void, signal: AbortSignal) => {
    const token = localStorage.getItem(SESSION_KEY)
    if (!token) throw new Error('Kikao cha Secretary hakipo. Tafadhali ingia tena.')
    const response = await fetch(`${API_URL}/functions/v1/peramiho-assistance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: API_KEY, 'x-mwiseco-admin-session': token, Accept: 'text/event-stream' },
      body: JSON.stringify({ ...payload, stream: true }), cache: 'no-store', signal,
    })
    if (!response.ok) {
      const raw = await response.text()
      let message = 'Imeshindikana kupata jibu la AI.'
      try { message = JSON.parse(raw)?.error || message } catch { /* default message */ }
      throw new Error(message)
    }
    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.includes('text/event-stream')) {
      const payload: unknown = await response.json().catch(() => null)
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Jibu la Peramiho halijatambulika.')
      const responsePayload = payload as Record<string, unknown>
      if (typeof responsePayload.error === 'string') throw new Error(responsePayload.error)
      onProgress({ id: 'response-json', label: 'Jibu limepokelewa kutoka Peramiho Assistance', status: 'completed' })
      return responsePayload
    }
    if (!response.body) throw new Error('Live progress haipatikani kwenye kivinjari hiki.')
    const reader = response.body.getReader(), decoder = new TextDecoder()
    let buffer = '', finalPayload: Record<string, unknown> | null = null
    const processFrame = (frame: string) => {
      const data = frame.split('\\n')
        .filter(part => part.startsWith('data:'))
        .map(part => part.slice(5).trimStart())
        .join('\\n')
      if (!data) return
      let event: Record<string, unknown>
      try {
        const parsed: unknown = JSON.parse(data)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return
        event = parsed as Record<string, unknown>
      } catch { return }
      if (event.type === 'progress' && typeof event.id === 'string') onProgress({
        id: event.id,
        label: typeof event.label === 'string' ? event.label : 'Inatekeleza ombi',
        status: event.status === 'completed' || event.status === 'failed' ? event.status : 'running',
        detail: typeof event.detail === 'string' ? event.detail : undefined,
      })
      if (event.type === 'final' && event.payload && typeof event.payload === 'object' && !Array.isArray(event.payload)) {
        finalPayload = event.payload as Record<string, unknown>
      }
      if (event.type === 'error' && typeof event.error === 'string') throw new Error(event.error)
    }
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const frames = buffer.split('\\n\\n')
      buffer = frames.pop() ?? ''
      for (const frame of frames) processFrame(frame)
    }
    // The final SSE frame can arrive without a trailing blank line when the stream closes.
    buffer += decoder.decode()
    if (buffer.trim()) processFrame(buffer)
    if (!finalPayload) throw new Error('Muunganisho umeisha kabla jibu la AI halijafika.')
    if (typeof finalPayload.error === 'string') throw new Error(finalPayload.error)
    return finalPayload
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

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadHistory() }, 0)
    return () => window.clearTimeout(timer)
  }, [loadHistory])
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
    const controller = new AbortController()
    activeRequestRef.current = controller
    setSending(true)
    setLiveSteps([])
    try {
      const data = await requestWithProgress({ message }, step => setLiveSteps(current => {
        const index = current.findIndex(item => item.id === step.id)
        return index < 0 ? [...current, step] : current.map((item, itemIndex) => itemIndex === index ? step : item)
      }), controller.signal)
      const assistantReply = typeof data?.reply === 'string' ? data.reply : null
      if (assistantReply === null) throw new Error('Jibu la AI halijatambulika.')
      const approvalPayload = data.approval && typeof data.approval === 'object' && !Array.isArray(data.approval)
        ? data.approval as Record<string, unknown>
        : null
      setMessages(current => [...current, {
        role: 'assistant',
        content: assistantReply,
        actions: Array.isArray(data.actions) ? data.actions as AssistantAction[] : [],
        fast: data.fast === true,
        process: {
          fast: data.fast === true,
          plan: data.agent_plan && typeof data.agent_plan === 'object' ? data.agent_plan : undefined,
          toolActivity: Array.isArray(data.tool_activity) ? data.tool_activity.filter((value: unknown): value is string => typeof value === 'string') : [],
          verification: Array.isArray(data.tool_verification) ? data.tool_verification : [],
        },
        approval: approvalPayload && typeof approvalPayload.id === 'string' ? approvalPayload as unknown as ApprovalInfo : undefined,
      }])
    } catch (err) {
      if (controller.signal.aborted) {
        setError('Umeisimamisha Peramiho Assistance. Hakuna jibu lililorejeshwa.')
      } else {
        setError(err instanceof Error ? err.message : 'Hitilafu imetokea. Jaribu tena.')
      }
    } finally {
      if (activeRequestRef.current === controller) activeRequestRef.current = null
      setSending(false)
      setLiveSteps([])
    }
  }

  const stopGeneration = () => {
    activeRequestRef.current?.abort()
  }

  const confirmApproval = async (approval: ApprovalInfo, messageIndex: number) => {
    if (sending) return
    setSending(true)
    setError('')
    try {
      const data = await request({ action: 'approve', approval_id: approval.id })
      const result = typeof data?.reply === 'string' ? data.reply : 'Ombi limepokelewa.'
      setMessages(current => current.map((message, index) =>
        index === messageIndex ? { ...message, content: result, approval: undefined } : message
      ))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Uthibitisho haukukamilika. Jaribu tena.')
    } finally {
      setSending(false)
    }
  }

  const cancelApproval = async (approval: ApprovalInfo, messageIndex: number) => {
    if (sending) return
    setSending(true)
    setError('')
    try {
      const data = await request({ action: 'cancel', approval_id: approval.id })
      const result = typeof data?.reply === 'string' ? data.reply : 'Ombi limesitishwa.'
      setMessages(current => current.map((message, index) =>
        index === messageIndex ? { ...message, content: result, approval: undefined } : message
      ))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ombi halikuweza kusitishwa.')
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
      <div className="pa-shell mx-auto flex max-w-5xl flex-col gap-5 pb-8">
        <section className="pa-hero overflow-hidden rounded-3xl p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="pa-kicker inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-semibold">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> MSAIDIZI WAKO WA KIDIJITALI
              </span>
              <h1 className="pa-title mt-4 text-2xl font-bold sm:text-3xl">Peramiho Assistance</h1>
              <p className="pa-subtitle mt-2 max-w-2xl text-sm leading-6">
                Msaidizi wako mahiri wa Secretary — uliza kwa lugha ya kawaida, pata majibu na simamia taarifa kwa urahisi.
              </p>
            </div>
            <div className="pa-presence rounded-2xl px-4 py-3 text-sm">
              <div className="flex items-center gap-3">
                <div className="pa-brand-mark flex h-11 w-11 items-center justify-center rounded-xl text-xl font-bold">✦</div>
                <div>
                  <p className="font-semibold text-white">Peramiho Assistance</p>
                  <p className="mt-1 flex items-center gap-2 text-xs text-emerald-200"><span className="h-2 w-2 rounded-full bg-emerald-400"/> Tayari kukusaidia</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {newEvents.length > 0 && (
          <section className="pa-events rounded-2xl p-4 text-sm">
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

        <section className="pa-chat flex min-h-[500px] flex-col overflow-hidden rounded-2xl shadow-sm">
          <div className="pa-chat-head flex items-center justify-between px-5 py-4">
            <div>
              <div className="flex items-center gap-3">
                <div className="pa-chat-avatar flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-bold">✦</div>
                <div>
                  <h2 className="pa-chat-heading font-bold">Peramiho Assistance</h2>
                  <p className="pa-chat-caption mt-1 flex items-center gap-2 text-xs"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/> Msaidizi wako yuko tayari</p>
                </div>
              </div>
            </div>
            <button type="button" onClick={clearLocalView} className="pa-clear rounded-lg px-3 py-2 text-xs font-semibold">
              Ficha mazungumzo
            </button>
          </div>

          <div className="pa-thread flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
            {loadingHistory && <p className="text-center text-sm text-slate-400">Inapakia historia...</p>}
            {messages.length === 0 && !loadingHistory && (
              <div className="pa-empty mx-auto max-w-xl py-8 text-center">
                <div className="pa-empty-icon mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-2xl">✦</div>
                <h3 className="pa-empty-title mt-4 text-lg font-bold">Karibu! Mimi ni Peramiho Assistance.</h3>
                <p className="pa-empty-copy mt-2 text-sm">Uliza swali au niambie ukurasa unaotaka kufungua.</p>
                <div className="mt-6 flex flex-col gap-2 text-left">
                  {starters.map(item => (
                    <button key={item} type="button" onClick={() => void sendMessage(undefined, item)} className="pa-starter rounded-xl px-4 py-3 text-sm text-left transition">
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((item, index) => (
              <div key={index} className={`pa-message-row flex ${item.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`pa-bubble max-w-[92%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 sm:max-w-[82%] ${item.role === 'user' ? 'pa-bubble-user' : 'pa-bubble-assistant'}`}>
                  <div className="pa-message-meta mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wide">
                    <span>{item.role === 'user' ? 'Secretary' : 'Peramiho Assistance'}</span>
                    
                  </div>
                  {item.content}
                  {item.process && (item.process.plan || item.process.toolActivity.length > 0 || item.process.verification.length > 0) && (
                    <details className="pa-process mt-3 rounded-xl">
                      <summary className="cursor-pointer select-none px-3 py-2 text-xs font-semibold">Tazama mchakato halisi wa kazi</summary>
                      <div className="space-y-3 px-3 pb-3 text-xs">
                        {item.process.plan?.mode && <p><span className="font-semibold">Njia iliyotumika:</span> {item.process.plan.mode}</p>}
                        {item.process.plan?.execution_stage && <p><span className="font-semibold">Hatua ya utekelezaji:</span> {item.process.plan.execution_stage}</p>}
                        {item.process.plan?.goal && <p className="break-words"><span className="font-semibold">Lengo lililotambuliwa:</span> {item.process.plan.goal}</p>}
                        {item.process.toolActivity.length > 0 && <div><p className="mb-1 font-semibold">Vitendo vilivyoripotiwa na backend:</p><ul className="list-disc space-y-1 pl-5">{item.process.toolActivity.map((activity, i) => <li key={i} className="break-all">{activity}</li>)}</ul></div>}
                        {item.process.verification.length > 0 && <div><p className="mb-1 font-semibold">Uhakiki wa zana:</p><ul className="space-y-1">{item.process.verification.map((entry, i) => <li key={i} className="flex flex-wrap items-center gap-2"><span className="break-all">{entry.tool ?? 'tool'}</span><span className="rounded-full bg-white/70 px-2 py-0.5">{entry.status ?? 'status unknown'}</span>{entry.model && <span className="break-all">Model: {entry.model}</span>}</li>)}</ul></div>}
                      </div>
                    </details>
                  )}
                  {item.approval && (
                    <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-slate-900">
                      <p className="font-semibold">
                        {item.approval.operation === 'insert' ? 'Taarifa zitakazoingizwa' : item.approval.operation === 'update' ? 'Mabadiliko yanayosubiri uthibitisho' : 'Taarifa zitakazofutwa'}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">Jedwali: {item.approval.table}</p>
                      <p className="mt-1 text-xs">{item.approval.summary}</p>
                      {(item.approval.preview ?? []).length > 0 && (
                        <>
                          <p className="mt-3 text-xs font-semibold">Taarifa zilizopo kabla ya mabadiliko</p>
                          <dl className="mt-1 space-y-1 text-xs">
                            {(item.approval.preview ?? []).flatMap((row, rowIndex) =>
                              Object.entries(row).map(([key, value]) => (
                                <div key={rowIndex + '-' + key} className="flex flex-wrap gap-2 border-b border-amber-200 py-1">
                                  <dt className="font-semibold">{key}:</dt>
                                  <dd className="break-all">{typeof value === 'object' ? JSON.stringify(value) : String(value ?? '—')}</dd>
                                </div>
                              ))
                            )}
                          </dl>
                        </>
                      )}
                      {item.approval.proposed && Object.keys(item.approval.proposed).length > 0 && (
                        <>
                          <p className="mt-3 text-xs font-semibold">Taarifa zitakazoingizwa au kubadilishwa</p>
                          <dl className="mt-1 space-y-1 text-xs">
                            {Object.entries(item.approval.proposed).map(([key, value]) => (
                              <div key={key} className="flex flex-wrap gap-2 border-b border-amber-200 py-1">
                                <dt className="font-semibold">{key}:</dt>
                                <dd className="break-all">{typeof value === 'object' ? JSON.stringify(value) : String(value ?? '—')}</dd>
                              </div>
                            ))}
                          </dl>
                        </>
                      )}
                      <p className="mt-3 text-[11px] text-slate-600">Ombi linaisha: {new Date(item.approval.expires_at).toLocaleString()}. Hakuna mabadiliko kabla ya uthibitisho wako.</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" disabled={sending} onClick={() => void confirmApproval(item.approval!, index)} className="rounded-lg bg-amber-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Thibitisha mabadiliko</button>
                        <button type="button" disabled={sending} onClick={() => void cancelApproval(item.approval!, index)} className="rounded-lg border border-slate-400 px-3 py-2 text-xs font-semibold disabled:opacity-50">Sitisha ombi</button>
                      </div>
                    </div>
                  )}
                  {item.actions?.map(action => (
                    <Link key={action.url} to={action.url} className="pa-action-link mt-3 flex items-center justify-between gap-3 rounded-xl px-4 py-3 font-semibold">
                      <span>{action.label}</span><span aria-hidden="true">↗</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            {sending && <div className="pa-live-process mx-auto w-full max-w-[92%] rounded-2xl p-4 text-sm sm:max-w-[82%]" role="status" aria-live="polite">
              <div className="flex items-center gap-3"><span className="pa-live-pulse inline-block h-3 w-3 rounded-full" /><div><p className="font-semibold">Peramiho Assistance inafanya kazi</p><p className="pa-live-caption mt-0.5 text-xs">Mchakato halisi unaendelea</p></div></div>
              <ol className="pa-live-steps mt-3 space-y-2">
                {liveSteps.map(step => <li key={step.id} className="flex items-start gap-2.5"><span className={`pa-live-step-icon ${step.status}`}>{step.status === 'completed' ? '✓' : step.status === 'failed' ? '!' : <span className="pa-live-spinner" />}</span><span className="min-w-0 flex-1"><span className={step.status === 'running' ? 'font-semibold' : ''}>{step.label}</span>{step.detail && <span className="pa-live-detail mt-0.5 block break-words text-[11px]">{step.detail}</span>}</span></li>)}
                {liveSteps.length === 0 && <li className="pa-live-caption text-xs">Inasubiri hatua ya kwanza kutoka kwenye seva...</li>}
              </ol>
            </div>}
            {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={sendMessage} className="pa-composer p-3 sm:p-4">
            <div className="flex items-end gap-2">
              <textarea
                value={draft}
                onChange={event => setDraft(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage() } }}
                rows={2}
                maxLength={4000}
                placeholder="Andika swali lako hapa..."
                className="pa-input min-h-[48px] flex-1 resize-y rounded-xl px-4 py-3 text-sm outline-none transition"
              />
              {sending ? (
                <button type="button" onClick={stopGeneration} className="pa-stop rounded-xl px-4 py-3 text-sm font-bold transition" aria-label="Simamisha Peramiho Assistance">
                  <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm bg-current" /> Stop
                </button>
              ) : (
                <button type="submit" disabled={!draft.trim()} className="pa-send rounded-xl px-5 py-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50">Tuma</button>
              )}
            </div>
            <p className="pa-hint mt-2 text-[11px]">Andika kwa lugha ya kawaida. Peramiho Assistance itakuelekeza hatua kwa hatua; bonyeza Stop kusimamisha jibu wakati wowote. Mabadiliko ya taarifa yatahitaji uthibitisho wako.</p>
          </form>
        </section>
      </div>
    </AppLayout>
  )
}
