import { useEffect } from 'react'

export function useCursorGlow() {
  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(pointer: fine)')
    if (!mq.matches) return

    let glow = document.getElementById('cursor-glow')
    if (!glow) {
      glow = document.createElement('div')
      glow.id = 'cursor-glow'
      document.body.appendChild(glow)
    }

    let targetX = 0, targetY = 0
    let currentX = 0, currentY = 0
    let raf: number | null = null

    const loop = () => {
      const dx = targetX - currentX
      const dy = targetY - currentY
      currentX += dx * 0.14
      currentY += dy * 0.14
      glow!.style.transform = `translate3d(${currentX}px, ${currentY}px, 0) translate(-50%, -50%)`
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
        raf = null
        return
      }
      raf = requestAnimationFrame(loop)
    }

    const onMove = (e: MouseEvent) => {
      targetX = e.clientX
      targetY = e.clientY
      glow!.style.opacity = '1'
      if (raf === null) {
        raf = requestAnimationFrame(loop)
      }
    }

    const onLeave = () => {
      glow!.style.opacity = '0'
    }

    document.addEventListener('mousemove', onMove, { passive: true })
    document.addEventListener('mouseleave', onLeave)

    return () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseleave', onLeave)
      if (raf !== null) cancelAnimationFrame(raf)
      glow?.remove()
    }
  }, [])
}
