import { useRef, useState, useEffect, useMemo } from 'react'
import type Hls from 'hls.js'
import { apiUrl } from '@/lib/api'
import { useStore } from '@/store'
import { getSocket } from '@/hooks/useSocket'
import { useVideoSync } from '@/hooks/useVideoSync'
import { resumeActiveCinemaAudio, type StreamStatus } from '@/hooks/useCinemaStream'
import { parseSrtToVtt, shiftVttTimestamps, createVttBlobUrl } from '@/lib/subtitles'
import YouTubePlayer from './YouTubePlayer'

function isYouTubeUrl(url: string) {
  return /youtube\.com\/watch|youtube\.com\/embed|youtube\.com\/shorts|youtu\.be\//i.test(url)
}

function extractYouTubeId(url: string) {
  const m = url.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([a-zA-Z0-9_-]{11})/)
  return m ? m[1] : null
}

function isHlsUrl(url: string) {
  return /\.m3u8(\?|$|#)/i.test(url)
}

function isVimeoUrl(url: string) {
  return /vimeo\.com\/\d+/i.test(url)
}

interface VideoPlayerProps {
  onOpenSource?: () => void
  onStopStream?: () => void
  onStartLocalStream?: (file: File, videoEl: HTMLVideoElement) => void
  streamError?: string | null
  streamStatus?: StreamStatus
  onRetryStream?: () => void
}

export default function VideoPlayer({
  onOpenSource,
  onStopStream,
  onStartLocalStream,
  streamError,
  streamStatus,
  onRetryStream,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const liveVideoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const subInputRef = useRef<HTMLInputElement>(null)
  const dualFileInputRef = useRef<HTMLInputElement>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout>>()

  const {
    videoUrl,
    videoType,
    activeStream,
    remoteCinemaStream,
    localCinemaStream,
    movieVolume,
    setMovieVolume,
    autoDuck,
    isPartnerSpeaking,
    bufferingUsers,
    subtitle,
    setSubtitle,
    localFileRequest,
    setLocalFileRequest,
  } = useStore()

  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [showControls, setShowControls] = useState(true)
  const [showSubMenu, setShowSubMenu] = useState(false)
  const [needsStreamTap, setNeedsStreamTap] = useState(false)
  const [viewerMuted, setViewerMuted] = useState(false)
  const [hasLiveFrames, setHasLiveFrames] = useState(false)
  const [showSlowReconnect, setShowSlowReconnect] = useState(false)
  const [dualLocalUrl, setDualLocalUrl] = useState<string | null>(null)
  const [dualFileName, setDualFileName] = useState<string>('')

  const isLocalHostStreaming = activeStream?.mode === 'local' && !!localCinemaStream
  const isLocalHostMode = videoType === 'local_host' || isLocalHostStreaming || !!localFileRequest
  const isViewerLiveStream = (!!remoteCinemaStream || !!activeStream) && !localCinemaStream && !isLocalHostMode
  const isScreenHostPreview = activeStream?.mode === 'screen' && !!localCinemaStream && !isLocalHostMode
  const isLiveWebRTC = isViewerLiveStream || isScreenHostPreview

  const onStartLocalStreamRef = useRef(onStartLocalStream)
  onStartLocalStreamRef.current = onStartLocalStream

  // Sync HTML5 video for direct/HLS/dual_local playback (local-host uses WebRTC stream instead)
  useVideoSync(videoRef, !isLiveWebRTC && !isLocalHostMode && videoType !== 'youtube' && videoType !== 'iframe')

  // Handle host starting live local file stream when localFileRequest is queued
  useEffect(() => {
    if (!localFileRequest || !videoRef.current || !onStartLocalStreamRef.current) return
    const file = localFileRequest
    setLocalFileRequest(null)
    onStartLocalStreamRef.current(file, videoRef.current)
  }, [localFileRequest, setLocalFileRequest])

  // Clear dual local blob when videoUrl changes away from dual_local
  useEffect(() => {
    if (videoType !== 'dual_local' && dualLocalUrl) {
      URL.revokeObjectURL(dualLocalUrl)
      setDualLocalUrl(null)
      setDualFileName('')
    }
  }, [videoType, videoUrl])

  // Track whether decoded remote WebRTC frames have arrived
  useEffect(() => {
    setHasLiveFrames(false)
    setShowSlowReconnect(false)
    const vid = liveVideoRef.current
    if (!vid || !isViewerLiveStream) return

    const checkFrames = () => {
      if (vid.videoWidth > 0 || vid.readyState >= 2) {
        setHasLiveFrames(true)
        setShowSlowReconnect(false)
      }
    }
    checkFrames()
    vid.addEventListener('loadeddata', checkFrames)
    vid.addEventListener('playing', checkFrames)
    vid.addEventListener('resize', checkFrames)
    return () => {
      vid.removeEventListener('loadeddata', checkFrames)
      vid.removeEventListener('playing', checkFrames)
      vid.removeEventListener('resize', checkFrames)
    }
  }, [isViewerLiveStream, remoteCinemaStream, activeStream?.hostId])

  // Show reconnect prompt if no frames arrive within 6 seconds
  useEffect(() => {
    if (!isViewerLiveStream || hasLiveFrames) {
      setShowSlowReconnect(false)
      return
    }
    const t = setTimeout(() => setShowSlowReconnect(true), 6000)
    return () => clearTimeout(t)
  }, [isViewerLiveStream, hasLiveFrames, remoteCinemaStream, activeStream?.hostId])

  // Attach live WebRTC stream (viewer or screen-share host preview)
  useEffect(() => {
    const vid = liveVideoRef.current
    const stream = isViewerLiveStream ? remoteCinemaStream : isScreenHostPreview ? localCinemaStream : null
    if (!vid || !stream) return

    vid.srcObject = stream
    vid.playsInline = true
    if (isScreenHostPreview) {
      vid.muted = true // avoid host audio echo
      vid.play().catch(() => {})
      setNeedsStreamTap(false)
      setViewerMuted(false)
    } else {
      vid.muted = false
      const eff = isPartnerSpeaking && autoDuck ? movieVolume * 0.65 : movieVolume
      vid.volume = Math.max(0, Math.min(1, eff))
      vid.play()
        .then(() => {
          if (vid.muted || vid.volume === 0) {
            setNeedsStreamTap(true)
            setViewerMuted(true)
          } else {
            setNeedsStreamTap(false)
            setViewerMuted(false)
          }
        })
        .catch(() => {
          // Mobile browsers block unmuted autoplay — start muted right away so video plays immediately
          vid.muted = true
          vid.play().catch(() => {})
          setNeedsStreamTap(true)
          setViewerMuted(true)
        })
    }

    const onVolChange = () => {
      if (!isScreenHostPreview) {
        setViewerMuted(vid.muted || vid.volume === 0)
        if (vid.muted) setNeedsStreamTap(true)
      }
    }
    vid.addEventListener('volumechange', onVolChange)
    return () => vid.removeEventListener('volumechange', onVolChange)
  }, [isViewerLiveStream, isScreenHostPreview, remoteCinemaStream, localCinemaStream])

  // Auto-resume live viewer <video> if mobile OS pauses it when Voice/FaceCam grabs mic/camera
  useEffect(() => {
    const vid = liveVideoRef.current
    if (!vid || !isViewerLiveStream || !remoteCinemaStream) return

    let timers: ReturnType<typeof setTimeout>[] = []
    const clearTimers = () => {
      timers.forEach(clearTimeout)
      timers = []
    }

    const tryResume = () => {
      if (!vid.paused || !vid.srcObject) return
      const eff = isPartnerSpeaking && autoDuck ? movieVolume * 0.65 : movieVolume
      vid.volume = Math.max(0, Math.min(1, eff))
      vid.play().catch((err) => {
        if (err?.name === 'NotAllowedError') {
          vid.muted = true
          vid.play().catch(() => {})
          setNeedsStreamTap(true)
        }
      })
    }

    const onPause = () => {
      clearTimers()
      timers = [
        setTimeout(tryResume, 120),
        setTimeout(tryResume, 450),
        setTimeout(tryResume, 1100),
      ]
    }
    const onPlaying = () => clearTimers()
    const onVisibility = () => {
      if (!document.hidden) tryResume()
    }

    vid.addEventListener('pause', onPause)
    vid.addEventListener('playing', onPlaying)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearTimers()
      vid.removeEventListener('pause', onPause)
      vid.removeEventListener('playing', onPlaying)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [isViewerLiveStream, remoteCinemaStream, isPartnerSpeaking, autoDuck, movieVolume])

  // Update live viewer volume + auto-ducking
  useEffect(() => {
    if (!liveVideoRef.current || !isViewerLiveStream) return
    const eff = isPartnerSpeaking && autoDuck ? movieVolume * 0.65 : movieVolume
    liveVideoRef.current.volume = Math.max(0, Math.min(1, eff))
  }, [movieVolume, isPartnerSpeaking, autoDuck, isViewerLiveStream])

  // Determine source URL for direct/HLS/dual_local
  const effectiveDirectUrl = useMemo(() => {
    if (isLocalHostMode) return null // assigned as blob URL by useCinemaStream
    if (videoType === 'dual_local') return dualLocalUrl
    if (!videoUrl) return null
    if (videoUrl.startsWith('/')) return apiUrl(videoUrl)
    if (videoUrl.startsWith('blob:')) return videoUrl
    // Don't double-proxy HLS manifests unless needed
    if (isHlsUrl(videoUrl)) return videoUrl
    return apiUrl(`/api/proxy?url=${encodeURIComponent(videoUrl)}`)
  }, [videoUrl, videoType, dualLocalUrl, isLocalHostMode])

  // Attach HLS or direct source
  useEffect(() => {
    const vid = videoRef.current
    if (!vid || isLiveWebRTC || isLocalHostMode) return

    if (hlsRef.current) {
      hlsRef.current.destroy()
      hlsRef.current = null
    }

    if (!effectiveDirectUrl) {
      if (videoType !== 'dual_local') {
        vid.removeAttribute('src')
      }
      return
    }

    let cancelled = false
    if (videoUrl && isHlsUrl(videoUrl)) {
      if (vid.canPlayType('application/vnd.apple.mpegurl')) {
        vid.src = effectiveDirectUrl
      } else {
        import('hls.js')
          .then(({ default: HlsLib }) => {
            if (cancelled) return
            if (HlsLib.isSupported()) {
              const hls = new HlsLib({ enableWorker: true, lowLatencyMode: false })
              hls.loadSource(effectiveDirectUrl)
              hls.attachMedia(vid)
              hlsRef.current = hls
            } else {
              vid.src = effectiveDirectUrl
            }
          })
          .catch(() => {
            if (!cancelled) vid.src = effectiveDirectUrl
          })
      }
    } else {
      vid.src = effectiveDirectUrl
    }

    return () => {
      cancelled = true
      if (hlsRef.current) {
        hlsRef.current.destroy()
        hlsRef.current = null
      }
    }
  }, [effectiveDirectUrl, videoUrl, isLiveWebRTC, isLocalHostMode, videoType])

  // Track video playback events (including finite seekable fallback for large MKV/MP4)
  useEffect(() => {
    const vid = videoRef.current
    if (!vid) return
    const readDur = () => {
      if (Number.isFinite(vid.duration) && vid.duration > 0) return vid.duration
      if (vid.seekable && vid.seekable.length > 0) {
        const end = vid.seekable.end(vid.seekable.length - 1)
        if (Number.isFinite(end) && end > 0) return end
      }
      return 0
    }
    const onTime = () => {
      setCurrentTime(vid.currentTime)
      const d = readDur()
      if (d > 0) setDuration(d)
    }
    const onDur = () => setDuration(readDur())
    const onPlay = () => setPlaying(true)
    const onPause = () => { setPlaying(false); setShowControls(true) }

    onDur()
    setCurrentTime(vid.currentTime || 0)
    setPlaying(!vid.paused)

    vid.addEventListener('timeupdate', onTime)
    vid.addEventListener('loadedmetadata', onDur)
    vid.addEventListener('durationchange', onDur)
    vid.addEventListener('progress', onDur)
    vid.addEventListener('canplay', onDur)
    vid.addEventListener('play', onPlay)
    vid.addEventListener('pause', onPause)
    return () => {
      vid.removeEventListener('timeupdate', onTime)
      vid.removeEventListener('loadedmetadata', onDur)
      vid.removeEventListener('durationchange', onDur)
      vid.removeEventListener('progress', onDur)
      vid.removeEventListener('canplay', onDur)
      vid.removeEventListener('play', onPlay)
      vid.removeEventListener('pause', onPause)
    }
  }, [videoUrl, effectiveDirectUrl, isLocalHostStreaming, localFileRequest])

  // Subtle Ambilight sampling via direct DOM update (avoids React re-renders during playback)
  useEffect(() => {
    const targetVid = isLiveWebRTC ? liveVideoRef.current : videoRef.current
    if (!targetVid) return
    const canvas = document.createElement('canvas')
    canvas.width = 8
    canvas.height = 8
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return

    const id = setInterval(() => {
      if (document.hidden || targetVid.readyState < 2 || targetVid.paused || !containerRef.current) return
      try {
        ctx.drawImage(targetVid, 0, 0, 8, 8)
        const data = ctx.getImageData(0, 0, 8, 8).data
        let r = 0, g = 0, b = 0, count = 0
        for (let i = 0; i < data.length; i += 4) {
          r += data[i]; g += data[i + 1]; b += data[i + 2]; count++
        }
        r = Math.round(r / count)
        g = Math.round(g / count)
        b = Math.round(b / count)
        containerRef.current.style.boxShadow = `inset 0 0 90px rgba(${r}, ${g}, ${b}, 0.28)`
      } catch {
        // Cross-origin frame — keep default gold glow
      }
    }, 2000)

    return () => clearInterval(id)
  }, [isLiveWebRTC, effectiveDirectUrl, isLocalHostStreaming])

  // Build shifted VTT blob URL for subtitles
  const subtitleUrl = useMemo(() => {
    if (!subtitle?.enabled || !subtitle.rawVtt) return null
    const shifted = shiftVttTimestamps(subtitle.rawVtt, subtitle.offset || 0)
    return createVttBlobUrl(shifted)
  }, [subtitle?.enabled, subtitle?.rawVtt, subtitle?.offset])

  useEffect(() => {
    return () => {
      if (subtitleUrl) URL.revokeObjectURL(subtitleUrl)
    }
  }, [subtitleUrl])

  const handleSubtitleUpload = async (file: File) => {
    const text = await file.text()
    const vtt = parseSrtToVtt(text)
    setSubtitle({ name: file.name, rawVtt: vtt, offset: 0, fontSize: 'md', enabled: true })
    getSocket()?.emit('subtitle_sync', { name: file.name, vttContent: vtt })
    setShowSubMenu(false)
  }

  const resetHideTimer = () => {
    setShowControls(true)
    clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setShowControls(false), 3000)
  }

  const togglePlay = () => {
    const vid = videoRef.current
    if (!vid) return
    resumeActiveCinemaAudio(vid).catch(() => {})
    vid.paused ? vid.play().catch(() => {}) : vid.pause()
  }

  const seek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const vid = videoRef.current
    if (!vid) return
    vid.currentTime = parseFloat(e.target.value)
  }

  const fullscreen = () => {
    const el = document.querySelector('.video-container') as HTMLElement
    if (el?.requestFullscreen) el.requestFullscreen().catch(() => {})
    else if ((videoRef.current as any)?.webkitEnterFullscreen) (videoRef.current as any).webkitEnterFullscreen()
    else if ((liveVideoRef.current as any)?.webkitEnterFullscreen) (liveVideoRef.current as any).webkitEnterFullscreen()
  }

  const fmt = (s: number) => {
    if (!isFinite(s)) return '0:00'
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const sec = Math.floor(s % 60)
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
  }

  const bufferingNames = Object.values(bufferingUsers || {})
  const pct = duration ? (currentTime / duration) * 100 : 0
  const ytId = videoUrl && isYouTubeUrl(videoUrl) ? extractYouTubeId(videoUrl) : null
  const isGenericIframe = !isLiveWebRTC && !isLocalHostStreaming && !ytId && (videoType === 'iframe' || (!!videoUrl && isVimeoUrl(videoUrl)))

  const subFontClass = subtitle?.fontSize === 'lg' ? 'text-lg' : subtitle?.fontSize === 'sm' ? 'text-xs' : 'text-sm'

  // Empty state (when not hosting local stream, not viewing live stream, and no videoUrl)
  if (!videoUrl && !isLiveWebRTC && !isLocalHostStreaming && videoType !== 'dual_local' && videoType !== 'local_host' && !localFileRequest) {
    return (
      <div className="flex-1 flex items-center justify-center h-full px-4 anim-fade-in">
        <div className="text-center max-w-md">
          <div
            className="w-20 h-20 rounded-2xl mx-auto mb-5 flex items-center justify-center text-4xl"
            style={{ background: 'var(--gold-glow)', border: '1px solid var(--gold-border)' }}
          >
            🎬
          </div>
          <p className="font-semibold text-base mb-1" style={{ color: 'var(--text)' }}>Ready for Movie Night</p>
          <p className="text-xs mb-5 leading-relaxed" style={{ color: 'var(--muted)' }}>
            Share your laptop screen, stream a downloaded movie instantly, or paste a YouTube / HLS link.
          </p>
          {onOpenSource && (
            <button onClick={onOpenSource} className="btn-primary px-6 py-2.5 text-sm">
              + Choose What to Watch
            </button>
          )}
        </div>
      </div>
    )
  }

  // Live WebRTC Viewer or Screen-Share Host Preview
  if (isLiveWebRTC) {
    return (
      <div
        ref={containerRef}
        className="video-container flex-1 h-full flex flex-col bg-black relative anim-fade-in overflow-hidden"
        style={{ boxShadow: 'inset 0 0 90px rgba(240, 192, 96, 0.14)' }}
        onMouseMove={resetHideTimer}
        onMouseEnter={() => setShowControls(true)}
      >
        <video
          ref={liveVideoRef}
          autoPlay
          playsInline
          muted={isScreenHostPreview || needsStreamTap}
          onLoadedData={() => setHasLiveFrames(true)}
          onPlaying={() => setHasLiveFrames(true)}
          className="flex-1 w-full h-full object-contain bg-black"
        />

        {/* LIVE badge */}
        <div className="absolute top-3 left-3 z-10 flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold glass"
          style={{ border: '1px solid rgba(255,255,255,0.12)' }}
        >
          <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: '#ef4444' }} />
          <span style={{ color: 'var(--text)' }}>
            {isScreenHostPreview ? `Sharing: ${activeStream?.title || 'Screen'}` : `LIVE · ${activeStream?.hostName || 'Partner'}`}
          </span>
        </div>

        {/* Viewer connection / frame status card while waiting for video */}
        {!isScreenHostPreview && !hasLiveFrames && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 z-20 pointer-events-none px-4">
            <div
              className="px-4 py-2.5 rounded-2xl text-xs font-medium text-center glass pointer-events-auto"
              style={{ border: '1px solid rgba(198,165,107,0.35)', color: 'var(--ink)' }}
            >
              <p className="mb-1">
                {streamStatus === 'failed'
                  ? `Could not connect directly to ${activeStream?.hostName || 'Partner'}'s stream.`
                  : streamStatus === 'reconnecting'
                  ? 'Reconnecting video...'
                  : `Connecting to ${activeStream?.hostName || 'Partner'}'s stream...`}
              </p>
              {(streamStatus === 'failed' || showSlowReconnect) && onRetryStream && (
                <button
                  onClick={onRetryStream}
                  className="mt-1.5 px-4 py-1.5 rounded-full text-xs font-semibold"
                  style={{ background: 'linear-gradient(135deg, var(--gold), var(--gold-hover))', color: '#172536' }}
                >
                  🔄 Reconnect Stream
                </button>
              )}
            </div>
          </div>
        )}

        {/* Mobile Safari / Chrome Tap-to-Unmute / Watch & Hear */}
        {!isScreenHostPreview && needsStreamTap && (
          <button
            onClick={() => {
              const vid = liveVideoRef.current
              if (!vid) return
              vid.muted = false
              const eff = isPartnerSpeaking && autoDuck ? movieVolume * 0.65 : movieVolume
              vid.volume = Math.max(0, Math.min(1, eff || 0.9))
              if (movieVolume === 0) setMovieVolume(0.9)
              setNeedsStreamTap(false)
              setViewerMuted(false)
              vid.play().catch((err) => {
                if (err?.name === 'NotAllowedError') {
                  setNeedsStreamTap(true)
                  setViewerMuted(true)
                } else {
                  vid.muted = true
                  vid.play().catch(() => {})
                }
              })
            }}
            className="absolute bottom-14 left-1/2 -translate-x-1/2 px-5 h-11 rounded-full flex items-center justify-center gap-2 font-bold text-xs shadow-2xl z-30 anim-gold-pulse whitespace-nowrap"
            style={{ background: 'linear-gradient(135deg, var(--gold), var(--gold-hover))', color: 'var(--bg)' }}
          >
            {hasLiveFrames ? '🔊 Tap for Sound' : '🎬 Tap to Watch & Hear'}
          </button>
        )}

        {/* Warn if host stream actually contains 0 audio tracks */}
        {!isScreenHostPreview && hasLiveFrames && remoteCinemaStream && remoteCinemaStream.getAudioTracks().length === 0 && (
          <div
            className="absolute top-3 right-3 z-20 px-3 py-1 rounded-full text-[11px] font-medium glass"
            style={{ border: '1px solid rgba(248,113,113,0.4)', color: 'var(--red)' }}
          >
            🔇 No audio from host
          </div>
        )}

        {/* Host screen share audio warning */}
        {isScreenHostPreview && streamError && (
          <div
            className="absolute top-12 left-3 right-3 sm:right-auto sm:max-w-md z-20 px-3 py-1.5 rounded-xl text-[11px] font-medium glass"
            style={{ border: '1px solid rgba(248,113,113,0.45)', color: 'var(--red)' }}
          >
            ⚠ {streamError}
          </div>
        )}

        {/* Controls */}
        <div
          className="absolute bottom-0 left-0 right-0 glass px-4 py-3 transition-all duration-300 flex items-center gap-3 z-10"
          style={{ opacity: showControls ? 1 : 0, pointerEvents: showControls ? 'auto' : 'none' }}
        >
          {isScreenHostPreview && onStopStream && (
            <button
              onClick={onStopStream}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold"
              style={{ background: 'rgba(255,96,96,0.18)', color: 'var(--red)', border: '1px solid rgba(255,96,96,0.35)' }}
            >
              Stop Sharing
            </button>
          )}
          {!isScreenHostPreview && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const vid = liveVideoRef.current
                  if (!vid) return
                  const nextMuted = !vid.muted
                  vid.muted = nextMuted
                  if (!nextMuted) {
                    const eff = isPartnerSpeaking && autoDuck ? movieVolume * 0.65 : movieVolume
                    vid.volume = Math.max(0, Math.min(1, eff || 0.9))
                    if (movieVolume === 0) setMovieVolume(0.9)
                    setNeedsStreamTap(false)
                    vid.play().catch(() => {})
                  }
                  setViewerMuted(nextMuted)
                }}
                className="px-2 py-1 rounded-lg text-xs font-semibold"
                style={{
                  background: viewerMuted ? 'rgba(248,113,113,0.2)' : 'rgba(255,255,255,0.08)',
                  color: viewerMuted ? 'var(--red)' : 'var(--ink)',
                  border: '1px solid rgba(255,255,255,0.14)',
                }}
                title={viewerMuted ? 'Tap to Unmute' : 'Mute'}
              >
                {viewerMuted ? '🔇 Unmute' : '🔊'}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={movieVolume}
                onChange={(e) => {
                  const v = parseFloat(e.target.value)
                  setMovieVolume(v)
                  if (liveVideoRef.current && v > 0 && liveVideoRef.current.muted) {
                    liveVideoRef.current.muted = false
                    setViewerMuted(false)
                    setNeedsStreamTap(false)
                  }
                }}
                className="w-20 h-1 appearance-none rounded-full cursor-pointer"
                style={{ background: `linear-gradient(to right, var(--gold) ${movieVolume * 100}%, rgba(255,255,255,0.15) ${movieVolume * 100}%)` }}
              />
              {onRetryStream && (
                <button
                  onClick={onRetryStream}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium ml-1"
                  style={{ background: 'rgba(255,255,255,0.08)', color: 'var(--ink)', border: '1px solid rgba(255,255,255,0.14)' }}
                >
                  🔄 Reconnect
                </button>
              )}
            </div>
          )}
          <button onClick={fullscreen} className="ml-auto text-sm px-2 py-1 rounded interactive" style={{ color: 'var(--text)' }}>⛶</button>
        </div>
      </div>
    )
  }

  // YouTube IFrame Player API
  if (ytId) {
    return (
      <div className="video-container flex-1 h-full bg-black relative anim-fade-in">
        <YouTubePlayer videoId={ytId} />
      </div>
    )
  }

  // Generic embed (Archive.org, Vimeo)
  if (isGenericIframe && videoUrl) {
    return (
      <div className="video-container flex-1 h-full bg-black flex items-center justify-center anim-fade-in">
        <iframe
          src={videoUrl}
          className="w-full h-full"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          style={{ border: 'none' }}
        />
      </div>
    )
  }

  // Dual local file picker prompt when partner hasn't selected their matching local file yet
  if (videoType === 'dual_local' && !dualLocalUrl) {
    return (
      <div className="flex-1 flex items-center justify-center h-full px-4 anim-fade-in">
        <input
          ref={dualFileInputRef}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) {
              setDualFileName(f.name)
              setDualLocalUrl(URL.createObjectURL(f))
            }
          }}
        />
        <div className="card card-gold p-6 max-w-md text-center">
          <div className="text-4xl mb-3">📂</div>
          <h3 className="font-bold text-base mb-1" style={{ color: 'var(--text)' }}>Dual Local Sync Mode</h3>
          <p className="text-xs mb-4" style={{ color: 'var(--muted)' }}>
            Select your copy of <span style={{ color: 'var(--gold)' }}>{videoUrl || 'the movie'}</span> from your device. Zero upload — only timestamps sync!
          </p>
          <button onClick={() => dualFileInputRef.current?.click()} className="btn-primary px-6 py-2.5 text-sm">
            Pick Movie File
          </button>
        </div>
      </div>
    )
  }

  // Standard HTML5 / HLS / Live-Host-Local <video> player
  return (
    <div
      ref={containerRef}
      className={`video-container flex-1 h-full flex flex-col bg-black relative overflow-hidden ${subFontClass}`}
      style={{ boxShadow: 'inset 0 0 90px rgba(240, 192, 96, 0.14)' }}
      onMouseMove={resetHideTimer}
      onMouseEnter={() => setShowControls(true)}
      onClick={(e) => {
        if ((e.target as HTMLElement).tagName === 'VIDEO') togglePlay()
      }}
    >
      <input
        ref={subInputRef}
        type="file"
        accept=".srt,.vtt"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleSubtitleUpload(f)
        }}
      />

      <video
        ref={videoRef}
        className="flex-1 w-full h-full object-contain bg-black cursor-pointer"
        playsInline
        crossOrigin={effectiveDirectUrl && (effectiveDirectUrl.includes('/api/proxy') || effectiveDirectUrl.includes('/api/stream')) ? 'anonymous' : undefined}
      >
        {subtitleUrl && subtitle?.enabled && (
          <track key={subtitleUrl} kind="subtitles" src={subtitleUrl} srcLang="en" label={subtitle.name} default />
        )}
      </video>

      {/* Stream / Local file error pill */}
      {streamError && (
        <div className="absolute top-3 left-3 z-20 px-3 py-1.5 rounded-full text-xs font-medium glass"
          style={{ border: '1px solid rgba(248,113,113,0.45)', color: 'var(--red)' }}
        >
          ⚠ {streamError}
        </div>
      )}

      {/* Live local host badge */}
      {isLocalHostStreaming && (
        <div className="absolute top-3 left-3 z-10 flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold glass"
          style={{ border: '1px solid var(--gold-border)', color: 'var(--gold)' }}
        >
          <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: '#4ade80' }} />
          Streaming Live: {activeStream?.title}
        </div>
      )}

      {/* Dual local badge */}
      {videoType === 'dual_local' && dualFileName && (
        <div className="absolute top-3 left-3 z-10 px-3 py-1 rounded-full text-[11px] glass"
          style={{ border: '1px solid var(--border)', color: 'var(--muted)' }}
        >
          Local Sync: {dualFileName}
        </div>
      )}

      {/* Buffering pill */}
      {bufferingNames.length > 0 && (
        <div className="absolute top-3 right-3 z-20 px-3 py-1.5 rounded-full text-xs font-medium glass"
          style={{ border: '1px solid var(--gold-border)', color: 'var(--gold)' }}
        >
          ⏳ Waiting for {bufferingNames.join(', ')} to buffer…
        </div>
      )}

      {/* Subtitle menu popover */}
      {showSubMenu && (
        <div
          className="absolute bottom-20 right-4 z-30 w-64 rounded-xl p-3 space-y-2.5 glass-strong shadow-2xl"
          style={{ border: '1px solid var(--border-medium)' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold" style={{ color: 'var(--gold)' }}>Subtitles (.srt / .vtt)</span>
            <button onClick={() => setShowSubMenu(false)} className="text-xs" style={{ color: 'var(--muted)' }}>✕</button>
          </div>
          <button
            onClick={() => subInputRef.current?.click()}
            className="w-full py-1.5 rounded-lg text-xs font-medium interactive"
            style={{ background: 'var(--gold-glow)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }}
          >
            {subtitle ? `Replace (${subtitle.name})` : '+ Load .SRT / .VTT'}
          </button>
          {subtitle && (
            <>
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: 'var(--muted)' }}>Show Subtitles</span>
                <button
                  onClick={() => setSubtitle({ ...subtitle, enabled: !subtitle.enabled })}
                  className="px-2 py-0.5 rounded"
                  style={{ background: subtitle.enabled ? 'var(--gold-glow)' : 'var(--surface)', color: subtitle.enabled ? 'var(--gold)' : 'var(--muted)' }}
                >
                  {subtitle.enabled ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: 'var(--muted)' }}>Timing ({subtitle.offset >= 0 ? '+' : ''}{subtitle.offset.toFixed(2)}s)</span>
                <div className="flex gap-1">
                  <button
                    onClick={() => setSubtitle({ ...subtitle, offset: Number((subtitle.offset - 0.25).toFixed(2)) })}
                    className="px-2 py-0.5 rounded"
                    style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
                  >-0.25s</button>
                  <button
                    onClick={() => setSubtitle({ ...subtitle, offset: Number((subtitle.offset + 0.25).toFixed(2)) })}
                    className="px-2 py-0.5 rounded"
                    style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
                  >+0.25s</button>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: 'var(--muted)' }}>Size</span>
                <div className="flex gap-1">
                  {(['sm', 'md', 'lg'] as const).map((sz) => (
                    <button
                      key={sz}
                      onClick={() => setSubtitle({ ...subtitle, fontSize: sz })}
                      className="px-2 py-0.5 rounded uppercase"
                      style={{
                        background: subtitle.fontSize === sz ? 'var(--gold-glow)' : 'var(--surface-hover)',
                        color: subtitle.fontSize === sz ? 'var(--gold)' : 'var(--muted)',
                      }}
                    >{sz}</button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Glassmorphism controls */}
      <div
        className="absolute bottom-0 left-0 right-0 glass px-4 pb-3 pt-6 transition-all duration-300 z-10"
        style={{
          opacity: showControls ? 1 : 0,
          transform: showControls ? 'translateY(0)' : 'translateY(8px)',
          pointerEvents: showControls ? 'auto' : 'none',
        }}
      >
        {/* Progress bar */}
        <div className="relative group/progress mb-3">
          <input
            type="range"
            min={0}
            max={duration > 0 ? duration : Math.max(currentTime, 1)}
            step={0.1}
            value={currentTime}
            onChange={seek}
            className="w-full h-1 cursor-pointer appearance-none rounded-full relative z-10"
            style={{ background: `linear-gradient(to right, var(--gold) ${pct}%, rgba(255,255,255,0.12) ${pct}%)` }}
          />
        </div>

        <div className="flex items-center gap-3">
          <button onClick={togglePlay} className="interactive text-white text-lg hover:text-sw-gold">
            {playing ? '⏸' : '▶'}
          </button>

          <span className="text-xs font-mono" style={{ color: 'rgba(255,255,255,0.75)' }}>
            {fmt(currentTime)} / {duration > 0 ? fmt(duration) : '--:--'}
          </span>

          {isLocalHostStreaming && onStopStream && (
            <button
              onClick={onStopStream}
              className="px-2.5 py-1 rounded text-[11px] font-semibold"
              style={{ background: 'rgba(255,96,96,0.18)', color: 'var(--red)', border: '1px solid rgba(255,96,96,0.35)' }}
            >
              Stop Live Stream
            </button>
          )}

          <div className="flex items-center gap-2 ml-auto">
            <span className="text-xs hidden sm:inline" style={{ color: 'rgba(255,255,255,0.5)' }}>🔊</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={movieVolume}
              onChange={(e) => setMovieVolume(parseFloat(e.target.value))}
              className="w-16 h-1 appearance-none rounded-full cursor-pointer"
              style={{ background: `linear-gradient(to right, var(--gold) ${movieVolume * 100}%, rgba(255,255,255,0.12) ${movieVolume * 100}%)` }}
            />
          </div>

          <button
            onClick={() => setShowSubMenu((s) => !s)}
            className="text-xs font-bold px-2 py-1 rounded interactive"
            style={{
              background: subtitle?.enabled ? 'var(--gold-glow)' : 'transparent',
              color: subtitle?.enabled ? 'var(--gold)' : 'rgba(255,255,255,0.75)',
              border: '1px solid rgba(255,255,255,0.15)',
            }}
          >
            CC
          </button>

          <button onClick={fullscreen} className="interactive text-sm" style={{ color: 'rgba(255,255,255,0.75)' }}>⛶</button>
        </div>
      </div>

      {!playing && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div
            className="w-16 h-16 rounded-full flex items-center justify-center anim-scale-in"
            style={{ background: 'rgba(6,8,15,0.6)', backdropFilter: 'blur(8px)' }}
          >
            <span className="text-2xl ml-1" style={{ color: 'var(--gold)' }}>▶</span>
          </div>
        </div>
      )}
    </div>
  )
}
