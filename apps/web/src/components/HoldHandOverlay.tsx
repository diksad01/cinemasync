import { useEffect, useRef } from 'react'
import { useStore } from '@/store'

export default function HoldHandOverlay() {
  const handHolders = useStore((s) => s.handHolders)
  const prevBothRef = useRef(false)

  const bothHolding = handHolders.length >= 2
  const oneHolding = handHolders.length === 1

  useEffect(() => {
    if (bothHolding && !prevBothRef.current) {
      try {
        navigator.vibrate?.([40, 60, 40])
      } catch {}
    }
    prevBothRef.current = bothHolding
  }, [bothHolding])

  if (!oneHolding && !bothHolding) return null

  return (
    <>
      {bothHolding && (
        <div
          className="absolute inset-0 pointer-events-none z-20 animate-pulse"
          style={{
            boxShadow: 'inset 0 0 85px rgba(198,165,107,0.42), inset 0 0 42px rgba(217,166,168,0.35)',
          }}
        />
      )}

      <div
        className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full shadow-2xl pointer-events-none anim-scale-in flex items-center gap-2"
        style={{
          background: bothHolding
            ? 'linear-gradient(135deg, rgba(118,47,70,0.92), rgba(23,37,54,0.94))'
            : 'rgba(23,37,54,0.88)',
          border: '1px solid rgba(198,165,107,0.45)',
          color: '#f7f1e8',
        }}
      >
        <span>🫶</span>
        {bothHolding ? (
          <span className="font-handwritten text-xl" style={{ color: '#d9a6a8' }}>
            Holding hands across the miles…
          </span>
        ) : (
          <span className="text-xs font-medium" style={{ color: '#c6a56b' }}>
            {handHolders[0]} is reaching for your hand — hold 🫶
          </span>
        )}
      </div>
    </>
  )
}
