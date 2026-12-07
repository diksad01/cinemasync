import type { PlayerAdapter } from './types'

export const tubiAdapter: PlayerAdapter = {
  name: 'Tubi',
  matches: (host) => /tubitv\.com$/i.test(host),
  findVideo: () => {
    const vids = Array.from(document.querySelectorAll('video')) as HTMLVideoElement[]
    return vids.sort((a, b) => (b.duration || 0) - (a.duration || 0))[0] || null
  },
  isAdPlaying: () => !!document.querySelector('[data-test-id="ad-countdown"], .web-ad-break, [class*="AdCountdown"]'),
  play: (vid) => { vid.play().catch(() => {}) },
  pause: (vid) => { vid.pause() },
  seek: (vid, seconds) => { vid.currentTime = seconds },
  getCurrentTime: (vid) => vid.currentTime || 0,
  getDuration: (vid) => vid.duration || 0,
}
