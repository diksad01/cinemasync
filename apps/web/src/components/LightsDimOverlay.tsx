import { useEffect, useState } from 'react'
import { useStore } from '@/store'
import ConstellationBackdrop from './ConstellationBackdrop'

function playWarmChord() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    ;[261.63, 329.63, 392.0, 493.88].forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.04, now + idx * 0.08)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.4)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.08)
      osc.stop(now + 1.45)
    })
  } catch {}
}

export default function LightsDimOverlay({ onComplete }: { onComplete?: () => void }) {
  const { lightsDimAt, setLightsDimAt } = useStore()
  const [step, setStep] = useState<number | null>(null)

  useEffect(() => {
    if (!lightsDimAt) {
      setStep(null)
      return
    }
    setStep(3)
    playWarmChord()
    const t1 = setTimeout(() => setStep(2), 1000)
    const t2 = setTimeout(() => setStep(1), 2000)
    const t3 = setTimeout(() => {
      setStep(0)
      onComplete?.()
    }, 3000)
    const t4 = setTimeout(() => {
      setLightsDimAt(null)
      setStep(null)
    }, 4100)

    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      clearTimeout(t3)
      clearTimeout(t4)
    }
  }, [lightsDimAt])

  if (!lightsDimAt || step === null) return null

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center p-6 anim-fade-in overflow-hidden"
      style={{ background: 'linear-gradient(135deg, rgba(23,37,54,0.96) 0%, rgba(58,31,50,0.96) 100%)' }}
    >
      <ConstellationBackdrop className="absolute inset-0 w-full h-full opacity-90" />
      <div className="relative z-10 text-center space-y-3 anim-scale-in">
        <span className="eyebrow">PRIVATE SCREENING STARTING</span>
        <div className="font-display text-6xl sm:text-7xl font-semibold" style={{ color: '#c6a56b' }}>
          {step === 0 ? '🎬' : step}
        </div>
        <p className="font-handwritten text-2xl sm:text-3xl" style={{ color: '#d9a6a8' }}>
          {step === 0 ? 'Enjoy the show, Saddiq & Addaulat.' : 'Lights dimming… settle in together.'}
        </p>
      </div>
    </div>
  )
}
