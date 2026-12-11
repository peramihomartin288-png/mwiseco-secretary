import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import AppLayout from '../components/layout/AppLayout'

type Plan = {
  code: string
  display_name: string
  amount_tzs: number
  duration_months: number
}
type Subscription = {
  plan_code: string
  amount_tzs: number
  starts_at: string
  ends_at: string
}
type PaymentOrder = {
  id: string
  order_reference: string
  plan_code: string
  amount_tzs: number
  currency: string
  status: string
  provider: string
  provider_transaction_id?: string | null
  created_at: string
  paid_at?: string | null
}

type PaymentStatus = {
  active: boolean
  subscription: Subscription | null
  pending_order?: { id: string; order_reference: string } | null
}

const money = (amount: number) => 'TSh ' + Number(amount || 0).toLocaleString('en-TZ')

function formatRemaining(endsAt: string, now: number) {
  const total = Math.max(0, new Date(endsAt).getTime() - now)
  const days = Math.floor(total / 86400000)
  const hours = Math.floor((total % 86400000) / 3600000)
  const minutes = Math.floor((total % 3600000) / 60000)
  const seconds = Math.floor((total % 60000) / 1000)
  return `${days} siku · ${hours} saa · ${minutes} dakika · ${seconds} sekunde`
}

export default function PaymentsPage() {
  const [plans, setPlans] = useState<Plan[]>([])
  const [selectedPlan, setSelectedPlan] = useState('')
  const [phone, setPhone] = useState('')
  const [status, setStatus] = useState<PaymentStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [clock, setClock] = useState(Date.now())
  const [history, setHistory] = useState<PaymentOrder[]>([])
  const [receipt, setReceipt] = useState<PaymentOrder | null>(null)

  const callPayment = useCallback(async (body: Record<string, unknown>) => {
    const token = localStorage.getItem('mwiseco_admin_session') || ''
    const { data, error: invokeError } = await supabase.functions.invoke('mwiseco-payment', {
      body,
      headers: token ? { 'x-mwiseco-admin-session': token } : {},
    })
    if (invokeError) {
      const response = invokeError.context
      let detail = ''
      if (response?.clone) {
        try { detail = (await response.clone().json())?.error || '' } catch {}
      }
      throw new Error(detail || invokeError.message || 'Ombi la malipo halikufanikiwa.')
    }
    if (data?.error) throw new Error(data.error)
    return data
  }, [])

  const refresh = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true)
      setError('')
    }
    try {
      const [planData, statusData, historyData] = await Promise.all([
        callPayment({ action: 'plans', app: 'secretary' }),
        callPayment({ action: 'status' }),
        callPayment({ action: 'history' }),
      ])
      setPlans(planData.plans || [])
      setSelectedPlan(current => current || planData.plans?.[0]?.code || '')
      setStatus(statusData)
      setHistory(historyData.orders || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kupakia taarifa za malipo.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [callPayment])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!status?.pending_order?.id) return
    const timer = window.setInterval(() => { void refresh(true) }, 8000)
    return () => window.clearInterval(timer)
  }, [status?.pending_order?.id, refresh])

  async function startPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setMessage('')
    try {
      const result = await callPayment({ action: 'create_order', plan_code: selectedPlan, payer_phone: phone })
      if (result.checkout_url) {
        window.location.assign(result.checkout_url)
        return
      }
      setMessage(result.message || 'Ombi limetumwa. Fuata maelekezo kwenye checkout ya Dvary Pay.')
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kuanzisha malipo.')
    } finally {
      setSubmitting(false)
    }
  }


  const active = status?.active && status.subscription

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl space-y-5 pb-10">
        <header>
          <p className="text-xs font-bold uppercase tracking-[.16em] text-blue-600">Akaunti na usajili</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">Malipo na Subscription</h1>
          <p className="mt-2 text-sm text-slate-500">Simamia kifurushi cha Mwiseco Secretary.</p>
        </header>

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <p className="text-xs font-semibold text-slate-500">HALI YA SUBSCRIPTION</p>
            <p className="mt-1 text-lg font-extrabold text-slate-900">{loading ? 'Inakagua…' : active ? 'Subscription hai' : 'Subscription haijathibitishwa kuwa hai'}</p>
            {active && <p className="mt-1 text-sm text-slate-500">Inaisha: {new Date(status!.subscription!.ends_at).toLocaleDateString('sw-TZ')}</p>}
            {active && <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-extrabold text-emerald-700">Muda uliobaki: {formatRemaining(status!.subscription!.ends_at, clock)}</p>}
            {active && new Date(status!.subscription!.ends_at).getTime() - clock <= 7 * 86400000 && <p role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-700">Subscription inakaribia kuisha. Fanya upya malipo kabla muda haujaisha.</p>}
            {status?.pending_order && <p role="status" className="mt-3 rounded-xl bg-blue-50 px-3 py-2 text-sm font-bold text-blue-700">Ombi la malipo linasubiri uthibitisho wa Dvary Pay. Hali itajisasisha yenyewe.</p>}
            {!active && !status?.pending_order && <p className="mt-1 text-sm text-slate-500">Chagua kifurushi na lipia ili kuhuisha huduma.</p>}
          </div>
          <button type="button" onClick={() => void refresh()} disabled={loading} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Angalia hali</button>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-extrabold text-slate-900">Chagua kifurushi</h2>
          {loading ? <p className="text-sm text-slate-500">Inapakia vifurushi…</p> : (
            <form onSubmit={startPayment} className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                {plans.map(plan => (
                  <label key={plan.code} className={`block cursor-pointer rounded-2xl border p-4 transition ${selectedPlan === plan.code ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-100' : 'border-slate-200 hover:border-slate-300'}`}>
                    <input type="radio" name="plan" value={plan.code} checked={selectedPlan === plan.code} onChange={() => setSelectedPlan(plan.code)} />
                    <span className="ml-2 font-bold text-slate-800">{plan.duration_months === 12 ? 'Annual' : 'Terminal'}</span>
                    <span className="mt-2 block text-2xl font-black text-slate-950">{money(plan.amount_tzs)}</span>
                    <span className="mt-1 block text-xs text-slate-500">{plan.duration_months} months</span>
                  </label>
                ))}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-2 text-sm font-semibold text-slate-700">
                  Namba yako ya simu ya kulipia
                  <input className="rounded-xl border border-slate-300 px-3 py-3 outline-none focus:border-blue-500" value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" placeholder="Mfano 07XXXXXXXX" required />
                </label>
              </div>
              <button type="submit" disabled={submitting || Boolean(status?.pending_order) || !selectedPlan || !phone.trim()} className="w-full rounded-xl bg-blue-700 px-5 py-3 font-extrabold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                {submitting ? 'Inatuma ombi…' : status?.pending_order ? 'Subiri uthibitisho wa malipo' : 'Endelea kulipa kupitia Dvary Pay'}
              </button>
            </form>
          )}
          {message && <p role="status" className="mt-4 text-sm font-bold text-emerald-700">{message}</p>}
          {error && <p role="alert" className="mt-4 text-sm font-bold text-red-600">{error}</p>}
          <p className="mt-4 text-xs leading-5 text-slate-500">Malipo yataanzishwa kwa simu uliyoingiza. Subscription huongezwa baada ya Dvary Pay kuthibitisha malipo kupitia webhook salama.</p>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Historia ya malipo</h2>
            <p className="mt-1 text-sm text-slate-500">Rekodi za malipo za akaunti hii pekee.</p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">{history.length} rekodi</span>
        </div>
        {loading && <p className="mt-4 text-sm text-slate-500">Inapakia historia…</p>}
        {!loading && history.length === 0 && <p className="mt-4 text-sm text-slate-500">Bado hakuna rekodi za malipo.</p>}
        <div className="mt-4 divide-y divide-slate-100">
          {history.map(order => (
            <article key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-bold text-slate-900">{order.plan_code}</p>
                <p className="mt-1 text-sm text-slate-600">{money(order.amount_tzs)} · {new Date(order.created_at).toLocaleString('sw-TZ')}</p>
                <p className="mt-1 break-all text-xs text-slate-400">Rejea: {order.order_reference}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${order.status === 'paid' ? 'bg-emerald-50 text-emerald-700' : order.status === 'pending' || order.status === 'created' ? 'bg-blue-50 text-blue-700' : 'bg-rose-50 text-rose-700'}`}>
                  {order.status === 'paid' ? 'Imelipwa' : order.status === 'pending' || order.status === 'created' ? 'Inasubiri' : order.status === 'expired' ? 'Muda umeisha' : order.status === 'cancelled' ? 'Imeghairiwa' : 'Imeshindwa'}
                </span>
                {order.status === 'paid' && <button type="button" onClick={() => setReceipt(order)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">Risiti</button>}
              </div>
            </article>
          ))}
        </div>
      </section>

      {receipt && (
        <div role="dialog" aria-modal="true" aria-label="Risiti ya malipo" className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/70 p-4">
          <article className="w-full max-w-md rounded-2xl bg-white p-6 text-slate-900 shadow-2xl">
            <p className="text-xs font-black tracking-[.18em] text-emerald-700">MWISECO SECRETARY</p>
            <h2 className="mt-2 text-2xl font-black">Risiti ya Malipo</h2>
            <p className="mt-2 inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-700">MALIPO YAMETHIBITISHWA</p>
            <dl className="mt-5 divide-y divide-slate-100 text-sm">
              <div className="flex justify-between gap-3 py-3"><dt className="text-slate-500">Kiasi</dt><dd className="font-extrabold">{money(receipt.amount_tzs)}</dd></div>
              <div className="flex justify-between gap-3 py-3"><dt className="text-slate-500">Kifurushi</dt><dd className="font-bold">{receipt.plan_code}</dd></div>
              <div className="flex justify-between gap-3 py-3"><dt className="text-slate-500">Rejea</dt><dd className="break-all text-right font-bold">{receipt.order_reference}</dd></div>
              <div className="flex justify-between gap-3 py-3"><dt className="text-slate-500">Transaction ID</dt><dd className="break-all text-right font-bold">{receipt.provider_transaction_id || '—'}</dd></div>
              <div className="flex justify-between gap-3 py-3"><dt className="text-slate-500">Tarehe</dt><dd className="text-right font-bold">{receipt.paid_at ? new Date(receipt.paid_at).toLocaleString('sw-TZ') : '—'}</dd></div>
              <div className="flex justify-between gap-3 py-3"><dt className="text-slate-500">Mtoa huduma</dt><dd className="font-bold">Dvary Pay</dd></div>
            </dl>
            <p className="mt-3 text-xs leading-5 text-slate-500">Risiti hii ni uthibitisho wa malipo uliohifadhiwa ndani ya Mwiseco Secretary.</p>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => window.print()} className="flex-1 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white">Chapisha / Hifadhi PDF</button>
              <button type="button" onClick={() => setReceipt(null)} className="rounded-xl bg-slate-200 px-4 py-3 text-sm font-bold text-slate-700">Funga</button>
            </div>
          </article>
        </div>
      )}
    </AppLayout>
  )
}
