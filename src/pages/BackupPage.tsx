/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, @typescript-eslint/no-unused-vars, no-unused-vars, prefer-const */
import { useCallback, useEffect, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'

const TABLES = ['admin_settings','announcements','annual_results','events','exam_centres','forms','library','messages','profiles','results_necta','results_school','settings','subjects','terminal_results']
const formatBytes = (bytes: number | null | undefined) => {
  if (bytes == null || !Number.isFinite(bytes)) return 'Haipatikani'
  if (bytes === 0) return '0 B'
  const units = ['B','KB','MB','GB','TB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return (bytes / Math.pow(1024, i)).toFixed(i > 1 ? 2 : 1) + ' ' + units[i]
}


const percentUsed = (used: number | null | undefined, quota: number | null | undefined) =>
  used == null || quota == null || quota <= 0 ? null : Math.min(100, Math.max(0, used / quota * 100))
function UsageBar({ label, used, quota }: { label: string; used: number | null | undefined; quota: number | null | undefined }) {
  const pct = percentUsed(used, quota)
  return <div className="space-y-1.5">
    <div className="flex justify-between gap-2 text-xs"><span className="text-slate-600">{label}</span><span className="font-semibold text-slate-800">{pct == null ? 'Matumizi hayajapatikana' : pct.toFixed(1) + '% imetumika'}</span></div>
    <div className="h-3 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: pct == null ? '0%' : pct + '%' }} /></div>
    <div className="flex justify-between gap-2 text-xs text-slate-500"><span>Imetumika: {formatBytes(used)}</span><span>{quota == null ? 'Kikomo: hakijapatikana' : 'Imebaki: ' + formatBytes(Math.max(0, quota - (used || 0))) + ' / ' + formatBytes(quota)}</span></div>
  </div>
}

export default function BackupPage() {
  const [usage, setUsage] = useState<any>(null)
  const [usageLoading, setUsageLoading] = useState(true)
  const [usageError, setUsageError] = useState('')
  const [backupLoading, setBackupLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [backupHistory, setBackupHistory] = useState<string[]>([])

  const loadUsage = useCallback(async () => {
    setUsageLoading(true); setUsageError('')
    const { data, error } = await supabase.functions.invoke('storage-usage', { method: 'GET' })
    if (error) setUsageError(error.message || 'Imeshindikana kusoma matumizi ya storage')
    else if (data?.error) setUsageError(data.error)
    else setUsage(data)
    setUsageLoading(false)
  }, [])

  useEffect(() => { loadUsage() }, [loadUsage])

  const createBackup = async () => {
    setBackupLoading(true); setMessage('')
    try {
      const backup: Record<string, any> = {
        product: 'MWISECO Secretary',
        type: 'database-json-backup',
        created_at: new Date().toISOString(),
        tables: {}
      }
      for (const table of TABLES) {
        let rows: any[] = []
        let start = 0
        while (true) {
          const query = table === 'admin_settings' ? supabase.from(table).select('id,email,created_at') : supabase.from(table).select('*')
          const { data, error } = await query.range(start, start + 999)
          if (error) throw new Error(table + ': ' + error.message)
          const batch = data || []
          rows = rows.concat(batch)
          if (batch.length < 1000) break
          start += 1000
        }
        backup.tables[table] = rows
      }
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'mwiseco-backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url)
      const record = new Date().toLocaleString()
      setBackupHistory(prev => [record, ...prev].slice(0, 10))
      setMessage('Backup ya database imetengenezwa na kupakuliwa kwenye kifaa chako. Hifadhi faili hilo sehemu salama.')
    } catch (e) {
      setMessage('Backup imeshindwa: ' + (e instanceof Error ? e.message : 'Hitilafu isiyojulikana'))
    } finally { setBackupLoading(false) }
  }

  return <AppLayout>
    <div className="max-w-6xl mx-auto space-y-6 p-4 sm:p-0">
      <div className="rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-teal-900 p-6 sm:p-8 text-white shadow-lg">
        <div className="text-xs uppercase tracking-widest text-cyan-200 font-bold">Usimamizi wa Data</div>
        <h1 className="text-2xl sm:text-3xl font-bold mt-2">Backup na Storage</h1>
        <p className="text-sm text-blue-100/80 mt-2">Hifadhi nakala ya taarifa na fuatilia matumizi ya nafasi ya Supabase na Uploadcare.</p>
      </div>

      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-bold text-slate-900 text-lg">Backup ya Database</h2><p className="text-sm text-slate-500">Meza zote 14, ikiwemo matokeo, walimu na taarifa za shule.</p></div>
          <button onClick={createBackup} disabled={backupLoading} className="rounded-xl px-5 py-3 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-bold text-sm">{backupLoading ? 'Inatengeneza backup...' : 'Tengeneza Backup Sasa'}</button>
        </div>
        {message && <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm text-slate-700">{message}</div>}
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">Faili la backup litapakuliwa kwenye simu/kompyuta unayotumia. Hifadhi nakala nyingine sehemu salama. Backup hii inahifadhi data za database pekee; haijumuishi faili halisi za Uploadcare wala nenosiri la kuingia.</p>
        {backupHistory.length > 0 && <div><h3 className="text-sm font-semibold text-slate-700 mb-2">Backup zilizotengenezwa kwenye kikao hiki</h3><ul className="text-sm text-slate-600 space-y-1">{backupHistory.map((x,i)=><li key={i}>✓ {x}</li>)}</ul></div>}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-bold text-slate-900">Matumizi ya Storage</h2><p className="text-sm text-slate-500">Nafasi inayotumika na idadi ya mafaili.</p></div><button onClick={loadUsage} disabled={usageLoading} className="text-sm font-semibold rounded-lg border border-slate-300 px-3 py-2 hover:bg-slate-50">{usageLoading ? 'Inasasisha...' : 'Refresh'}</button></div>
        {usageError && <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{usageError}</div>}
        <div className="grid md:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex justify-between items-center"><h3 className="font-bold text-slate-900">Supabase</h3><span className="text-xs rounded-full bg-blue-50 text-blue-700 px-2 py-1">Database + Storage</span></div>
            {usageLoading ? <p className="text-sm text-slate-400">Inapakia matumizi...</p> : <>
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Ukubwa wa database</p><p className="text-xl font-bold text-slate-900">{formatBytes(usage?.supabase?.database_bytes)}</p><UsageBar label="Database · kikomo cha Free kwa project" used={usage?.supabase?.database_bytes} quota={usage?.supabase?.quotas?.database_bytes} /></div>
              <div className="rounded-xl bg-slate-50 p-3 space-y-2"><p className="text-sm font-bold text-slate-800">Supabase Storage</p><UsageBar label="Storage · quota ya organization" used={usage?.supabase?.supabase_storage_bytes} quota={usage?.supabase?.quotas?.storage_bytes} /><div className="grid grid-cols-2 gap-3 text-sm"><div><p className="text-xs text-slate-500">Mafaili</p><p className="font-bold">{usage?.supabase?.supabase_storage_files ?? '—'}</p></div><div><p className="text-xs text-slate-500">Buckets</p><p className="font-bold">{usage?.supabase?.supabase_storage_buckets ?? '—'}</p></div></div></div>
              <div className="rounded-xl border border-slate-200 p-3 space-y-3"><p className="text-sm font-bold text-slate-800">Bandwidth / Egress</p><UsageBar label="Egress ya kawaida · Free quota" used={usage?.supabase?.bandwidth?.used_bytes} quota={usage?.supabase?.bandwidth?.quota_bytes} /><UsageBar label="Cached egress · Free quota" used={null} quota={usage?.supabase?.quotas?.cached_egress_bytes} /><p className="text-xs text-amber-700">Kiasi halisi cha bandwidth hakipatikani kupitia hesabu ya database. Kinahitaji takwimu za Usage/Billing za Supabase.</p></div>
              {usage?.supabase?.storage_by_bucket?.length > 0 && <div className="space-y-2"><p className="text-sm font-bold text-slate-800">Matumizi kwa kila bucket</p>{usage.supabase.storage_by_bucket.map((b:any)=><div key={b.bucket_id} className="rounded-lg bg-slate-50 p-3"><div className="flex justify-between gap-2 text-sm"><span className="font-semibold">{b.bucket_name}</span><span>{b.files} mafaili</span></div><p className="text-xs text-slate-500">{formatBytes(b.bytes)} · {b.public ? 'Public' : 'Private'}</p></div>)}</div>}
            </>}
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex justify-between items-center"><h3 className="font-bold text-slate-900">Uploadcare</h3><span className="text-xs rounded-full bg-teal-50 text-teal-700 px-2 py-1">Files Storage</span></div>
            {usageLoading ? <p className="text-sm text-slate-400">Inapakia matumizi...</p> : <>
              <div><p className="text-xs text-slate-500">Jumla ya nafasi inayotumika</p><p className="text-2xl font-bold text-slate-900">{formatBytes(usage?.uploadcare?.total_bytes)}</p></div>
              <div className="bg-slate-50 rounded-xl p-3"><p className="text-xs text-slate-500">Jumla ya mafaili</p><p className="font-bold">{usage?.uploadcare?.total_files ?? '—'}</p></div>
              <UsageBar label="Uploadcare storage" used={usage?.uploadcare?.total_bytes} quota={usage?.uploadcare?.quota_bytes} />
              <p className="text-xs text-amber-700">Kikomo cha storage na bandwidth ya Uploadcare hakijarudishwa na API ya REST ya mafaili. Vinahitaji Project API token na usage metrics za Uploadcare.</p>
              <div className="rounded-xl border border-slate-200 p-3 space-y-2"><p className="text-sm font-bold text-slate-800">Bandwidth ya Uploadcare</p><UsageBar label="Traffic" used={usage?.uploadcare?.bandwidth?.used_bytes} quota={usage?.uploadcare?.bandwidth?.quota_bytes} /></div>
              {usage?.uploadcare?.projects?.map((p:any)=><div key={p.name} className="flex flex-col gap-1 border-t border-slate-100 pt-2"><div className="flex justify-between gap-2 text-sm"><span className="text-slate-600">{p.name}</span><span className="font-semibold">{p.configured && p.bytes != null ? formatBytes(p.bytes)+' · '+p.files+' files' : 'Haipatikani'}</span></div>{p.error && <p className="text-xs text-red-600">{p.error}</p>}</div>)}
            </>}
          </div>
        </div>
        <p className="text-xs text-slate-500">Supabase Free quota: Database 500 MB kwa project, Storage 1 GB kwa organization, Egress 5 GB na Cached Egress 5 GB. Uploadcare quota na traffic zinahitaji Project API token. Refresh hupata takwimu za sasa za mafaili na database.</p>
      </section>
    </div>
  </AppLayout>
}
