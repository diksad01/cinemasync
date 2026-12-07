import { useEffect, useRef, useState } from 'react'
import { getSocket } from '@/hooks/useSocket'
import { useStore } from '@/store'

declare global {
  interface Window {
    YT?: any
    onYouTubeIframeAPIReady?: () => void
  }
}

let ytApiPromise: Promise<any> | null = null

function loadYouTubeApi(): Promise<any> {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT)
  if (ytApiPromise) return ytApiPromise

  ytApiPromise = new Promise((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.()
      resolve(window.YT)
    }
    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]')
    if (!existing) {
      const tag = document.createElement('script')
      tag.src = 'https://www.youtube.com/iframe_api'
      document.head.appendChild(tag)
    }
  })
  return ytApiPromise
}

export default function YouTubePlayer({ videoId }: { videoId: string }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<any>(null)
  const isSyncingRef = useRef(false)
  const lastTimeRef = useRef(0)
  const [needsTap, setNeedsTap] = useState(false)

  const {
    controlMode,
    hostId,
    movieVolume,
    autoDuck,
    isPartnerSpeaking,
    clockOffsetMs,
    socketVersion,
  } = useStore()

  // Apply volume & auto-ducking
  useEffect(() => {
    const p = playerRef.current
    if (!p || typeof p.setVolume !== 'function') return
    const eff = isPartnerSpeaking && autoDuck ? movieVolume * 0.65 : movieVolume
    p.setVolume(Math.round(eff * 100))
  }, [movieVolume, autoDuck, isPartnerSpeaking])

  useEffect(() => {
    let destroyed = false
    const socket = getSocket()

    loadYouTubeApi().then((YT) => {
      if (destroyed || !containerRef.current) return

      const el = document.createElement('div')
      containerRef.current.innerHTML = ''
      containerRef.current.appendChild(el)

      const player = new YT.Player(el, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 0,
          playsinline: 1,
          modestbranding: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            const eff = useStore.getState().movieVolume * 100
            player.setVolume(Math.round(eff))
          },
          onStateChange: (event: { data: number }) => {
            if (isSyncingRef.current || !socket) return
            const state = useStore.getState()
            if (state.controlMode === 'host' && state.hostId !== socket.id) return

            const t = player.getCurrentTime?.() || 0
            // 1 = PLAYING, 2 = PAUSED, 3 = BUFFERING
            if (event.data === 1) {
              setNeedsTap(false)
              socket.emit('sync_play', { currentTime: t })
            } else if (event.data === 2) {
              socket.emit('sync_pause', { currentTime: t })
            } else if (event.data === 3) {
              if (Math.abs(t - lastTimeRef.current) > 2.2) {
                socket.emit('sync_seek', { currentTime: t })
              }
            }
            lastTimeRef.current = t
          },
        },
      })
      playerRef.current = player
    })

    // Detect seek during playback via polling
    const seekInterval = setInterval(() => {
      const p = playerRef.current
      if (!p || typeof p.getCurrentTime !== 'function' || isSyncingRef.current || !socket) return
      const cur = p.getCurrentTime()
      const state = p.getPlayerState?.()
      if (state === 1 && Math.abs(cur - lastTimeRef.current) > 2.8) {
        const store = useStore.getState()
        if (store.controlMode !== 'host' || store.hostId === socket.id) {
          socket.emit('sync_seek', { currentTime: cur })
        }
      }
      lastTimeRef.current = cur
    }, 1000)

    if (!socket) {
      return () => {
        destroyed = true
        clearInterval(seekInterval)
        playerRef.current?.destroy?.()
      }
    }

    const handlePlay = ({ currentTime, serverTime }: { currentTime: number; serverTime?: number }) => {
      const p = playerRef.current
      if (!p || typeof p.playVideo !== 'function') return
      isSyncingRef.current = true
      let target = currentTime
      if (serverTime) {
        const latency = Math.max(0, (Date.now() + clockOffsetMs - serverTime) / 1000)
        if (latency < 5) target += latency
      }
      if (Math.abs((p.getCurrentTime?.() || 0) - target) > 1.5) {
        p.seekTo(target, true)
      }
      p.playVideo()
      setTimeout(() => {
        if (p.getPlayerState?.() !== 1) setNeedsTap(true)
        isSyncingRef.current = false
      }, 600)
    }

    const handlePause = ({ currentTime }: { currentTime: number }) => {
      const p = playerRef.current
      if (!p || typeof p.pauseVideo !== 'function') return
      isSyncingRef.current = true
      p.pauseVideo()
      if (Math.abs((p.getCurrentTime?.() || 0) - currentTime) > 1.2) {
        p.seekTo(currentTime, true)
      }
      setTimeout(() => { isSyncingRef.current = false }, 400)
    }

    const handleSeek = ({ currentTime }: { currentTime: number }) => {
      const p = playerRef.current
      if (!p || typeof p.seekTo !== 'function') return
      isSyncingRef.current = true
      p.seekTo(currentTime, true)
      setTimeout(() => { isSyncingRef.current = false }, 400)
    }

    socket.on('sync_play', handlePlay)
    socket.on('sync_pause', handlePause)
    socket.on('sync_seek', handleSeek)

    return () => {
      destroyed = true
      clearInterval(seekInterval)
      socket.off('sync_play', handlePlay)
      socket.off('sync_pause', handlePause)
      socket.off('sync_seek', handleSeek)
      playerRef.current?.destroy?.()
      playerRef.current = null
    }
  }, [videoId, controlMode, hostId, clockOffsetMs, socketVersion])

  return (
    <div className="relative w-full h-full bg-black">
      <div ref={containerRef} className="w-full h-full" />
      {needsTap && (
        <button
          onClick={() => {
            playerRef.current?.playVideo?.()
            setNeedsTap(false)
          }}
          className="absolute inset-0 m-auto w-56 h-12 rounded-full flex items-center justify-center gap-2 font-semibold text-sm shadow-2xl z-20"
          style={{ background: 'rgba(6,8,15,0.9)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }}
        >
          ▶ Tap to Play YouTube
        </button>
      )}
    </div>
  )
}
