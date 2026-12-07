import { useEffect, useState } from 'react'
import { useStore } from '@/store'

function playHeartbeatChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(440, now)
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.15)
    gain.gain.setValueAtTime(0.06, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.36)
  } catch {}
}

export default function PokeOverlay() {
  const lastPoke = useStore((s) => s.lastPoke)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!lastPoke) return
    setVisible(true)
    playHeartbeatChime()
    const t = setTimeout(() => setVisible(false), 3200)
    return () => clearTimeout(t)
  }, [lastPoke?.at])

  if (!visible || !lastPoke) return null

  return (
    <>
      {/* Soft edge pulse */}
      <div
        className="absolute inset-0 pointer-events-none z-20 animate-pulse"
        style={{ boxShadow: 'inset 0 0 65px rgba(240,192,96,0.45)' }}
      />
      <div
        className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-full text-xs font-bold shadow-2xl anim-scale-in pointer-events-none"
        style={{ background: 'rgba(6,8,15,0.9)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }}
      >
        💛 {lastPoke.from} nudged you — look!
      </div>
    </>
  )
}
