import { useEffect, useState } from 'react'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export default function DownloadAppButton() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [isInstalled, setIsInstalled] = useState(false)
  const [isPromptReady, setIsPromptReady] = useState(false)

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (window.navigator as Navigator & { standalone?: boolean }).standalone === true

    setIsInstalled(standalone)

    // Chrome/Edge dispatch this event only when the PWA meets the browser's
    // installability requirements. Keep the event for the user's button tap.
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
      setIsPromptReady(true)
    }

    const handleInstalled = () => {
      setIsInstalled(true)
      setInstallPrompt(null)
      setIsPromptReady(false)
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
    // A native Install / Cancel sheet can only be opened with the browser-
    // supplied beforeinstallprompt event; websites cannot manufacture it.
    if (!installPrompt) {
      window.alert('Usakinishaji wa moja kwa moja haujapatikana kwenye browser hii bado. Hakikisha unatumia Chrome na ukurasa umepakia kikamilifu, kisha jaribu tena.')
      return
    }

    const promptEvent = installPrompt
    setInstallPrompt(null)
    setIsPromptReady(false)

    try {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice
      if (choice.outcome === 'accepted') setIsInstalled(true)
    } catch (error) {
      console.error('PWA install prompt failed:', error)
    }
  }

  if (isInstalled) return null

  return (
    <button
      type="button"
      onClick={handleInstall}
      aria-label="Download App"
      aria-disabled={!isPromptReady}
      className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-3 text-sm font-extrabold text-white shadow-lg shadow-emerald-900/20 transition-all hover:-translate-y-0.5 hover:from-emerald-600 hover:to-teal-600 focus:outline-none focus:ring-4 focus:ring-emerald-300"
    >
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 3v12m0 0l-4-4m4 4l4-4M5 17v2a2 2 0 002 2h10a2 2 0 002-2v-2" />
      </svg>
      Download App
    </button>
  )
}
