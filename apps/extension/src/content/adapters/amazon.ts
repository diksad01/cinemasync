import type { PlayerAdapter } from './types'

export const amazonAdapter: PlayerAdapter = {
  name: 'Amazon Prime',
  matches: (host, path) =>
    /primevideo\.com$/i.test(host) || (/amazon\./i.test(host) && /\/gp\/video|\/dp\//i.test(path)),
  findVideo: () => {
    const container = document.querySelector('.webPlayerSDKContainer, .dv-player-fullscreen, [data-testid="web-player"]')
    const vids = Array.from((container || document).querySelectorAll('video')) as HTMLVideoElement[]
    // Prime often mounts a hidden pre-roll / preview video; pick the main visible one with longest duration
    const visible = vids.filter((v) => {
      const rect = v.getBoundingClientRect()
      return rect.width > 200 && rect.height > 120
    })
    const pool = visible.length ? visible : vids
    return pool.sort((a, b) => (b.duration || 0) - (a.duration || 0))[0] || null
  },
  isAdPlaying: () => {
    const adBadge = document.querySelector('.atvwebplayersdk-ad-timer-text, .ad-countdown, [data-testid="ad-badge"]')
    return !!(adBadge && adBadge.textContent && adBadge.textContent.trim().length > 0)
  },
  play: (vid) => { vid.play().catch(() => {}) },
  pause: (vid) => { vid.pause() },
  seek: (vid, seconds) => { vid.currentTime = seconds },
  getCurrentTime: (vid) => vid.currentTime || 0,
  getDuration: (vid) => vid.duration || 0,
}
