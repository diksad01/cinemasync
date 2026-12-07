import { useEffect, useState } from 'react'
import { useStore } from '@/store'

export default function TouchpointOverlay() {
  const lastTouchpoint = useStore((s) => s.lastTouchpoint)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!lastTouchpoint) return
    setVisible(true)
    const t = setTimeout(() => setVisible(false), 3800)
    return () => clearTimeout(t)
  }, [lastTouchpoint?.at])

  if (!visible || !lastTouchpoint) return null

  return (
    <div
      className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 px-5 py-2.5 rounded-full shadow-2xl pointer-events-none anim-scale-in flex items-center gap-2.5"
      style={{
        background: 'linear-gradient(135deg, rgba(23,37,54,0.94), rgba(58,31,50,0.94))',
        border: '1px solid rgba(198,165,107,0.45)',
      }}
    >
      <span className="text-lg">{lastTouchpoint.emoji}</span>
      <div className="flex items-baseline gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: '#c6a56b' }}>
          {lastTouchpoint.from}
        </span>
        <span className="font-handwritten text-xl leading-none" style={{ color: '#d9a6a8' }}>
          “{lastTouchpoint.label}”
        </span>
      </div>
    </div>
  )
}
