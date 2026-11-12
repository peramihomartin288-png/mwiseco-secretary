import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import AppLayout from '../../components/layout/AppLayout'
import ReportPreview from './ReportPreview'

declare global {
  interface Window {
    html2canvas?: (element: HTMLElement, options?: any) => Promise<HTMLCanvasElement>
    jspdf?: { jsPDF: new (options?: any) => any }
    JSZip?: new () => any
  }
}

type ExportStudent = {
  student_number: string
  student_name: string
  [key: string]: any
}

type ExportState = {
  students: ExportStudent[]
  exam: string
  form: string
  year: string
}

const LIBRARIES = [
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
]

const libraryLoadRequests = new Map<string, Promise<void>>()

function libraryIsReady(src: string): boolean {
  if (src.includes('html2canvas')) return typeof window.html2canvas === 'function'
  if (src.includes('jspdf')) return typeof window.jspdf?.jsPDF === 'function'
  if (src.includes('jszip')) return typeof window.JSZip === 'function'
  return false
}

function loadScript(src: string): Promise<void> {
  if (libraryIsReady(src)) return Promise.resolve()
  const pending = libraryLoadRequests.get(src)
  if (pending) return pending

  const request = new Promise<void>((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`)
    let settled = false
    const timeout = window.setTimeout(() => finish(new Error('Muda wa kupakia maktaba umeisha. Angalia intaneti kisha jaribu tena.')), 20000)
    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      if (error) reject(error)
      else resolve()
    }
    const onLoad = () => {
      if (libraryIsReady(src)) {
        if (script) script.dataset.loaded = 'true'
        finish()
      } else {
        finish(new Error('Maktaba ya PDF/ZIP imefunguka lakini haikupatikana. Tafadhali jaribu tena.'))
      }
    }
    const onError = () => finish(new Error('Imeshindikana kupakia maktaba za PDF/ZIP. Angalia intaneti kisha jaribu tena.'))

    if (!script) {
      script = document.createElement('script')
      script.src = src
      script.async = true
    }
    script.addEventListener('load', onLoad, { once: true })
    script.addEventListener('error', onError, { once: true })
    if (!script.isConnected) document.head.appendChild(script)
  })

  libraryLoadRequests.set(src, request)
  request.catch(() => libraryLoadRequests.delete(src))
  return request
}

function safeFilePart(value: unknown): string {
  return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Mwanafunzi'
}

const wait = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms))
const yieldToBrowser = () => new Promise<void>(resolve => {
  window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
})

async function waitForReportAssets(element: HTMLElement): Promise<void> {
  if (document.fonts?.ready) {
    await Promise.race([document.fonts.ready, wait(8000)])
  }
  const images = Array.from(element.querySelectorAll('img'))
  await Promise.all(images.map(image => {
    if (image.complete) return Promise.resolve()
    return new Promise<void>(resolve => {
      const done = () => { window.clearTimeout(timeout); resolve() }
      const timeout = window.setTimeout(done, 8000)
      image.addEventListener('load', done, { once: true })
      image.addEventListener('error', done, { once: true })
    })
  }))
}

export default function ReportExportPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const payload = location.state as ExportState | null
  const students = useMemo(() => Array.isArray(payload?.students) ? payload!.students : [], [payload])
  const [index, setIndex] = useState(0)
  const [completed, setCompleted] = useState(0)
  const [zipPercent, setZipPercent] = useState(0)
  const [status, setStatus] = useState('Inaandaa ukurasa wa export...')
  const [error, setError] = useState('')
  const [zipBlob, setZipBlob] = useState<Blob | null>(null)
  const [busy, setBusy] = useState(true)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null)
  const startedAtRef = useRef(0)
  const etaTargetRef = useRef<number | null>(null)

  useEffect(() => {
    if (!payload || !students.length || !payload.exam || !payload.form || !payload.year) {
      setError('Taarifa za darasa hazijapatikana. Rudi kwenye ripoti uchague darasa tena.')
      setBusy(false)
      return
    }

    let cancelled = false
    startedAtRef.current = Date.now()
    // Start with a conservative countdown immediately; refine downward as real PDF timings arrive.
    etaTargetRef.current = Date.now() + (students.length * 12 + 30) * 1000
    setEtaSeconds(students.length * 12 + 30)
    const timer = window.setInterval(() => {
      if (startedAtRef.current) setElapsedSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000))
      if (etaTargetRef.current) setEtaSeconds(Math.max(0, Math.ceil((etaTargetRef.current - Date.now()) / 1000)))
    }, 1000)
    const pdfDurations: number[] = []
    const run = async () => {
      try {
        setStatus('Inapakia injini za PDF na ZIP...')
        for (const src of LIBRARIES) await loadScript(src)
        if (!window.html2canvas || !window.jspdf?.jsPDF || !window.JSZip) throw new Error('Maktaba za PDF/ZIP hazijapatikana.')

        const zip = new window.JSZip()
        const JsPDF = window.jspdf.jsPDF
        const combined = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })

        for (let i = 0; i < students.length; i++) {
          if (cancelled) return
          const pdfStartedAt = Date.now()
          setStatus(`Inaandaa ripoti ya ${students[i].student_name || students[i].student_number} (${i + 1}/${students.length})...`)
          setIndex(i)
          await yieldToBrowser()

          let element: HTMLElement | null = null
          setStatus(`Inasubiri taarifa za ripoti ya ${students[i].student_name || students[i].student_number}...`)
          const deadline = Date.now() + 45000
          while (Date.now() < deadline) {
            if (cancelled) return
            const expectedStudent = String(students[i].student_number || students[i].student_name || '')
            element = Array.from(document.querySelectorAll<HTMLElement>('[data-report-ready="true"]'))
              .find(node => node.getAttribute('data-report-student') === expectedStudent) ?? null
            if (element) break
            await wait(150)
          }
          if (!element) throw new Error(`Ripoti ya ${students[i].student_name || students[i].student_number} haikupata taarifa zote ndani ya sekunde 45. Hakikisha intaneti ipo kisha jaribu tena.`)
          await waitForReportAssets(element)

          const canvas = await window.html2canvas(element, {
            scale: 3, useCORS: true, allowTaint: false, backgroundColor: '#ffffff',
            logging: false, windowWidth: 1000, imageTimeout: 30000,
          })
          const image = canvas.toDataURL('image/png')
          const pdf = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
          pdf.addImage(image, 'PNG', 0, 0, 210, 297)
          if (i > 0) combined.addPage()
          combined.addImage(image, 'PNG', 0, 0, 210, 297)

          const student = students[i]
          const filename = `${String(i + 1).padStart(3, '0')}_${safeFilePart(student.student_name)}_${safeFilePart(student.student_number)}.pdf`
          zip.file(filename, pdf.output('blob'))
          canvas.width = 1
          canvas.height = 1
          setCompleted(i + 1)
          pdfDurations.push((Date.now() - pdfStartedAt) / 1000)
          const recentDurations = pdfDurations.slice(-8)
          const averageSeconds = recentDurations.reduce((sum, value) => sum + value, 0) / recentDurations.length
          const remainingEstimate = Math.ceil(averageSeconds * (students.length - (i + 1)) + 20)
          const proposedTarget = Date.now() + remainingEstimate * 1000
          // Keep the countdown monotonic: new measurements may shorten it, never push it forward.
          etaTargetRef.current = etaTargetRef.current === null ? proposedTarget : Math.min(etaTargetRef.current, proposedTarget)
          setEtaSeconds(Math.max(0, Math.ceil((etaTargetRef.current - Date.now()) / 1000)))
          await yieldToBrowser()
          if (i < students.length - 1) await wait(120)
        }

        if (cancelled) return
        setStatus('Inaongeza PDF ya darasa zima...')
        zip.file(`Ripoti_Darasa_${safeFilePart(payload.form)}_${payload.year}.pdf`, combined.output('blob'))
        setStatus('Inabana na kuunganisha ZIP...')
        const blob = await zip.generateAsync(
          { type: 'blob', compression: 'STORE', streamFiles: true },
          (meta: { percent: number }) => { if (!cancelled) setZipPercent(Math.round(meta.percent)) },
        )
        if (cancelled) return
        setZipBlob(blob)
        etaTargetRef.current = null
        setEtaSeconds(0)
        setZipPercent(100)
        setStatus('ZIP imekamilika. Iko tayari kupakuliwa.')
      } catch (err: any) {
        if (!cancelled) setError(err?.message || 'Imeshindikana kuandaa ZIP.')
      } finally {
        if (!cancelled) setBusy(false)
      }
    }
    run()
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [payload, students])

  const progress = students.length ? Math.round((completed / students.length) * 100) : 0
  const formatDuration = (seconds: number) => {
    const safe = Math.max(0, Math.ceil(seconds))
    const hours = Math.floor(safe / 3600)
    const minutes = Math.floor((safe % 3600) / 60)
    const secs = safe % 60
    return hours > 0 ? `${hours} saa ${minutes} dk` : minutes > 0 ? `${minutes} dk ${secs} sek` : `${secs} sek`
  }

  const downloadZip = () => {
    if (!zipBlob || !payload) return
    const url = URL.createObjectURL(zipBlob)
    const link = document.createElement('a')
    link.href = url
    link.download = `Ripoti_Darasa_${safeFilePart(payload.form)}_${payload.year}.zip`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }

  if (!payload || !students.length) return (
    <AppLayout>
      <main className="mx-auto max-w-3xl p-5">
        <div className="rounded-2xl border bg-white p-6">
          <h1 className="text-xl font-bold text-slate-900">Report Export</h1>
          <p className="mt-3 text-sm text-red-600">{error}</p>
          <button onClick={() => navigate('/dashboard/reports')} className="mt-5 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white">Rudi kwenye Ripoti</button>
        </div>
      </main>
    </AppLayout>
  )

  return (
    <AppLayout>
      <main className="mx-auto max-w-4xl space-y-5 p-4">
        <div className="rounded-2xl bg-gradient-to-r from-slate-950 via-indigo-950 to-blue-900 p-6 text-white shadow-lg">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-200">MWISECO · Secretary</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Report Export Center</h1>
          <p className="mt-2 text-sm text-blue-100">{payload.form} · {payload.exam} · {payload.year}</p>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-500">Maendeleo ya kutengeneza PDF</p>
              <p className="mt-1 text-3xl font-black tabular-nums text-indigo-700">{progress}%</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-bold text-slate-800">{completed} / {students.length}</p>
              <p className="text-xs text-slate-500">Ripoti zimekamilika</p>
            </div>
          </div>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-indigo-600 transition-all duration-300" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-3 text-sm font-medium text-slate-700" aria-live="polite">{status}</p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-3"><p className="text-xs font-semibold text-indigo-700">Muda uliopita</p><p className="mt-1 text-lg font-black tabular-nums text-indigo-950">{formatDuration(elapsedSeconds)}</p></div>
            <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50 p-4"><p className="text-xs font-bold text-emerald-800">MUDA UNAOKADIRIWA KUBAKI</p><p className="mt-2 text-2xl font-black tabular-nums text-emerald-950">{!busy ? 'Imekamilika' : etaSeconds !== null ? formatDuration(etaSeconds) : 'Inapima kasi...'}</p><p className="mt-1 text-[11px] text-emerald-800">{completed === 0 ? 'Hesabu ya nyuma ya makadirio imeanza.' : 'Hupungua kila sekunde; makadirio huboreshwa bila kurudisha muda nyuma.'}</p></div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-emerald-50 p-3"><p className="text-xs text-emerald-700">Zimekamilika</p><p className="mt-1 text-xl font-bold text-emerald-900">{completed}</p></div>
            <div className="rounded-xl bg-blue-50 p-3"><p className="text-xs text-blue-700">Zinazoandaliwa</p><p className="mt-1 text-xl font-bold text-blue-900">{busy && completed < students.length ? 1 : 0}</p></div>
            <div className="col-span-2 rounded-xl bg-amber-50 p-3 sm:col-span-1"><p className="text-xs text-amber-700">Zilizobaki</p><p className="mt-1 text-xl font-bold text-amber-900">{Math.max(0, students.length - completed - (busy && completed < students.length ? 1 : 0))}</p></div>
          </div>
          {busy && <div className="mt-5"><div className="flex justify-between text-xs font-semibold text-slate-600"><span>Kuunganisha ZIP</span><span>{zipPercent}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${zipPercent}%` }} /></div></div>}
          {error && <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
          <div className="mt-6 flex flex-wrap gap-3">
            <button onClick={downloadZip} disabled={!zipBlob} className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300">Pakua ZIP {zipBlob ? 'Sasa' : 'baada ya kukamilika'}</button>
            <button onClick={() => navigate('/dashboard/reports')} className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50">Rudi kwenye Ripoti</button>
          </div>
          <p className="mt-4 text-xs text-slate-500">Kila mwanafunzi atakuwa na PDF yake ndani ya ZIP. Pia ZIP itakuwa na PDF moja ya darasa zima. Usifunge ukurasa huu hadi maandalizi yakamilike.</p>
        </section>
      </main>
      <div className="fixed left-[-1100px] top-0 z-[-1] w-[1000px] pointer-events-none" aria-hidden="true">
        {students[index] && <ReportPreview key={students[index].student_number || index} student={students[index]} exam={payload.exam} form={payload.form} year={payload.year} onBack={() => undefined} batchMode />}
      </div>
    </AppLayout>
  )
}
