import { useEffect, useState } from 'react'
import { useStore } from '@/store'
import { getSocket } from '@/hooks/useSocket'

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    ;[523.25, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.08, now + idx * 0.14)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.4)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.14)
      osc.stop(now + idx * 0.14 + 0.42)
    })
  } catch {}
}

export default function IntermissionOverlay() {
  const intermission = useStore((s) => s.intermission)
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (!intermission?.active) {
      setElapsed(0)
      return
    }
    const update = () => setElapsed(Math.max(0, Math.floor((Date.now() - intermission.startedAt) / 1000)))
    update()
    const id = setInterval(update, 1000)
    return () => clearInterval(id)
  }, [intermission?.active, intermission?.startedAt])

  if (!intermission?.active) return null

  const mins = Math.floor(elapsed / 60)
  const secs = elapsed % 60

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center p-6 anim-fade-in"
      style={{ background: 'rgba(6,8,15,0.82)', backdropFilter: 'blur(14px)' }}
    >
      <div className="card card-gold max-w-sm w-full p-6 text-center anim-scale-in">
        <div className="text-4xl mb-3">🍿</div>
        <h3 className="font-bold text-lg mb-1" style={{ color: 'var(--gold)' }}>Intermission</h3>
        <p className="text-sm mb-2" style={{ color: 'var(--text)' }}>
          {intermission.byName}: {intermission.reason}
        </p>
        <p className="font-mono text-2xl font-bold mb-5" style={{ color: 'var(--cyan)' }}>
          {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
        </p>
        <button
          onClick={() => {
            playChime()
            getSocket()?.emit('intermission_end')
          }}
          className="btn-primary w-full py-2.5 text-sm"
        >
          I’m Back — Resume ▶
        </button>
      </div>
    </div>
  )
}
