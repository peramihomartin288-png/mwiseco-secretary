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

const money = (amount: number) => 'TSh ' + Number(amount || 0).toLocaleString('en-TZ')

export default function PaymentsPage() {
  const [plans, setPlans] = useState<Plan[]>([])
  const [recipient, setRecipient] = useState('Martin Isaya Peramiho')
  const [selectedPlan, setSelectedPlan] = useState('')
  const [phone, setPhone] = useState('')
  const [provider, setProvider] = useState('Airtel')
  const [status, setStatus] = useState<PaymentStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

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

  async function startPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setMessage('')
    try {
      const result = await callPayment({ action: 'create_order', plan_code: selectedPlan, payer_phone: phone, provider })
      setMessage(result.message || 'Ombi limetumwa. Fuata maelekezo kwenye simu yako.')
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
                <label className="grid gap-2 text-sm font-semibold text-slate-700">
                  Mtandao wa malipo
                  <select className="rounded-xl border border-slate-300 bg-white px-3 py-3 outline-none focus:border-blue-500" value={provider} onChange={e => setProvider(e.target.value)}>
                    <option value="Airtel">Airtel Money</option>
                    <option value="Tigo">Tigo Pesa</option>
                    <option value="Halopesa">HaloPesa</option>
                    <option value="Azampesa">AzamPesa</option>
                    <option value="Mpesa">M-Pesa</option>
                  </select>
                </label>
              </div>
              <button type="submit" disabled={submitting || !selectedPlan || !phone.trim()} className="w-full rounded-xl bg-blue-700 px-5 py-3 font-extrabold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                {submitting ? 'Inatuma ombi…' : 'Lipa sasa kupitia AzamPay'}
              </button>
            </form>
          )}
          {message && <p role="status" className="mt-4 text-sm font-bold text-emerald-700">{message}</p>}
          {error && <p role="alert" className="mt-4 text-sm font-bold text-red-600">{error}</p>}
          <p className="mt-4 text-xs leading-5 text-slate-500">Malipo yataanzishwa kwa simu uliyoingiza. Subscription huongezwa baada ya uthibitisho kutoka AzamPay.</p>
        </section>
      </div>
    </AppLayout>
  )
}
