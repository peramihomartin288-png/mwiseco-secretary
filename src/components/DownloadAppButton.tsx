import { useEffect, useState } from 'react'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export default function DownloadAppButton() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [isInstalled, setIsInstalled] = useState(false)
  const [showGuide, setShowGuide] = useState(false)

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    const previouslyInstalled = localStorage.getItem('mwiseco-pwa-installed') === '1'
    setIsInstalled(standalone || previouslyInstalled)

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }

    const handleInstalled = () => {
      localStorage.setItem('mwiseco-pwa-installed', '1')
      setIsInstalled(true)
      setInstallPrompt(null)
      setShowGuide(false)
    }

    const displayMode = window.matchMedia('(display-mode: standalone)')
    const handleDisplayModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) setIsInstalled(true)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleInstalled)
    displayMode.addEventListener?.('change', handleDisplayModeChange)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleInstalled)
      displayMode.removeEventListener?.('change', handleDisplayModeChange)
    }
  }, [])

  const handleInstall = async () => {
    if (!installPrompt) {
      setShowGuide((visible) => !visible)
      return
    }

    try {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      if (choice.outcome === 'accepted') {
        localStorage.setItem('mwiseco-pwa-installed', '1')
        setIsInstalled(true)
      }
    } finally {
      setInstallPrompt(null)
    }
  }

  if (isInstalled) return null

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleInstall}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-3 text-sm font-extrabold text-white shadow-lg shadow-emerald-900/20 transition-all hover:-translate-y-0.5 hover:from-emerald-600 hover:to-teal-600 focus:outline-none focus:ring-4 focus:ring-emerald-300"
        aria-label="Download App"
      >
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 3v12m0 0l-4-4m4 4l4-4M5 17v2a2 2 0 002 2h10a2 2 0 002-2v-2" />
        </svg>
        Download App
      </button>
      {showGuide && (
        <div className="max-w-sm rounded-xl border border-white/20 bg-slate-950/40 p-3 text-xs leading-relaxed text-white">
          <p className="font-bold">Jinsi ya kusakinisha MWISECO Secretary</p>
          <p className="mt-1">Fungua menyu ya kivinjari (⋮ au Share), kisha chagua “Install app” au “Add to Home Screen”. Baada ya kusakinisha, fungua app kupitia alama yake kwenye simu.</p>
          <button type="button" onClick={() => setShowGuide(false)} className="mt-2 font-bold text-emerald-200 underline">Funga maelekezo</button>
        </div>
      )}
    </div>
  )
}
