import type { PlayerAdapter } from './types'

export const universalAdapter: PlayerAdapter = {
  name: 'Universal',
  matches: () => true,
  findVideo: () => {
    const vids = Array.from(document.querySelectorAll('video')) as HTMLVideoElement[]
    if (!vids.length) return null
    const scored = vids
      .map((v) => {
        const r = v.getBoundingClientRect()
        const area = r.width * r.height
        const hasDur = v.duration > 0 || v.readyState >= 1 ? 1_000_000 : 0
        return { v, score: area + hasDur }
      })
      .sort((a, b) => b.score - a.score)
    return scored[0]?.v || null
  },
  isAdPlaying: () => false,
  play: (vid) => { vid.play().catch(() => {}) },
  pause: (vid) => { vid.pause() },
  seek: (vid, seconds) => { vid.currentTime = seconds },
  getCurrentTime: (vid) => vid.currentTime || 0,
  getDuration: (vid) => vid.duration || 0,
}
