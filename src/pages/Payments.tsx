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
type PaymentStatus = {
  active: boolean
  subscription: Subscription | null
}

type MockTestResult = {
  ok: boolean
  mode: string
  test_count: number
  plan_results: Array<{
    plan: string
    amount_tzs: number
    duration_months: number
    activation: string
    idempotency: string
  }>
  expired_order: string
  real_dvary_calls: number
  persistent_test_orders: number
  persistent_test_subscriptions: number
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
  const [recipient, setRecipient] = useState('Martin Isaya Peramiho')
  const [selectedPlan, setSelectedPlan] = useState('')
  const [phone, setPhone] = useState('')
  const [status, setStatus] = useState<PaymentStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [mockRunning, setMockRunning] = useState(false)
  const [mockResult, setMockResult] = useState<MockTestResult | null>(null)
  const [mockError, setMockError] = useState('')
  const [clock, setClock] = useState(Date.now())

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

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [planData, statusData] = await Promise.all([
        callPayment({ action: 'plans', app: 'secretary' }),
        callPayment({ action: 'status' }),
      ])
      setPlans(planData.plans || [])
      setRecipient(planData.recipient || 'Martin Isaya Peramiho')
      setSelectedPlan(current => current || planData.plans?.[0]?.code || '')
      setStatus(statusData)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kupakia taarifa za malipo.')
    } finally {
      setLoading(false)
    }
  }, [callPayment])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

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


  async function runMockTests() {
    setMockRunning(true)
    setMockError('')
    setMockResult(null)
    try {
      const token = localStorage.getItem('mwiseco_admin_session') || ''
      const { data, error: invokeError } = await supabase.functions.invoke('mwiseco-mock-test', {
        body: {},
        headers: token ? { 'x-mwiseco-admin-session': token } : {},
      })
      if (invokeError) {
        const response = invokeError.context
        let detail = ''
        if (response?.clone) {
          try { detail = (await response.clone().json())?.error || '' } catch {}
        }
        throw new Error(detail || invokeError.message || 'Jaribio halikufanikiwa.')
      }
      if (data?.error) throw new Error(data.error)
      setMockResult(data as MockTestResult)
    } catch (err) {
      setMockError(err instanceof Error ? err.message : 'Imeshindikana kuendesha jaribio.')
    } finally {
      setMockRunning(false)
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
            {!active && <p className="mt-1 text-sm text-slate-500">Chagua kifurushi na lipia ili kuhuisha huduma.</p>}
          </div>
          <button type="button" onClick={() => void refresh()} disabled={loading} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Angalia hali</button>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Lipa kwa jina</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{recipient}</p>
          <p className="mt-1 text-xs text-slate-500">Namba ya mpokeaji haionyeshwi kwenye ukurasa huu.</p>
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
              <button type="submit" disabled={submitting || !selectedPlan || !phone.trim()} className="w-full rounded-xl bg-blue-700 px-5 py-3 font-extrabold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                {submitting ? 'Inatuma ombi…' : 'Endelea kulipa kupitia Dvary Pay'}
              </button>
            </form>
          )}
          {message && <p role="status" className="mt-4 text-sm font-bold text-emerald-700">{message}</p>}
          {error && <p role="alert" className="mt-4 text-sm font-bold text-red-600">{error}</p>}
          <p className="mt-4 text-xs leading-5 text-slate-500">Malipo yataanzishwa kwa simu uliyoingiza. Subscription huongezwa baada ya Dvary Pay kuthibitisha malipo kupitia webhook salama.</p>
        </section>
      </div>

      <section className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-extrabold uppercase tracking-wider text-blue-700">Mock Sandbox</p>
            <h2 className="mt-1 text-lg font-extrabold text-slate-900">Jaribu mfumo wa malipo</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Hupima mipango yote minne, uanzishaji wa subscription, muda wa miezi 6/12,
              uthibitisho unaorudiwa na oda iliyoisha muda. Haitumi ombi kwa Dvary Pay,
              haitumii pesa, na hifadhi ya majaribio husafishwa baada ya kipimo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runMockTests()}
            disabled={mockRunning}
            className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {mockRunning ? 'Inapima mfumo…' : 'Endesha Mock Sandbox'}
          </button>
        </div>

        {mockError && <p role="alert" className="mt-4 text-sm font-bold text-red-700">{mockError}</p>}
        {mockResult && (
          <div className="mt-5 space-y-3" role="status">
            <p className="text-sm font-extrabold text-emerald-700">
              Jaribio limefaulu: vipimo {mockResult.test_count}; hakuna malipo halisi yaliyotumwa.
            </p>
            <div className="overflow-x-auto rounded-xl border border-blue-100 bg-white">
              <table className="w-full min-w-[460px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Kifurushi</th>
                    <th className="px-3 py-2">Bei</th>
                    <th className="px-3 py-2">Muda</th>
                    <th className="px-3 py-2">Matokeo</th>
                  </tr>
                </thead>
                <tbody>
                  {mockResult.plan_results.map(item => (
                    <tr key={item.plan} className="border-t border-slate-100">
                      <td className="px-3 py-2 font-semibold">{item.plan}</td>
                      <td className="px-3 py-2">{money(item.amount_tzs)}</td>
                      <td className="px-3 py-2">{item.duration_months} miezi</td>
                      <td className="px-3 py-2 font-bold text-emerald-700">Imepita</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-600">
              Oda zilizokwisha muda: {mockResult.expired_order}. Oda za majaribio zilizobaki: {mockResult.persistent_test_orders}.
              Subscription za majaribio zilizobaki: {mockResult.persistent_test_subscriptions}.
            </p>
          </div>
        )}
      </section>
    </AppLayout>
  )
}
