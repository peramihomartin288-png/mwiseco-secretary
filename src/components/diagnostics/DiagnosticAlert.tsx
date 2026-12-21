import type { AppDiagnostic } from '../../lib/diagnostics'

interface DiagnosticAlertProps {
  diagnostic: AppDiagnostic
  onDismiss?: () => void
}

export default function DiagnosticAlert({ diagnostic, onDismiss }: DiagnosticAlertProps) {
  const palette = diagnostic.severity === 'warning'
    ? {
        shell: 'border-amber-200 bg-amber-50 text-amber-950',
        icon: 'bg-amber-100 text-amber-700',
        label: 'Tahadhari',
        button: 'text-amber-800 hover:bg-amber-100',
      }
    : diagnostic.severity === 'info'
      ? {
          shell: 'border-sky-200 bg-sky-50 text-sky-950',
          icon: 'bg-sky-100 text-sky-700',
          label: 'Taarifa',
          button: 'text-sky-800 hover:bg-sky-100',
        }
      : {
          shell: 'border-rose-200 bg-rose-50 text-rose-950',
          icon: 'bg-rose-100 text-rose-700',
          label: 'Hitilafu',
          button: 'text-rose-800 hover:bg-rose-100',
        }

  return (
    <section
      role={diagnostic.severity === 'error' ? 'alert' : 'status'}
      aria-live={diagnostic.severity === 'error' ? 'assertive' : 'polite'}
      className={`rounded-2xl border p-4 sm:p-5 shadow-sm ${palette.shell}`}
    >
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${palette.icon}`}>
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.3 3.9 2.8 17.2A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider opacity-70">{palette.label}</span>
            <span className="text-[10px] opacity-60">{diagnostic.module}</span>
          </div>
          <h3 className="text-sm font-extrabold sm:text-base">{diagnostic.title}</h3>
          <p className="mt-1 text-sm leading-6 opacity-90">{diagnostic.summary}</p>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-current/10 bg-white/60 p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wide opacity-60">Chanzo kinachowezekana</p>
              <p className="mt-1 text-xs leading-5">{diagnostic.probableCause}</p>
            </div>
            <div className="rounded-xl border border-current/10 bg-white/60 p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wide opacity-60">Hatua ya kuchukua</p>
              <p className="mt-1 text-xs leading-5">{diagnostic.recommendedAction}</p>
            </div>
          </div>

          <details className="mt-3 rounded-xl border border-current/10 bg-white/50 px-3 py-2">
            <summary className="cursor-pointer text-xs font-bold">Maelezo ya kiufundi</summary>
            <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
              <div>
                <dt className="font-bold opacity-60">Kitendo</dt>
                <dd className="break-words">{diagnostic.action}</dd>
              </div>
              {diagnostic.code && (
                <div>
                  <dt className="font-bold opacity-60">Msimbo wa kosa</dt>
                  <dd className="break-all font-mono">{diagnostic.code}</dd>
                </div>
              )}
              {diagnostic.status && (
                <div>
                  <dt className="font-bold opacity-60">HTTP status</dt>
                  <dd>{diagnostic.status}</dd>
                </div>
              )}
              {diagnostic.technicalMessage && (
                <div className="sm:col-span-2">
                  <dt className="font-bold opacity-60">Ujumbe wa kiufundi</dt>
                  <dd className="break-words font-mono">{diagnostic.technicalMessage}</dd>
                </div>
              )}
              {diagnostic.hint && (
                <div className="sm:col-span-2">
                  <dt className="font-bold opacity-60">Kidokezo kutoka database</dt>
                  <dd className="break-words">{diagnostic.hint}</dd>
                </div>
              )}
            </dl>
          </details>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] opacity-70">
            <span className="font-mono">Rejea: {diagnostic.id}</span>
            <time dateTime={diagnostic.occurredAt}>
              {new Date(diagnostic.occurredAt).toLocaleString('sw-TZ')}
            </time>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Funga taarifa ya hitilafu"
            className={`rounded-lg p-1.5 text-lg leading-none transition ${palette.button}`}
          >
            ×
          </button>
        )}
      </div>
    </section>
  )
}
