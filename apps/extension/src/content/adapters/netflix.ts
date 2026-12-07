import type { PlayerAdapter } from './types'

function injectNetflixBridge() {
  if (document.getElementById('sw-nf-bridge-script')) return
  try {
    const script = document.createElement('script')
    script.id = 'sw-nf-bridge-script'
    script.src = chrome.runtime.getURL('netflix-bridge.js')
    ;(document.head || document.documentElement).appendChild(script)
  } catch {}
}

export const netflixAdapter: PlayerAdapter = {
  name: 'Netflix',
  matches: (host) => /netflix\.com$/i.test(host),
  findVideo: () => {
    injectNetflixBridge()
    const vids = Array.from(document.querySelectorAll('video')) as HTMLVideoElement[]
    return vids.find((v) => v.readyState >= 1 && v.duration > 30) || vids[0] || null
  },
  isAdPlaying: () => !!document.querySelector('[data-uia="ads-info-container"], .watch-video--ads-playing'),
  play: (vid) => {
    injectNetflixBridge()
    window.postMessage({ type: 'SW_NF_PLAY' }, '*')
    if (vid.paused) vid.play().catch(() => {})
  },
  pause: () => {
    injectNetflixBridge()
    window.postMessage({ type: 'SW_NF_PAUSE' }, '*')
  },
  seek: (_vid, seconds) => {
    injectNetflixBridge()
    window.postMessage({ type: 'SW_NF_SEEK', time: seconds }, '*')
  },
  getCurrentTime: (vid) => vid.currentTime || 0,
  getDuration: (vid) => vid.duration || 0,
}
