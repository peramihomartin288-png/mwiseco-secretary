import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import AppLayout from '../../components/layout/AppLayout'
import ReportPreview, { preloadReportExportData } from './ReportPreview'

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
    const finish = (error?: Error) => {
      if (settled) return
      settled = true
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
let reportFontsReady: Promise<FontFaceSet> | null = null
const yieldToBrowser = () => new Promise<void>(resolve => window.setTimeout(resolve, 0))

async function waitForReportAssets(element: HTMLElement): Promise<void> {
  if (document.fonts?.ready) {
    reportFontsReady ??= document.fonts.ready
    await reportFontsReady
  }
  const images = Array.from(element.querySelectorAll('img'))
  await Promise.all(images.map(image => {
    if (image.complete) return Promise.resolve()
    return new Promise<void>(resolve => {
      const done = () => resolve()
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
  const exceedsStudentLimit = students.length > 100
  const [index, setIndex] = useState(0)
  const [completed, setCompleted] = useState(0)
  const [zipPercent, setZipPercent] = useState(0)
  const [status, setStatus] = useState('Inaandaa ukurasa wa export...')
  const [error, setError] = useState('')
  const [zipBlob, setZipBlob] = useState<Blob | null>(null)
  const [busy, setBusy] = useState(true)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [retryCount, setRetryCount] = useState(0)
  const [preloadedData, setPreloadedData] = useState<any>(null)
  const startedAtRef = useRef(0)
  const downloadUrlRef = useRef<string | null>(null)

  useEffect(() => {
    if (!payload || !students.length || !payload.exam || !payload.form || !payload.year) {
      setError('Taarifa za darasa hazijapatikana. Rudi kwenye ripoti uchague darasa tena.')
      setBusy(false)
      return
    }
    if (students.length > 100) {
      setError('Kikomo ni wanafunzi 100 kwa ZIP moja. Punguza idadi ya wanafunzi kisha jaribu tena.')
      setBusy(false)
      return
    }

    let cancelled = false
    setBusy(true)
    setCompleted(0)
    setZipPercent(0)
    setZipBlob(null)
    setPreloadedData(null)
    setError('')
    setIndex(0)
    setElapsedSeconds(0)
    setStatus('Inaandaa maandalizi ya ripoti...')
    startedAtRef.current = Date.now()
    const timer = window.setInterval(() => {
      if (startedAtRef.current) setElapsedSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000))
    }, 1000)
    const run = async () => {
      try {
        setStatus('Inapakia injini za PDF/ZIP na kuandaa taarifa za darasa kwa pamoja...')
        const [, preparedReportData] = await Promise.all([
          Promise.all(LIBRARIES.map(src => loadScript(src))),
          preloadReportExportData(payload.form, payload.exam, payload.year),
        ])
        if (cancelled) return
        setPreloadedData(preparedReportData)
        if (!window.html2canvas || !window.jspdf?.jsPDF || !window.JSZip) throw new Error('Maktaba za PDF/ZIP hazijapatikana.')

        const zip = new window.JSZip()
        const JsPDF = window.jspdf.jsPDF
        const combined = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })

        for (let i = 0; i < students.length; i++) {
          if (cancelled) return
          setStatus(`Inaandaa ripoti ya ${students[i].student_name || students[i].student_number} (${i + 1}/${students.length})...`)
          setIndex(i)
          await yieldToBrowser()

          let element: HTMLElement | null = null
          setStatus(`Inasubiri taarifa za ripoti ya ${students[i].student_name || students[i].student_number}...`)
          while (!element) {
            if (cancelled) return
            const expectedStudent = String(students[i].student_number || students[i].student_name || '').trim()
            element = Array.from(document.querySelectorAll<HTMLElement>('[data-report-ready="true"]'))
              .find(node => String(node.getAttribute('data-report-student') || '').trim() === expectedStudent) ?? null
            if (!element) await wait(150)
          }
          await waitForReportAssets(element)

          const canvas = await window.html2canvas(element, {
            scale: 3, useCORS: true, allowTaint: false, backgroundColor: '#ffffff',
            logging: false, windowWidth: 794, width: 794, imageTimeout: 0,
            onclone: (clonedDocument: Document) => {
              const clonedReport = clonedDocument.querySelector<HTMLElement>('[data-report-ready="true"]')
              if (clonedReport) {
                clonedReport.style.boxSizing = 'border-box'
                clonedReport.style.display = 'block'
                clonedReport.style.width = '210mm'
                clonedReport.style.minWidth = '210mm'
                clonedReport.style.maxWidth = '210mm'
                // Override print CSS that fixes the preview to exactly 297mm.
                // The PDF capture must measure the full natural content height first.
                clonedReport.style.setProperty('height', 'auto', 'important')
                clonedReport.style.setProperty('min-height', '0', 'important')
                clonedReport.style.setProperty('max-height', 'none', 'important')
                clonedReport.style.setProperty('overflow', 'visible', 'important')
                clonedReport.style.setProperty('padding', '9mm 10mm', 'important')
                clonedReport.style.setProperty('display', 'block', 'important')
                clonedReport.querySelectorAll<HTMLElement>('*').forEach(child => {
                  child.style.setProperty('max-height', 'none', 'important')
                  child.style.setProperty('overflow', 'visible', 'important')
                  child.style.setProperty('flex-shrink', '1', 'important')
                })
                clonedReport.querySelectorAll<HTMLElement>('table, tr, td, th').forEach(node => {
                  node.style.setProperty('height', 'auto', 'important')
                })
                clonedReport.querySelectorAll<HTMLElement>('table').forEach(table => {
                  table.style.width = '100%'
                  table.style.maxWidth = '100%'
                  table.style.tableLayout = 'fixed'
                })
                clonedReport.querySelectorAll<HTMLElement>('td, th').forEach(cell => {
                  cell.style.boxSizing = 'border-box'
                  cell.style.textAlign = (cell as HTMLTableCellElement).cellIndex === 1 ? 'left' : 'center'
                  cell.style.verticalAlign = 'middle'
                  cell.style.paddingTop = '4px'
                  cell.style.paddingBottom = '4px'
                  cell.style.lineHeight = '1.3'
                  cell.style.overflowWrap = 'anywhere'
                  cell.style.wordBreak = 'normal'
                })
              }
            },
          })
          // Fit the complete rendered report onto one A4 page without cropping
          // or distorting its aspect ratio. This also captures content that used
          // to overflow below the fixed 297mm preview height.
          const pageCanvas = document.createElement('canvas')
          pageCanvas.width = 2480
          pageCanvas.height = 3508
          const pageContext = pageCanvas.getContext('2d')
          if (!pageContext) throw new Error('Imeshindikana kuandaa ukurasa wa PDF.')
          pageContext.fillStyle = '#ffffff'
          pageContext.fillRect(0, 0, pageCanvas.width, pageCanvas.height)
          const fitScale = Math.min(pageCanvas.width / canvas.width, pageCanvas.height / canvas.height)
          const fittedWidth = canvas.width * fitScale
          const fittedHeight = canvas.height * fitScale
          pageContext.drawImage(canvas, (pageCanvas.width - fittedWidth) / 2, (pageCanvas.height - fittedHeight) / 2, fittedWidth, fittedHeight)
          const pageImage = pageCanvas.toDataURL('image/jpeg', 0.90)
          pageCanvas.width = 1
          pageCanvas.height = 1
          const pdf = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
          pdf.addImage(pageImage, 'JPEG', 0, 0, 210, 297, undefined, 'FAST')
          if (i > 0) combined.addPage()
          combined.addImage(pageImage, 'JPEG', 0, 0, 210, 297, undefined, 'FAST')

          const student = students[i]
          const filename = `${String(i + 1).padStart(3, '0')}_${safeFilePart(student.student_name)}_${safeFilePart(student.student_number)}.pdf`
          zip.file(filename, pdf.output('blob'))
          canvas.width = 1
          canvas.height = 1
          setCompleted(i + 1)
          await yieldToBrowser()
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
        setZipPercent(100)
        setStatus('ZIP imekamilika. Iko tayari kupakuliwa.')
      } catch (err: any) {
        if (!cancelled) {
          const message = err?.message || 'Imeshindikana kuandaa ZIP.'
          setError(message)
          setStatus('Maandalizi yamesimama kutokana na hitilafu.')
        }
      } finally {
        if (!cancelled) setBusy(false)
      }
    }
    run()
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [payload, students, retryCount])

  useEffect(() => () => {
    if (downloadUrlRef.current) URL.revokeObjectURL(downloadUrlRef.current)
  }, [])

  const progress = students.length ? Math.round((completed / students.length) * 100) : 0
  const formatDuration = (seconds: number) => {
    const safe = Math.max(0, Math.floor(seconds))
    const hours = Math.floor(safe / 3600)
    const minutes = Math.floor((safe % 3600) / 60)
    const secs = safe % 60
    return hours > 0 ? `${hours} saa ${minutes} dk` : minutes > 0 ? `${minutes} dk ${secs} sek` : `${secs} sek`
  }

  const downloadZip = () => {
    if (!zipBlob || !payload) return
    const url = downloadUrlRef.current || URL.createObjectURL(zipBlob)
    downloadUrlRef.current = url
    const link = document.createElement('a')
    link.href = url
    link.download = `Ripoti_Darasa_${safeFilePart(payload.form)}_${payload.year}.zip`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  if (!payload || !students.length || exceedsStudentLimit) return (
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
      <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-900 px-5 py-6 text-white sm:px-8 sm:py-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-200">MWISECO · Secretary</p>
                <h1 className="mt-2 text-2xl font-black sm:text-3xl">Pakua ripoti za darasa</h1>
                <p className="mt-2 text-sm text-blue-100">{payload.form} · {payload.exam} · {payload.year}</p>
              </div>
              <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-cyan-100">PDF → ZIP</span>
            </div>
            <div className="mt-6 flex flex-wrap gap-2 text-xs font-semibold text-blue-100">
              <span className="rounded-lg bg-white/10 px-3 py-2">{students.length} wanafunzi</span>
              <span className="rounded-lg bg-white/10 px-3 py-2">PDF ya kila mwanafunzi</span>
              <span className="rounded-lg bg-white/10 px-3 py-2">PDF moja ya darasa</span>
            </div>
          </div>

          <div className="grid gap-4 p-5 sm:grid-cols-[1fr_230px] sm:p-8">
            <div>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-500">Maendeleo ya maandalizi</p>
                  <p className="mt-1 text-4xl font-black tracking-tight text-indigo-950">{progress}%</p>
                </div>
                <p className="pb-1 text-sm font-bold tabular-nums text-slate-600">{completed} / {students.length}</p>
              </div>
              <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-600 transition-all duration-300" style={{ width: `${progress}%` }} />
              </div>
              <div className="mt-5 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${error ? 'bg-red-500' : zipBlob ? 'bg-emerald-500' : 'animate-pulse bg-indigo-500'}`} />
                  <p className="text-xs font-bold uppercase tracking-wide text-indigo-900">Hali ya mfumo</p>
                </div>
                <p className="mt-2 text-sm font-semibold leading-6 text-slate-800" aria-live="polite">{status}</p>
                {busy && completed < students.length && <p className="mt-2 text-xs text-slate-600">Anayeandaliwa sasa: <strong>{students[index]?.student_name || students[index]?.student_number || 'Mwanafunzi'}</strong></p>}
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 p-3"><p className="text-xs text-slate-500">Zimekamilika</p><p className="mt-1 text-2xl font-black text-emerald-700">{completed}</p></div>
                <div className="rounded-xl border border-slate-200 p-3"><p className="text-xs text-slate-500">Inayoandaliwa</p><p className="mt-1 text-2xl font-black text-indigo-700">{busy && completed < students.length ? 1 : 0}</p></div>
                <div className="rounded-xl border border-slate-200 p-3"><p className="text-xs text-slate-500">Zilizobaki</p><p className="mt-1 text-2xl font-black text-amber-700">{Math.max(0, students.length - completed - (busy && completed < students.length ? 1 : 0))}</p></div>
                <div className="rounded-xl border border-slate-200 p-3"><p className="text-xs text-slate-500">Muda uliopita</p><p className="mt-1 text-lg font-black tabular-nums text-slate-800">{formatDuration(elapsedSeconds)}</p></div>
              </div>
              {busy && <div className="mt-5 rounded-xl border border-slate-200 p-4">
                <div className="flex justify-between text-xs font-bold text-slate-600"><span>Kuunganisha faili za ZIP</span><span>{zipPercent}%</span></div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${zipPercent}%` }} /></div>
              </div>}
              {error && <div role="alert" className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4">
                <p className="text-sm font-bold text-red-900">Hitilafu imetokea</p>
                <p className="mt-1 break-words text-sm text-red-800">{error}</p>
                <button onClick={() => setRetryCount(value => value + 1)} className="mt-3 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-800">Jaribu tena kutengeneza ZIP</button>
              </div>}
              {zipBlob && <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-sm font-bold text-emerald-900">ZIP iko tayari</p>
                <p className="mt-1 text-xs text-emerald-800">Faili lina PDF {students.length} za wanafunzi pamoja na PDF moja ya darasa zima.</p>
              </div>}
            </div>

            <aside className="rounded-2xl bg-slate-50 p-4 sm:p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Yaliyomo kwenye ZIP</p>
              <div className="mt-4 space-y-3">
                <div className="flex items-center gap-3 rounded-xl bg-white p-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-100 text-sm font-black text-indigo-800">PDF</span><div><p className="text-sm font-bold text-slate-800">Ripoti binafsi</p><p className="text-xs text-slate-500">{students.length} faili</p></div></div>
                <div className="flex items-center gap-3 rounded-xl bg-white p-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-emerald-100 text-sm font-black text-emerald-800">PDF</span><div><p className="text-sm font-bold text-slate-800">Ripoti ya darasa</p><p className="text-xs text-slate-500">Faili 1 la pamoja</p></div></div>
              </div>
              <div className="mt-5 border-t border-slate-200 pt-4">
                <p className="text-xs leading-5 text-slate-600">Ubora wa PDF unabaki A4, picha ya JPEG High Quality na kiwango cha scale 3.</p>
                <p className="mt-2 text-xs leading-5 text-slate-600">Hakuna kikomo cha muda kilichowekwa. Acha ukurasa wazi hadi ZIP ikamilike.</p>
              </div>
            </aside>
          </div>

          <div className="flex flex-wrap gap-3 border-t border-slate-200 bg-white px-5 py-5 sm:px-8">
            <button onClick={downloadZip} disabled={!zipBlob} className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300">Pakua ZIP {zipBlob ? 'sasa' : 'baada ya kukamilika'}</button>
            <button onClick={() => navigate('/dashboard/reports')} className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50">{busy ? 'Sitisha na urudi' : 'Rudi kwenye ripoti'}</button>
          </div>
        </section>
      </main>
      <div className="fixed left-[-1100px] top-0 z-[-1] w-[1000px] pointer-events-none" aria-hidden="true">
        {students[index] && <ReportPreview key={students[index].student_number || index} student={students[index]} exam={payload.exam} form={payload.form} year={payload.year} onBack={() => undefined} batchMode preloadedData={preloadedData} />}
      </div>
    </AppLayout>
  )
}
