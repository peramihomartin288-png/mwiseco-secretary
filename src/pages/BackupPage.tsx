/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'

const BACKUP_TABLES = [
  'forms', 'subjects', 'profiles', 'academic_subject_groups', 'academic_group_members',
  'academic_lesson_plans', 'academic_resources', 'academic_assessments', 'academic_assessment_questions', 'academic_notices',
  'student_import_batches', 'students',
  'student_registration_map', 'student_subjects', 'student_form_history',
  'teacher_form_subjects', 'teaching_allocations_2027',
  'result_requests', 'result_request_subjects', 'result_request_students',
  'results_school', 'results_necta', 'terminal_results', 'annual_results',
  'report_info', 'timetables', 'timetable_slots',
  'teacher_result_entries', 'teacher_result_progress', 'teacher_notifications',
  'teacher_mark_audit', 'teacher_profile_deactivation_audit',
  'student_subject_approval_history', 'student_subject_change_audit',
  'announcements', 'events', 'exam_centres', 'library', 'messages', 'settings',
] as const

const RESTORE_ORDER = [
  'forms', 'subjects', 'profiles', 'academic_subject_groups', 'academic_group_members',
  'academic_lesson_plans', 'academic_resources', 'academic_assessments', 'academic_assessment_questions', 'academic_notices',
  'student_import_batches', 'students',
  'student_registration_map', 'student_subjects', 'student_form_history',
  'teacher_form_subjects', 'teaching_allocations_2027',
  'result_requests', 'result_request_subjects', 'result_request_students',
  'results_school', 'results_necta', 'terminal_results', 'annual_results',
  'report_info', 'timetables', 'timetable_slots',
  'teacher_result_entries', 'teacher_result_progress', 'teacher_notifications',
  'teacher_mark_audit', 'teacher_profile_deactivation_audit',
  'student_subject_approval_history', 'student_subject_change_audit',
  'announcements', 'events', 'exam_centres', 'library', 'messages', 'settings',
] as const

const ORDER_COLUMNS: Record<string, string[]> = {
  academic_group_members: ['group_id', 'profile_id'],
  results_necta: ['exam_number', 'exam_type', 'year'],
  student_registration_map: ['form', 'normalized_name'],
}
const PAGE_SIZE = 500
const RESTORE_BATCH_SIZE = 100
const MAX_BACKUP_BYTES = 100 * 1024 * 1024
const MAX_ROWS_PER_TABLE = 100000

type BackupDocument = {
  product: string
  format_version: number
  backup_type: string
  created_at: string
  included_tables: string[]
  table_counts: Record<string, number>
  tables: Record<string, unknown[]>
  checksum_sha256: string
}

const formatBytes = (bytes: number | null | undefined) => {
  if (bytes == null || !Number.isFinite(bytes)) return 'Haipatikani'
  if (bytes === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return (bytes / Math.pow(1024, i)).toFixed(i > 1 ? 2 : 1) + ' ' + units[i]
}

const percentUsed = (used: number | null | undefined, quota: number | null | undefined) =>
  used == null || quota == null || quota <= 0 ? null : Math.min(100, Math.max(0, used / quota * 100))

function UsageBar({ label, used, quota }: { label: string; used: number | null | undefined; quota: number | null | undefined }) {
  const pct = percentUsed(used, quota)
  return <div className="space-y-1.5">
    <div className="flex justify-between gap-2 text-xs"><span className="text-slate-600">{label}</span><span className="font-semibold text-slate-800">{pct == null ? 'Matumizi hayajapatikana' : pct.toFixed(1) + '% imetumika'}</span></div>
    <div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: pct == null ? '0%' : pct + '%' }} /></div>
    <div className="flex justify-between gap-2 text-xs text-slate-500"><span>Imetumika: {formatBytes(used)}</span><span>{quota == null ? 'Kikomo: hakijapatikana' : 'Imebaki: ' + formatBytes(Math.max(0, quota - (used || 0))) + ' / ' + formatBytes(quota)}</span></div>
  </div>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function bytesToHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}

async function checksumTables(tables: Record<string, unknown[]>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(tables)))
  return bytesToHex(digest)
}

function downloadJson(data: unknown, fileName: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' })
  if (blob.size > MAX_BACKUP_BYTES) {
    throw new Error('Backup imezidi 100 MB. Gawanya data kwa miaka au makundi kabla ya kutengeneza nakala.')
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function validateBackup(value: unknown): BackupDocument {
  if (!isRecord(value) || value.product !== 'MWISECO Secretary' ||
      value.format_version !== 2 || value.backup_type !== 'school-data-merge-backup' ||
      !isRecord(value.tables) || !isRecord(value.table_counts) ||
      !Array.isArray(value.included_tables) || typeof value.checksum_sha256 !== 'string' ||
      typeof value.created_at !== 'string' || !Number.isFinite(Date.parse(value.created_at))) {
    throw new Error('Faili si backup halali ya Mwiseco Secretary au toleo lake halitumiki.')
  }

  const included = value.included_tables
  if (included.some(table => typeof table !== 'string' || !BACKUP_TABLES.includes(table as typeof BACKUP_TABLES[number]))) {
    throw new Error('Backup ina jedwali lisiloruhusiwa.')
  }
  const tableNames = Object.keys(value.tables)
  const countNames = Object.keys(value.table_counts)
  if (countNames.length !== tableNames.length || countNames.some(table => !tableNames.includes(table)) ||
      tableNames.some(table => !BACKUP_TABLES.includes(table as typeof BACKUP_TABLES[number])) ||
      tableNames.some(table => !included.includes(table)) ||
      included.some(table => !tableNames.includes(String(table)))) {
    throw new Error('Orodha ya majedwali kwenye backup haifanani na yaliyomo.')
  }

  let totalRows = 0
  for (const table of tableNames) {
    const rows = value.tables[table]
    const declaredCount = value.table_counts[table]
    if (!Array.isArray(rows) || rows.length > MAX_ROWS_PER_TABLE || rows.some(row => !isRecord(row)) ||
        !Number.isSafeInteger(declaredCount) || declaredCount !== rows.length) {
      throw new Error('Idadi au muundo wa data kwenye jedwali ' + table + ' si sahihi.')
    }
    totalRows += rows.length
  }
  if (totalRows > 250000) throw new Error('Backup ina rekodi nyingi kuliko kikomo cha restore cha 250,000.')

  return value as unknown as BackupDocument
}

export default function BackupPage() {
  const [usage, setUsage] = useState<any>(null)
  const [usageLoading, setUsageLoading] = useState(true)
  const [usageError, setUsageError] = useState('')
  const [backupLoading, setBackupLoading] = useState(false)
  const [restoreLoading, setRestoreLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [backupHistory, setBackupHistory] = useState<string[]>([])
  const [restoreReport, setRestoreReport] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const loadUsage = useCallback(async () => {
    setUsageLoading(true)
    setUsageError('')
    const { data, error } = await supabase.functions.invoke('storage-usage', { method: 'GET' })
    if (error) setUsageError(error.message || 'Imeshindikana kusoma matumizi ya storage')
    else if (data?.error) setUsageError(data.error)
    else setUsage(data)
    setUsageLoading(false)
  }, [])

  useEffect(() => {
    let cancelled = false
    void supabase.functions.invoke('storage-usage', { method: 'GET' }).then(({ data, error }) => {
      if (cancelled) return
      if (error) setUsageError(error.message || 'Imeshindikana kusoma matumizi ya storage')
      else if (data?.error) setUsageError(data.error)
      else setUsage(data)
      setUsageLoading(false)
    }).catch(error => {
      if (cancelled) return
      setUsageError(error instanceof Error ? error.message : 'Imeshindikana kusoma matumizi ya storage')
      setUsageLoading(false)
    })
    return () => { cancelled = true }
  }, [])

  const createBackup = async () => {
    setBackupLoading(true)
    setMessage('')
    setRestoreReport('')
    try {
      const tables: Record<string, unknown[]> = {}
      const counts: Record<string, number> = {}

      for (const table of BACKUP_TABLES) {
        let rows: unknown[] = []
        let start = 0
        while (true) {
          let query = supabase.from(table).select('*')
          for (const column of ORDER_COLUMNS[table] || ['id']) {
            query = query.order(column, { ascending: true })
          }
          const { data, error } = await query.range(start, start + PAGE_SIZE - 1)
          if (error) throw new Error(table + ': ' + error.message)
          const batch = data || []
          rows = rows.concat(batch)
          if (batch.length < PAGE_SIZE) break
          start += PAGE_SIZE
          if (rows.length > MAX_ROWS_PER_TABLE) throw new Error(table + ': rekodi zimezidi kikomo cha backup.')
        }
        tables[table] = rows
        counts[table] = rows.length
      }

      const backup: Omit<BackupDocument, 'checksum_sha256'> & { checksum_sha256?: string } = {
        product: 'MWISECO Secretary',
        format_version: 2,
        backup_type: 'school-data-merge-backup',
        created_at: new Date().toISOString(),
        included_tables: [...BACKUP_TABLES],
        table_counts: counts,
        tables,
      }
      const totalRows = Object.values(counts).reduce((sum, count) => sum + count, 0)
      if (totalRows > 250000) throw new Error('Backup imezidi kikomo cha rekodi 250,000. Tengeneza nakala kwa vipindi tofauti.')
      backup.checksum_sha256 = await checksumTables(tables)

      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      downloadJson(backup, 'mwiseco-secretary-backup-' + stamp + '.json')
      setBackupHistory(prev => [new Date().toLocaleString('sw-TZ'), ...prev].slice(0, 10))
      setMessage('Backup imekamilika: ' + totalRows.toLocaleString() + ' rekodi kutoka majedwali ' + BACKUP_TABLES.length + '. Faili limepakuliwa kwenye kifaa chako.')
    } catch (error) {
      setMessage('Backup imeshindwa: ' + (error instanceof Error ? error.message : 'Hitilafu isiyojulikana'))
    } finally {
      setBackupLoading(false)
    }
  }

  const restoreBackup = async () => {
    if (!selectedFile) {
      setRestoreReport('Chagua faili la backup kwanza.')
      return
    }
    if (selectedFile.size > MAX_BACKUP_BYTES) {
      setRestoreReport('Faili limezidi kikomo cha 100 MB.')
      return
    }

    setRestoreLoading(true)
    setRestoreReport('')
    setMessage('')
    try {
      const parsed: unknown = JSON.parse(await selectedFile.text())
      const backup = validateBackup(parsed)
      const expectedChecksum = await checksumTables(backup.tables)
      if (expectedChecksum !== backup.checksum_sha256.toLowerCase()) {
        throw new Error('Checksum haifanani. Faili linaweza kuwa limeharibika au kubadilishwa; restore imezuiwa.')
      }

      const totalRows = Object.values(backup.table_counts).reduce((sum, count) => sum + Number(count || 0), 0)
      const includedRows = Object.values(backup.tables).reduce((sum, rows) => sum + rows.length, 0)
      if (totalRows !== includedRows) throw new Error('Idadi ya rekodi kwenye manifest haifanani na yaliyomo kwenye faili.')

      const confirmed = window.confirm(
        'Unakaribia kuunganisha ' + includedRows.toLocaleString() + ' rekodi kutoka backup ya ' +
        new Date(backup.created_at).toLocaleString('sw-TZ') + '. Rekodi zenye ID zinazofanana zitasasishwa. Rekodi ambazo hazipo kwenye backup HAZITAFUTWA. Roles za watumiaji hazitabadilishwa. Endelea?',
      )
      if (!confirmed) {
        setRestoreReport('Restore imeghairiwa. Hakuna data iliyobadilishwa.')
        return
      }

      let restored = 0
      const failures: string[] = []
      for (const table of RESTORE_ORDER) {
        const rows = backup.tables[table]
        if (!rows?.length) continue
        for (let start = 0; start < rows.length; start += RESTORE_BATCH_SIZE) {
          const rawBatch = rows.slice(start, start + RESTORE_BATCH_SIZE) as Record<string, unknown>[]
          // A backup must never be able to grant or change a user's access role.
          const batch = table === 'profiles'
            ? rawBatch.map(row => {
                const safeProfile = { ...row }
                delete safeProfile.role
                return safeProfile
              })
            : rawBatch
          const { error } = await supabase.from(table).upsert(batch)
          if (error) {
            failures.push(table + ' (' + (start + 1) + '–' + Math.min(start + RESTORE_BATCH_SIZE, rows.length) + '): ' + error.message)
            break
          }
          restored += batch.length
        }
      }

      if (failures.length) {
        setRestoreReport('Restore imekamilika kwa sehemu: rekodi ' + restored.toLocaleString() +
          ' zimeunganishwa. Majedwali yenye hitilafu: ' + failures.join(' | ') +
          '. Rekodi zilizopo hazikufutwa; rekebisha chanzo cha hitilafu na ujaribu tena.')
      } else {
        setRestoreReport('Restore imekamilika: rekodi ' + restored.toLocaleString() +
          ' zimeunganishwa kutoka backup ya ' + new Date(backup.created_at).toLocaleString('sw-TZ') +
          '. Hakuna rekodi zilizofutwa.')
      }
    } catch (error) {
      setRestoreReport('Restore imesitishwa: ' + (error instanceof Error ? error.message : 'Faili si sahihi.'))
    } finally {
      setRestoreLoading(false)
    }
  }

  return <AppLayout>
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-0">
      <div className="rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-teal-900 p-6 text-white shadow-lg sm:p-8">
        <div className="text-xs font-bold uppercase tracking-widest text-cyan-200">Usimamizi wa Data</div>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Backup na Storage</h1>
        <p className="mt-2 text-sm text-blue-100/80">Hifadhi na urejeshe nakala ya taarifa muhimu za shule.</p>
      </div>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Backup ya Database</h2>
            <p className="text-sm text-slate-500">Majedwali {BACKUP_TABLES.length}: wanafunzi, walimu, masomo, matokeo, maombi na ratiba.</p>
          </div>
          <button onClick={createBackup} disabled={backupLoading || restoreLoading} className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60">
            {backupLoading ? 'Inatengeneza backup…' : 'Tengeneza Backup'}
          </button>
        </div>
        {message && <div role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">{message}</div>}
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
          Backup inahifadhi data za shule kwenye faili la JSON linalopakuliwa kwenye kifaa chako. Ina checksum ya SHA-256 kuthibitisha uadilifu wa faili, lakini halijasimbwa kwa njia fiche; lihifadhi kwenye kifaa au eneo lenye ulinzi wa nenosiri. Kwa usalama, nenosiri, credentials, session tokens, majaribio ya login, mawasiliano binafsi ya chat, na miamala hai ya malipo havijumuishwi. Faili za picha/nyaraka zilizo Uploadcare hazinakiliwi.
        </p>
        {backupHistory.length > 0 && <div><h3 className="mb-2 text-sm font-semibold text-slate-700">Backup zilizotengenezwa kwenye kikao hiki</h3><ul className="space-y-1 text-sm text-slate-600">{backupHistory.map((item, index) => <li key={index}>✓ {item}</li>)}</ul></div>}
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Rejesha Backup</h2>
          <p className="text-sm text-slate-500">Chagua faili la JSON lililotengenezwa na Mwiseco Secretary.</p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="block w-full rounded-xl border border-slate-300 p-3 text-sm"
          onChange={event => { setSelectedFile(event.target.files?.[0] || null); setRestoreReport('') }}
          disabled={backupLoading || restoreLoading}
        />
        {selectedFile && <p className="text-xs text-slate-500">{selectedFile.name} · {formatBytes(selectedFile.size)}</p>}
        <button onClick={() => void restoreBackup()} disabled={!selectedFile || restoreLoading || backupLoading} className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
          {restoreLoading ? 'Inarejesha taarifa…' : 'Thibitisha na Rejesha'}
        </button>
        {restoreReport && <div role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">{restoreReport}</div>}
        <p className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
          Restore ni ya kuunganisha (merge): rekodi zenye vitambulisho vinavyofanana zitasasishwa, zilizokosekana zitaongezwa, na rekodi nyingine hazitafutwa. Roles/ruhusa za watumiaji hazirejeshwi kutoka faili. Operesheni huhitaji kikao hai cha Secretary.
        </p>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div><h2 className="text-xl font-bold text-slate-900">Matumizi ya Storage</h2><p className="text-sm text-slate-500">Nafasi inayotumika na idadi ya mafaili.</p></div>
          <button onClick={() => void loadUsage()} disabled={usageLoading} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50">{usageLoading ? 'Inasasisha…' : 'Refresh'}</button>
        </div>
        {usageError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{usageError}</div>}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between"><h3 className="font-bold text-slate-900">Supabase</h3><span className="rounded-full bg-blue-50 px-2 py-1 text-xs text-blue-700">Database + Storage</span></div>
            {usageLoading ? <p className="text-sm text-slate-400">Inapakia matumizi…</p> : <>
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Ukubwa wa database</p><p className="text-xl font-bold text-slate-900">{formatBytes(usage?.supabase?.database_bytes)}</p><UsageBar label="Database · kikomo cha Free kwa project" used={usage?.supabase?.database_bytes} quota={usage?.supabase?.quotas?.database_bytes} /></div>
              <div className="space-y-2 rounded-xl bg-slate-50 p-3"><p className="text-sm font-bold text-slate-800">Supabase Storage</p><UsageBar label="Storage · quota ya organization" used={usage?.supabase?.supabase_storage_bytes} quota={usage?.supabase?.quotas?.storage_bytes} /><div className="grid grid-cols-2 gap-3 text-sm"><div><p className="text-xs text-slate-500">Mafaili</p><p className="font-bold">{usage?.supabase?.supabase_storage_files ?? '—'}</p></div><div><p className="text-xs text-slate-500">Buckets</p><p className="font-bold">{usage?.supabase?.supabase_storage_buckets ?? '—'}</p></div></div></div>
              <div className="space-y-3 rounded-xl border border-slate-200 p-3"><p className="text-sm font-bold text-slate-800">Bandwidth / Egress</p><UsageBar label="Egress ya kawaida · Free quota" used={usage?.supabase?.bandwidth?.used_bytes} quota={usage?.supabase?.bandwidth?.quota_bytes} /><UsageBar label="Cached egress · Free quota" used={null} quota={usage?.supabase?.quotas?.cached_egress_bytes} /><p className="text-xs text-amber-700">Kiasi halisi cha bandwidth hakipatikani kupitia hesabu ya database. Kinahitaji takwimu za Usage/Billing za Supabase.</p></div>
              {usage?.supabase?.storage_by_bucket?.length > 0 && <div className="space-y-2"><p className="text-sm font-bold text-slate-800">Matumizi kwa kila bucket</p>{usage.supabase.storage_by_bucket.map((bucket: any) => <div key={bucket.bucket_id} className="rounded-lg bg-slate-50 p-3"><div className="flex justify-between gap-2 text-sm"><span className="font-semibold">{bucket.bucket_name}</span><span>{bucket.files} mafaili</span></div><p className="text-xs text-slate-500">{formatBytes(bucket.bytes)} · {bucket.public ? 'Public' : 'Private'}</p></div>)}</div>}
            </>}
          </div>
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between"><h3 className="font-bold text-slate-900">Uploadcare</h3><span className="rounded-full bg-teal-50 px-2 py-1 text-xs text-teal-700">Files Storage</span></div>
            {usageLoading ? <p className="text-sm text-slate-400">Inapakia matumizi…</p> : <>
              <div><p className="text-xs text-slate-500">Jumla ya nafasi inayotumika</p><p className="text-2xl font-bold text-slate-900">{formatBytes(usage?.uploadcare?.total_bytes)}</p></div>
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Jumla ya mafaili</p><p className="font-bold">{usage?.uploadcare?.total_files ?? '—'}</p></div>
              <UsageBar label="Uploadcare storage" used={usage?.uploadcare?.total_bytes} quota={usage?.uploadcare?.quota_bytes} />
              <p className="text-xs text-amber-700">Kikomo cha storage na bandwidth ya Uploadcare hakirudishwi na API ya REST ya mafaili. Vinahitaji Project API token na usage metrics za Uploadcare.</p>
              <div className="space-y-2 rounded-xl border border-slate-200 p-3"><p className="text-sm font-bold text-slate-800">Bandwidth ya Uploadcare</p><UsageBar label="Traffic" used={usage?.uploadcare?.bandwidth?.used_bytes} quota={usage?.uploadcare?.bandwidth?.quota_bytes} /></div>
              {usage?.uploadcare?.projects?.map((project: any) => <div key={project.name} className="flex flex-col gap-1 border-t border-slate-100 pt-2"><div className="flex justify-between gap-2 text-sm"><span className="text-slate-600">{project.name}</span><span className="font-semibold">{project.configured && project.bytes != null ? formatBytes(project.bytes) + ' · ' + project.files + ' files' : 'Haipatikani'}</span></div>{project.error && <p className="text-xs text-red-600">{project.error}</p>}</div>)}
            </>}
          </div>
        </div>
        <p className="text-xs text-slate-500">Supabase Free quota: Database 500 MB kwa project, Storage 1 GB kwa organization, Egress 5 GB na Cached Egress 5 GB. Uploadcare quota na traffic zinahitaji Project API token. Refresh hupata takwimu za sasa za mafaili na database.</p>
      </section>
    </div>
  </AppLayout>
}
