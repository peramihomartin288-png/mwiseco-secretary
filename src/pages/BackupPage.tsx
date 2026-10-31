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
              <div><p className="text-xs text-slate-500">Ukubwa wa database</p><p className="text-2xl font-bold text-slate-900">{formatBytes(usage?.supabase?.database_bytes)}</p></div>
              <div className="grid grid-cols-2 gap-3"><div className="bg-slate-50 rounded-xl p-3"><p className="text-xs text-slate-500">Supabase Storage</p><p className="font-bold">{formatBytes(usage?.supabase?.supabase_storage_bytes)}</p></div><div className="bg-slate-50 rounded-xl p-3"><p className="text-xs text-slate-500">Mafaili / Buckets</p><p className="font-bold">{usage?.supabase?.supabase_storage_files ?? '—'} / {usage?.supabase?.supabase_storage_buckets ?? '—'}</p></div></div>
            </>}
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex justify-between items-center"><h3 className="font-bold text-slate-900">Uploadcare</h3><span className="text-xs rounded-full bg-teal-50 text-teal-700 px-2 py-1">Files Storage</span></div>
            {usageLoading ? <p className="text-sm text-slate-400">Inapakia matumizi...</p> : <>
              <div><p className="text-xs text-slate-500">Jumla ya nafasi inayotumika</p><p className="text-2xl font-bold text-slate-900">{formatBytes(usage?.uploadcare?.total_bytes)}</p></div>
              <div className="bg-slate-50 rounded-xl p-3"><p className="text-xs text-slate-500">Jumla ya mafaili</p><p className="font-bold">{usage?.uploadcare?.total_files ?? '—'}</p></div>
              {usage?.uploadcare?.projects?.map((p:any)=><div key={p.name} className="flex justify-between text-sm border-t border-slate-100 pt-2"><span className="text-slate-600">{p.name}</span><span className="font-semibold">{p.configured ? formatBytes(p.bytes)+' · '+p.files+' files' : 'Haijaunganishwa'}</span></div>)}
            </>}
          </div>
        </div>
        <p className="text-xs text-slate-500">Vipimo vinaonyesha matumizi yaliyopatikana kutoka huduma husika. Kiwango cha juu cha plan/quota hakionyeshwi kwa sasa kwa sababu hakijarudishwa na API hizi.</p>
      </section>
    </div>
  </AppLayout>
}
