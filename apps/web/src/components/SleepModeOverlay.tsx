import { useEffect, useState } from 'react'
import { useStore } from '@/store'
import ConstellationBackdrop from './ConstellationBackdrop'

export default function SleepModeOverlay({
  showPicker,
  onClosePicker,
}: {
  showPicker: boolean
  onClosePicker: () => void
}) {
  const { sleepMode, setSleepMode, setMovieVolume } = useStore()
  const [nowText, setNowText] = useState(() => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
  const [remainingText, setRemainingText] = useState('')

  useEffect(() => {
    const id = setInterval(() => {
      setNowText(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
      if (sleepMode.active && sleepMode.endsAt && !sleepMode.starlight) {
        const diffMs = sleepMode.endsAt - Date.now()
        if (diffMs <= 0) {
          // Pause active video cleanly and enter starlight
          const vid = document.querySelector('.video-container video') as HTMLVideoElement | null
          if (vid && !vid.paused) vid.pause()
          setSleepMode({ active: true, endsAt: null, starlight: true })
          setMovieVolume(1)
        } else {
          if (diffMs < 20000) {
            const ratio = Math.max(0.05, diffMs / 20000)
            const curVol = useStore.getState().movieVolume
            setMovieVolume(Math.min(curVol, ratio))
          }
          const mins = Math.floor(diffMs / 60000)
          const secs = Math.floor((diffMs % 60000) / 1000)
          setRemainingText(`${mins}:${String(secs).padStart(2, '0')}`)
        }
      }
    }, 1000)
    return () => clearInterval(id)
  }, [sleepMode, setMovieVolume, setSleepMode])

  const startTimer = (minutes: number) => {
    if (minutes === 0) {
      const vid = document.querySelector('.video-container video') as HTMLVideoElement | null
      if (vid && !vid.paused) vid.pause()
      setSleepMode({ active: true, endsAt: null, starlight: true })
    } else {
      setSleepMode({ active: true, endsAt: Date.now() + minutes * 60 * 1000, starlight: false })
    }
    onClosePicker()
  }

  return (
    <>
      {/* Sleep timer picker modal */}
      {showPicker && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(23,37,54,0.82)', backdropFilter: 'blur(10px)' }}
          onClick={(e) => { if (e.target === e.currentTarget) onClosePicker() }}
        >
          <div className="card card-gold max-w-sm w-full p-6 space-y-4 anim-scale-in">
            <div className="flex items-center justify-between">
              <div>
                <span className="eyebrow">FALL ASLEEP TOGETHER</span>
                <h3 className="font-display text-xl font-semibold" style={{ color: 'var(--text)' }}>
                  Starlight Sleep Timer
                </h3>
              </div>
              <button onClick={onClosePicker} className="text-sm" style={{ color: 'var(--muted)' }}>✕</button>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
              Gently fades the movie out and switches to a starry night screen while keeping your Voice / FaceCam call alive.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: '15 minutes', mins: 15 },
                { label: '30 minutes', mins: 30 },
                { label: '60 minutes', mins: 60 },
                { label: 'Starlight Now 🌙', mins: 0 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  onClick={() => startTimer(opt.mins)}
                  className="py-2.5 px-3 rounded-full text-xs font-semibold transition-colors"
                  style={{
                    background: opt.mins === 0 ? 'var(--burgundy)' : 'var(--elevated)',
                    color: '#f7f1e8',
                    border: '1px solid var(--border)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {sleepMode.active && (
              <button
                onClick={() => { setSleepMode({ active: false, endsAt: null, starlight: false }); onClosePicker() }}
                className="w-full py-2 rounded-full text-xs"
                style={{ color: 'var(--red)', border: '1px solid rgba(248,113,113,0.3)' }}
              >
                Cancel Active Sleep Timer
              </button>
            )}
          </div>
        </div>
      )}

      {/* Subtle countdown badge while timer is ticking */}
      {sleepMode.active && !sleepMode.starlight && remainingText && (
        <div
          className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full text-[11px] font-medium glass"
          style={{ border: '1px solid var(--border)', color: 'var(--gold)' }}
        >
          🌙 Sleep fade in {remainingText}
        </div>
      )}

      {/* Full Starlight Night Overlay (keeps Voice/FaceCam alive underneath) */}
      {sleepMode.starlight && (
        <div
          className="absolute inset-0 z-30 flex flex-col items-center justify-center p-6 text-center anim-fade-in overflow-hidden"
          style={{ background: 'linear-gradient(180deg, #0d1623 0%, #172536 60%, #261829 100%)' }}
        >
          <ConstellationBackdrop className="absolute inset-0 w-full h-full opacity-95" />
          <div className="relative z-10 space-y-3 max-w-sm">
            <span className="eyebrow">STARLIGHT MODE · CALL STILL ACTIVE</span>
            <div className="font-display text-5xl font-semibold" style={{ color: '#c6a56b' }}>{nowText}</div>
            <h3 className="font-display text-2xl font-semibold text-[#f7f1e8]">
              Goodnight, Saddiq &amp; Addaulat
            </h3>
            <p className="font-handwritten text-2xl" style={{ color: '#d9a6a8' }}>
              “Still right here on the call with you.”
            </p>
            <div className="pt-4">
              <button
                onClick={() => setSleepMode({ active: false, endsAt: null, starlight: false })}
                className="btn-champagne px-6 py-2 text-xs"
              >
                Wake Cinema ☀
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
