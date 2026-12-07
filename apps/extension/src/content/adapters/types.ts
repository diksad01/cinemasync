export interface PlayerAdapter {
  name: string
  matches: (host: string, path: string) => boolean
  findVideo: () => HTMLVideoElement | null
  isAdPlaying: () => boolean
  play: (vid: HTMLVideoElement) => void
  pause: (vid: HTMLVideoElement) => void
  seek: (vid: HTMLVideoElement, seconds: number) => void
  getCurrentTime: (vid: HTMLVideoElement) => number
  getDuration: (vid: HTMLVideoElement) => number
}
