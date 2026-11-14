import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'

const SESSION_KEY = 'mwiseco_admin_session'
const VAPID_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || ''

type StaffTeacher = {
  id: string
  full_name: string
  subject?: string | null
  role?: string | null
}
type StaffMessage = {
  id: string
  sender_type: string
  recipient_type: string
  body: string
  created_at: string
  read_at?: string | null
}
type StaffNotification = {
  id: string
  title: string
  message: string
  created_at: string
  read_at?: string | null
}

function decodeKey(value: string) {
  const padded = value + '='.repeat((4 - value.length % 4) % 4)
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, char => char.charCodeAt(0))
}

async function callStaff(action: string, extra: Record<string, unknown> = {}) {
  const token = localStorage.getItem(SESSION_KEY) || ''
  const { data, error } = await supabase.functions.invoke('staff-communication', {
    body: { action, token, ...extra },
  })
  if (error) throw new Error(error.message || 'Ombi halikufanikiwa.')
  if (data?.error) throw new Error(data.error)
  return data
}

export default function StaffCommunication() {
  const [teachers, setTeachers] = useState<StaffTeacher[]>([])
  const [selected, setSelected] = useState('')
  const [messages, setMessages] = useState<StaffMessage[]>([])
  const [notifications, setNotifications] = useState<StaffNotification[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pushEnabled, setPushEnabled] = useState(false)

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return
    navigator.serviceWorker.ready
      .then(registration => registration.pushManager.getSubscription())
      .then(subscription => setPushEnabled(Boolean(subscription)))
      .catch(() => setPushEnabled(false))
  }, [])

  const loadTeachers = useCallback(async () => {
    const result = await callStaff('staff_list_teachers')
    const list: StaffTeacher[] = result.teachers || []
    setTeachers(list)
    if (!selected && list.length) setSelected(list[0].id)
  }, [selected])

  const loadMessages = useCallback(async () => {
    if (!selected) {
      setMessages([])
      return
    }
    const result = await callStaff('staff_list_messages', { teacherProfileId: selected })
    setMessages(result.messages || [])
  }, [selected])

  const loadNotifications = useCallback(async () => {
    const result = await callStaff('staff_list_notifications')
    setNotifications(result.notifications || [])
  }, [])

  useEffect(() => {
    loadTeachers().catch(e => setError(e instanceof Error ? e.message : 'Imeshindikana kupakia walimu.'))
    loadNotifications().catch(e => setError(e instanceof Error ? e.message : 'Imeshindikana kupakia taarifa.'))
  }, [loadTeachers, loadNotifications])

  useEffect(() => {
    loadMessages().catch(e => setError(e instanceof Error ? e.message : 'Imeshindikana kupakia ujumbe.'))
    const timer = window.setInterval(() => {
      loadMessages().catch(() => undefined)
      loadNotifications().catch(() => undefined)
    }, 12000)
    return () => window.clearInterval(timer)
  }, [loadMessages, loadNotifications])

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || !draft.trim()) return
    setBusy(true)
    setError('')
    try {
      await callStaff('staff_send_message', { teacherProfileId: selected, message: draft.trim() })
      setDraft('')
      await loadMessages()
      await loadNotifications()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Imeshindikana kutuma ujumbe.')
    } finally {
      setBusy(false)
    }
  }

  async function markRead(item: StaffMessage) {
    try {
      await callStaff('staff_mark_read', { messageId: item.id })
      await loadMessages()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Imeshindikana kusasisha ujumbe.')
    }
  }

  async function readNotification(item: StaffNotification) {
    try {
      await callStaff('staff_read_notification', { notificationId: item.id })
      await loadNotifications()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Imeshindikana kusasisha taarifa.')
    }
  }

  async function enablePush() {
    setBusy(true)
    setError('')
    try {
      if (!VAPID_KEY) throw new Error('Weka VITE_VAPID_PUBLIC_KEY kwenye Cloudflare Pages environment variables.')
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error('Kivinjari hiki hakitumii Push Notifications.')
      }
      if (await Notification.requestPermission() !== 'granted') {
        throw new Error('Ruhusa ya notifications haijatolewa.')
      }
      const registration = await navigator.serviceWorker.ready
      let subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeKey(VAPID_KEY),
        })
      }
      await callStaff('staff_push_subscribe', {
        subscription: subscription.toJSON(),
        userAgent: navigator.userAgent,
      })
      setPushEnabled(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Imeshindikana kuwasha push.')
    } finally {
      setBusy(false)
    }
  }

  async function disablePush() {
    setBusy(true)
    setError('')
    try {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()
      if (subscription) {
        await callStaff('staff_push_unsubscribe', { endpoint: subscription.endpoint })
        await subscription.unsubscribe()
      }
      setPushEnabled(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Imeshindikana kuzima push.')
    } finally {
      setBusy(false)
    }
  }

  const selectedTeacher = teachers.find(teacher => teacher.id === selected)

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="rounded-2xl bg-slate-900 p-6 text-white">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-200">MWISECO Staff Network</p>
          <h1 className="mt-2 text-2xl font-bold">Mawasiliano ya Walimu</h1>
          <p className="mt-1 text-sm text-blue-100">Ujumbe wa moja kwa moja, taarifa na push notifications.</p>
        </header>

        {error ? <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}

        <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 font-bold text-slate-900">Walimu</h2>
            <div className="space-y-2">
              {teachers.map(teacher => (
                <button
                  key={teacher.id}
                  type="button"
                  onClick={() => setSelected(teacher.id)}
                  className="w-full rounded-xl border border-slate-200 p-3 text-left hover:bg-slate-50"
                  aria-pressed={selected === teacher.id}
                >
                  <span className="block font-semibold text-slate-900">{teacher.full_name}</span>
                  <span className="text-xs text-slate-500">{teacher.subject || teacher.role || 'Mwalimu'}</span>
                </button>
              ))}
              {!teachers.length ? <p className="text-sm text-slate-500">Hakuna akaunti hai za walimu.</p> : null}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900">{selectedTeacher?.full_name || 'Chagua mwalimu'}</h2>
                <p className="text-xs text-slate-500">Mazungumzo ya Secretary na Teacher</p>
              </div>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">{messages.length} ujumbe</span>
            </div>

            <div className="max-h-[440px] min-h-[180px] space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-3" aria-live="polite">
              {messages.map(item => (
                <article key={item.id} className="max-w-[88%] rounded-xl border border-slate-200 bg-white p-3">
                  <p className="mb-1 text-xs font-bold text-slate-600">{item.sender_type === 'secretary' ? 'Secretary' : selectedTeacher?.full_name}</p>
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{item.body}</p>
                  <div className="mt-2 flex items-center justify-between gap-3 text-[10px] text-slate-500">
                    <span>{new Date(item.created_at).toLocaleString('sw-TZ')}</span>
                    {item.recipient_type === 'secretary' && !item.read_at ? (
                      <button type="button" onClick={() => markRead(item)} className="font-semibold text-blue-700">Weka imesomwa</button>
                    ) : null}
                  </div>
                </article>
              ))}
              {!messages.length ? <p className="py-12 text-center text-sm text-slate-500">Hakuna mazungumzo bado.</p> : null}
            </div>

            <form onSubmit={sendMessage} className="mt-4 space-y-3">
              <textarea
                value={draft}
                onChange={event => setDraft(event.target.value)}
                maxLength={4000}
                rows={3}
                required
                disabled={!selected}
                placeholder="Andika ujumbe kwa mwalimu..."
                className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:border-blue-500 focus:outline-none"
              />
              <button type="submit" disabled={busy || !selected || !draft.trim()} className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                {busy ? 'Inatuma...' : 'Tuma ujumbe'}
              </button>
            </form>
          </section>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-900">Taarifa za Walimu</h2>
              <p className="text-xs text-slate-500">Ujumbe na taarifa za maendeleo ya kazi.</p>
            </div>
            <button type="button" disabled={busy} onClick={pushEnabled ? disablePush : enablePush} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold">
              {pushEnabled ? 'Zima Push' : 'Washa Push Notifications'}
            </button>
          </div>
          <div className="space-y-2">
            {notifications.map(item => (
              <article key={item.id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 p-3">
                <div>
                  <strong className="text-sm text-slate-900">{item.title}</strong>
                  <p className="text-sm text-slate-600">{item.message}</p>
                  <small className="text-xs text-slate-400">{new Date(item.created_at).toLocaleString('sw-TZ')}</small>
                </div>
                {!item.read_at ? <button type="button" onClick={() => readNotification(item)} className="text-xs font-semibold text-blue-700">Soma</button> : null}
              </article>
            ))}
            {!notifications.length ? <p className="text-sm text-slate-500">Hakuna taarifa mpya.</p> : null}
          </div>
        </section>
      </div>
    </AppLayout>
  )
}
