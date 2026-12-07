import { useEffect, useRef } from 'react'
import { getSocket } from './useSocket'
import { useStore } from '@/store'

const HARD_SEEK_THRESHOLD = 1.8
const MICRO_SYNC_THRESHOLD = 0.35
const DEBOUNCE_MS = 250

export function useVideoSync(videoRef: React.RefObject<HTMLVideoElement | null>, enabled = true) {
  const isSyncing = useRef(false)
  const debounce = useRef<ReturnType<typeof setTimeout>>()
  const bufferTimer = useRef<ReturnType<typeof setTimeout>>()
  const rateResetTimer = useRef<ReturnType<typeof setTimeout>>()

  const {
    controlMode,
    hostId,
    movieVolume,
    autoDuck,
    isPartnerSpeaking,
    clockOffsetMs,
    activeStream,
    addMessage,
    socketVersion,
  } = useStore()

  // Apply movie volume + auto-ducking smoothly
  useEffect(() => {
    const vid = videoRef.current
    if (!vid) return
    if (activeStream?.mode === 'local') return // Web Audio graph handles local host speaker volume
    const eff = isPartnerSpeaking && autoDuck ? movieVolume * 0.65 : movieVolume
    vid.volume = Math.max(0, Math.min(1, eff))
  }, [movieVolume, autoDuck, isPartnerSpeaking, activeStream?.mode, videoRef])

  useEffect(() => {
    const socket = getSocket()
    const vid = videoRef.current
    if (!socket || !vid || !enabled) return

    const canControl = () => controlMode !== 'host' || hostId === socket.id

    const emitPlay = () => {
      if (isSyncing.current) return
      if (!canControl()) {
        isSyncing.current = true
        vid.pause()
        addMessage({ id: crypto.randomUUID(), userId: 'system', name: 'System', text: 'Only the host can control playback right now', timestamp: Date.now(), isSystem: true })
        setTimeout(() => { isSyncing.current = false }, 250)
        return
      }
      clearTimeout(debounce.current)
      debounce.current = setTimeout(() => {
        socket.emit('sync_play', { currentTime: vid.currentTime })
      }, DEBOUNCE_MS)
    }

    const emitPause = () => {
      if (isSyncing.current) return
      if (!canControl()) return
      clearTimeout(debounce.current)
      debounce.current = setTimeout(() => {
        socket.emit('sync_pause', { currentTime: vid.currentTime })
      }, DEBOUNCE_MS)
    }

    const emitSeek = () => {
      if (isSyncing.current) return
      if (!canControl()) return
      clearTimeout(debounce.current)
      debounce.current = setTimeout(() => {
        socket.emit('sync_seek', { currentTime: vid.currentTime })
      }, DEBOUNCE_MS)
    }

    const onWaiting = () => {
      clearTimeout(bufferTimer.current)
      bufferTimer.current = setTimeout(() => {
        socket.emit('sync_buffer', { buffering: true })
      }, 1200)
    }

    const onPlaying = () => {
      clearTimeout(bufferTimer.current)
      socket.emit('sync_buffer', { buffering: false })
    }

    vid.addEventListener('play', emitPlay)
    vid.addEventListener('pause', emitPause)
    vid.addEventListener('seeked', emitSeek)
    vid.addEventListener('waiting', onWaiting)
    vid.addEventListener('playing', onPlaying)
    vid.addEventListener('canplay', onPlaying)

    const applyDriftCorrection = (targetTime: number) => {
      const drift = targetTime - vid.currentTime
      const absDrift = Math.abs(drift)

      if (absDrift > HARD_SEEK_THRESHOLD) {
        vid.playbackRate = 1.0
        vid.currentTime = targetTime
        return
      }

      if (absDrift > MICRO_SYNC_THRESHOLD && !vid.paused) {
        vid.playbackRate = drift > 0 ? 1.04 : 0.96
        clearTimeout(rateResetTimer.current)
        rateResetTimer.current = setTimeout(() => {
          vid.playbackRate = 1.0
        }, 2800)
      }
    }

    const handlePlay = ({ currentTime, serverTime }: { currentTime: number; serverTime?: number }) => {
      isSyncing.current = true
      let target = currentTime
      if (serverTime) {
        const estimatedServerNow = Date.now() + clockOffsetMs
        const latencySec = Math.max(0, (estimatedServerNow - serverTime) / 1000)
        if (latencySec < 5) target += latencySec
      }
      applyDriftCorrection(target)
      vid.play().catch(() => {}).finally(() => setTimeout(() => { isSyncing.current = false }, 300))
    }

    const handlePause = ({ currentTime }: { currentTime: number }) => {
      isSyncing.current = true
      vid.playbackRate = 1.0
      vid.pause()
      if (Math.abs(vid.currentTime - currentTime) > MICRO_SYNC_THRESHOLD) {
        vid.currentTime = currentTime
      }
      setTimeout(() => { isSyncing.current = false }, 300)
    }

    const handleSeek = ({ currentTime }: { currentTime: number }) => {
      isSyncing.current = true
      vid.playbackRate = 1.0
      vid.currentTime = currentTime
      setTimeout(() => { isSyncing.current = false }, 300)
    }

    const handleRoomState = ({ currentTime, isPlaying }: { currentTime: number; isPlaying: boolean }) => {
      if (!currentTime && !isPlaying) return
      isSyncing.current = true
      const apply = () => {
        vid.currentTime = currentTime
        if (isPlaying) vid.play().catch(() => {})
        setTimeout(() => { isSyncing.current = false }, 300)
      }
      if (vid.readyState >= 1) apply()
      else vid.addEventListener('loadedmetadata', apply, { once: true })
    }

    socket.on('sync_play', handlePlay)
    socket.on('sync_pause', handlePause)
    socket.on('sync_seek', handleSeek)
    socket.on('room_state', handleRoomState)

    return () => {
      clearTimeout(debounce.current)
      clearTimeout(bufferTimer.current)
      clearTimeout(rateResetTimer.current)
      vid.removeEventListener('play', emitPlay)
      vid.removeEventListener('pause', emitPause)
      vid.removeEventListener('seeked', emitSeek)
      vid.removeEventListener('waiting', onWaiting)
      vid.removeEventListener('playing', onPlaying)
      vid.removeEventListener('canplay', onPlaying)
      socket.off('sync_play', handlePlay)
      socket.off('sync_pause', handlePause)
      socket.off('sync_seek', handleSeek)
      socket.off('room_state', handleRoomState)
    }
  }, [enabled, controlMode, hostId, clockOffsetMs, videoRef.current, socketVersion])
}
