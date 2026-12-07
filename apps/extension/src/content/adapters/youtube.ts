import type { PlayerAdapter } from './types'

export const youtubeAdapter: PlayerAdapter = {
  name: 'YouTube',
  matches: (host) => /youtube\.com$/i.test(host),
  findVideo: () => {
    const yt = document.querySelector('video.html5-main-video') as HTMLVideoElement | null
    if (yt) return yt
    return (document.querySelector('video') as HTMLVideoElement | null)
  },
  isAdPlaying: () => {
    const player = document.querySelector('#movie_player')
    return !!player && player.classList.contains('ad-showing')
  },
  play: (vid) => { vid.play().catch(() => {}) },
  pause: (vid) => { vid.pause() },
  seek: (vid, seconds) => { vid.currentTime = seconds },
  getCurrentTime: (vid) => vid.currentTime || 0,
  getDuration: (vid) => vid.duration || 0,
}
