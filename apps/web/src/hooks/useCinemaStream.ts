import { useRef, useEffect, useCallback, useState } from 'react'
import { useStore } from '@/store'
import { getSocket } from '@/hooks/useSocket'
import { getIceServers, enhanceOpusStereoSdp } from '@/lib/ice'

export type StreamStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed'

interface AudioGraph {
  ctx: AudioContext
  source: MediaElementAudioSourceNode
  localGain: GainNode
  dest: MediaStreamAudioDestinationNode
}

const elementAudioGraphs = new WeakMap<HTMLVideoElement, AudioGraph>()

export async function resumeActiveCinemaAudio(hostVideoEl?: HTMLVideoElement | null) {
  if (!hostVideoEl) return
  const graph = elementAudioGraphs.get(hostVideoEl)
  if (graph && graph.ctx.state === 'suspended') {
    await graph.ctx.resume().catch(() => {})
  }
}

export function useCinemaStream() {
  const {
    activeStream,
    setActiveStream,
    setLocalCinemaStream,
    setRemoteCinemaStream,
    setVideoUrl,
    movieVolume,
    isPartnerSpeaking,
    autoDuck,
    addMessage,
    socketVersion,
    isConnected,
  } = useStore()

  const [streamError, setStreamError] = useState<string | null>(null)
  const [streamStatus, setStreamStatus] = useState<StreamStatus>('idle')
  const [quality, setQuality] = useState<'480p' | '720p' | '1080p'>('720p')
  const qualityRef = useRef<'480p' | '720p' | '1080p'>('720p')
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map())
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map())
  const hostStreamRef = useRef<MediaStream | null>(null)
  const localVideoElRef = useRef<HTMLVideoElement | null>(null)
  const localObjectUrlRef = useRef<string | null>(null)
  const activeGraphRef = useRef<AudioGraph | null>(null)
  const hostMetaRef = useRef<{ mode: 'screen' | 'local'; title: string } | null>(null)
  const requestedHostRef = useRef<string | null>(null)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Pre-warm TURN / ICE credentials on mount so WebRTC handshakes have relay ready
  useEffect(() => {
    getIceServers().catch(() => {})
  }, [])

  const flushPendingIce = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(peerId)
    if (!queued || queued.length === 0) return
    pendingIceRef.current.delete(peerId)
    for (const cand of queued) {
      await pc.addIceCandidate(cand).catch(() => {})
    }
  }, [])

  const closeAllPcs = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }
    pcsRef.current.forEach((pc) => pc.close())
    pcsRef.current.clear()
    pendingIceRef.current.clear()
  }, [])

  const stopHosting = useCallback((emitStop = true) => {
    closeAllPcs()
    if (hostStreamRef.current) {
      hostStreamRef.current.getTracks().forEach((t) => t.stop())
      hostStreamRef.current = null
    }
    if (localVideoElRef.current) {
      localVideoElRef.current.pause()
      localVideoElRef.current.removeAttribute('src')
      localVideoElRef.current.load()
      localVideoElRef.current = null
    }
    if (localObjectUrlRef.current) {
      URL.revokeObjectURL(localObjectUrlRef.current)
      localObjectUrlRef.current = null
    }
    activeGraphRef.current = null
    hostMetaRef.current = null
    requestedHostRef.current = null
    setStreamStatus('idle')
    setLocalCinemaStream(null)
    setActiveStream(null)
    if (useStore.getState().videoType === 'local_host') {
      setVideoUrl(null, null)
    }
    if (emitStop) {
      getSocket()?.emit('stream_stop')
    }
  }, [closeAllPcs, setActiveStream, setLocalCinemaStream, setVideoUrl])

  const createHostPeer = useCallback(async (viewerId: string) => {
    const socket = getSocket()
    const stream = hostStreamRef.current
    if (!socket || !stream) return

    pcsRef.current.get(viewerId)?.close()
    pendingIceRef.current.delete(viewerId)
    const iceConfig = await getIceServers()
    const pc = new RTCPeerConnection(iceConfig)
    pcsRef.current.set(viewerId, pc)

    stream.getTracks().forEach((track) => {
      const sender = pc.addTrack(track, stream)
      if (track.kind === 'video') {
        try {
          const params = sender.getParameters()
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}]
          }
          params.encodings[0].maxBitrate =
            qualityRef.current === '1080p'
              ? 2_500_000
              : qualityRef.current === '720p'
              ? 1_600_000
              : 900_000
          sender.setParameters(params).catch(() => {})
        } catch {}
      }
    })

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        socket.emit('stream_ice', { toId: viewerId, candidate: candidate.toJSON() })
      }
    }

    pc.oniceconnectionstatechange = async () => {
      if (pc.iceConnectionState === 'failed') {
        try {
          const retryOffer = await pc.createOffer({ iceRestart: true })
          const enhanced = enhanceOpusStereoSdp(retryOffer.sdp || '')
          try {
            await pc.setLocalDescription({ type: retryOffer.type, sdp: enhanced })
          } catch {
            await pc.setLocalDescription(retryOffer)
          }
          socket.emit('stream_offer', { toId: viewerId, offer: pc.localDescription! })
        } catch {
          pcsRef.current.delete(viewerId)
        }
      } else if (pc.iceConnectionState === 'closed') {
        pcsRef.current.delete(viewerId)
      }
    }

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        pcsRef.current.delete(viewerId)
      }
    }

    const offer = await pc.createOffer()
    const enhancedSdp = enhanceOpusStereoSdp(offer.sdp || '')
    try {
      await pc.setLocalDescription({ type: offer.type, sdp: enhancedSdp })
    } catch {
      await pc.setLocalDescription(offer)
    }
    socket.emit('stream_offer', { toId: viewerId, offer: pc.localDescription! })
  }, [])

  const startScreenShare = useCallback(async (selectedQuality: '480p' | '720p' | '1080p' = '720p') => {
    setStreamError(null)
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setStreamError('Screen sharing is not supported on this browser. Try on laptop Chrome/Edge/Safari.')
      return false
    }
    stopHosting(false)
    qualityRef.current = selectedQuality
    setQuality(selectedQuality)

    const width = selectedQuality === '1080p' ? 1920 : selectedQuality === '720p' ? 1280 : 854
    const height = selectedQuality === '1080p' ? 1080 : selectedQuality === '720p' ? 720 : 480
    const fps = selectedQuality === '1080p' ? 60 : 30

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: width },
          height: { ideal: height },
          frameRate: { ideal: fps, max: fps },
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 2,
          sampleRate: 48000,
        } as any,
        systemAudio: 'include',
        preferCurrentTab: false,
      } as any)

      const videoTrack = stream.getVideoTracks()[0]
      if (videoTrack) {
        if ('contentHint' in videoTrack) {
          videoTrack.contentHint = 'motion'
        }
        videoTrack.onended = () => {
          stopHosting(true)
        }
      }

      hostStreamRef.current = stream
      setLocalCinemaStream(stream)
      setVideoUrl(null, null)

      const hasAudioTrack = stream.getAudioTracks().length > 0
      if (!hasAudioTrack) {
        setStreamError('No audio was shared — pick "Chrome Tab" + "Share tab audio", or "Entire Screen" + "Share system audio" for VLC.')
      }

      const socket = getSocket()
      const st = useStore.getState()
      const title = videoTrack?.label || 'Screen Share'
      hostMetaRef.current = { mode: 'screen', title }
      setActiveStream({
        hostId: socket?.id || 'local',
        hostName: st.userName || 'Host',
        mode: 'screen',
        title,
      })
      socket?.emit('stream_start', { mode: 'screen', title })
      addMessage({
        id: crypto.randomUUID(),
        userId: 'system',
        name: 'System',
        text: `📺 Started ${selectedQuality} screen share (${hasAudioTrack ? 'with audio' : 'no audio track shared'})`,
        timestamp: Date.now(),
        isSystem: true,
      })
      return true
    } catch (err: any) {
      if (err?.name !== 'AbortError' && err?.name !== 'NotAllowedError') {
        setStreamError(err?.message || 'Could not start screen share')
      }
      return false
    }
  }, [addMessage, setActiveStream, setLocalCinemaStream, setVideoUrl, stopHosting])

  const startLocalFileStream = useCallback(async (file: File, hostVideoEl: HTMLVideoElement) => {
    setStreamError(null)
    const captureFn = (hostVideoEl as any).captureStream || (hostVideoEl as any).mozCaptureStream
    if (typeof captureFn !== 'function') {
      setStreamError('Live local streaming requires desktop Chrome, Edge, or Firefox.')
      return false
    }

    stopHosting(false)
    qualityRef.current = '1080p'
    setQuality('1080p')
    setVideoUrl(null, 'local_host')

    try {
      const url = URL.createObjectURL(file)
      localObjectUrlRef.current = url
      localVideoElRef.current = hostVideoEl

      hostVideoEl.src = url
      hostVideoEl.muted = false
      hostVideoEl.playsInline = true

      // Wait for metadata + first frame so large 2hr MP4/MKV files expose valid tracks and duration
      if (hostVideoEl.readyState < 1) {
        await new Promise<void>((resolve) => {
          const done = () => resolve()
          const timer = setTimeout(done, 8000)
          hostVideoEl.addEventListener('loadedmetadata', () => { clearTimeout(timer); done() }, { once: true })
          hostVideoEl.addEventListener('error', () => { clearTimeout(timer); done() }, { once: true })
        })
      }
      if (hostVideoEl.readyState < 2) {
        await new Promise<void>((resolve) => {
          const done = () => resolve()
          const timer = setTimeout(done, 2500)
          hostVideoEl.addEventListener('loadeddata', () => { clearTimeout(timer); done() }, { once: true })
          hostVideoEl.addEventListener('error', () => { clearTimeout(timer); done() }, { once: true })
        })
      }

      try {
        await hostVideoEl.play()
      } catch (playErr: any) {
        // Ignore NotAllowedError so user can tap Play directly; abort only on real decode errors
        if (playErr?.name !== 'NotAllowedError') {
          throw playErr
        }
      }

      // Split audio via Web Audio so partner gets 100% unity audio while host can adjust local speaker volume
      let graph = elementAudioGraphs.get(hostVideoEl)
      if (!graph) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
        const ctx = new AudioCtx()
        const source = ctx.createMediaElementSource(hostVideoEl)
        const localGain = ctx.createGain()
        const dest = ctx.createMediaStreamDestination()
        source.connect(localGain)
        localGain.connect(ctx.destination)
        source.connect(dest)
        graph = { ctx, source, localGain, dest }
        elementAudioGraphs.set(hostVideoEl, graph)
      }
      if (graph.ctx.state === 'suspended') {
        await graph.ctx.resume().catch(() => {})
      }
      activeGraphRef.current = graph

      const onHostPlayOrTap = () => {
        if (graph && graph.ctx.state === 'suspended') {
          graph.ctx.resume().then(() => {
            setStreamError((prev) => (prev?.includes('Tap anywhere on the video') ? null : prev))
          }).catch(() => {})
        }
      }
      hostVideoEl.addEventListener('play', onHostPlayOrTap)
      hostVideoEl.addEventListener('pointerdown', onHostPlayOrTap)

      if (graph.ctx.state === 'suspended') {
        setStreamError('Audio paused by browser — tap Play or click anywhere on the video to send sound.')
      }

      // Check shortly after playback starts whether Chrome actually decoded audio frames (catches silent AC3/DTS MKVs)
      setTimeout(() => {
        if (hostVideoEl !== localVideoElRef.current || hostVideoEl.paused) return
        const decodedBytes = (hostVideoEl as any).webkitAudioDecodedByteCount
        const nativeAudioTracks = (hostVideoEl as any).audioTracks
        if (
          (typeof decodedBytes === 'number' && decodedBytes === 0 && hostVideoEl.currentTime > 1) ||
          (nativeAudioTracks && nativeAudioTracks.length === 0)
        ) {
          setStreamError('No decodable audio in this file (e.g. Dolby/AC3 MKV). Open it in VLC and share Entire Screen + system audio!')
        }
      }, 2200)

      const st = useStore.getState()
      const effVol = st.isPartnerSpeaking && st.autoDuck ? st.movieVolume * 0.65 : st.movieVolume
      graph.localGain.gain.value = effVol

      const captured: MediaStream = captureFn.call(hostVideoEl, 30)
      const videoTracks = captured.getVideoTracks()
      const graphAudioTracks = graph.dest.stream.getAudioTracks()
      const capturedAudioTracks = captured.getAudioTracks()
      const audioTracks = graphAudioTracks.length > 0 ? graphAudioTracks : capturedAudioTracks
      if (videoTracks.length === 0 || hostVideoEl.videoWidth === 0) {
        setStreamError('Chrome could not decode video from this file (e.g. H.265/HEVC MKV). Open it in VLC and use Screen Share instead!')
        stopHosting(false)
        return false
      }
      const combined = new MediaStream([...videoTracks, ...audioTracks])

      hostStreamRef.current = combined
      hostMetaRef.current = { mode: 'local', title: file.name }
      setLocalCinemaStream(combined)
      setActiveStream({
        hostId: getSocket()?.id || 'local',
        hostName: st.userName || 'Host',
        mode: 'local',
        title: file.name,
      })

      const durSec = Number.isFinite(hostVideoEl.duration) ? hostVideoEl.duration : 0
      const mins = Math.floor(durSec / 60)
      const sizeMb = Math.round(file.size / (1024 * 1024))
      const shortWarning =
        durSec > 0 && durSec < 120 && file.size > 150 * 1024 * 1024
          ? ' ⚠ Browser only indexed ~1 min of this file — if it cuts short or won’t seek, open it in VLC and use Screen Share!'
          : ''

      getSocket()?.emit('stream_start', { mode: 'local', title: file.name })
      addMessage({
        id: crypto.randomUUID(),
        userId: 'system',
        name: 'System',
        text: `🎬 Streaming local file live: ${file.name} (${mins > 0 ? `${mins}m` : 'live'}${sizeMb ? ` · ${sizeMb} MB` : ''})${shortWarning}`,
        timestamp: Date.now(),
        isSystem: true,
      })
      return true
    } catch (err: any) {
      setStreamError(err?.message || 'Failed to stream local file')
      stopHosting(false)
      return false
    }
  }, [addMessage, setActiveStream, setLocalCinemaStream, setVideoUrl, stopHosting])

  // Keep host local speaker volume synced in Web Audio graph
  useEffect(() => {
    if (!activeGraphRef.current) return
    const effVol = isPartnerSpeaking && autoDuck ? movieVolume * 0.65 : movieVolume
    activeGraphRef.current.localGain.gain.value = effVol
  }, [movieVolume, isPartnerSpeaking, autoDuck])

  // Socket signaling for both Host & Viewer
  useEffect(() => {
    const socket = getSocket()
    if (!socket) return

    const handleStreamStart = (info: any) => {
      setActiveStream(info)
      if (info?.hostId && info.hostId !== socket.id && !hostStreamRef.current) {
        requestedHostRef.current = info.hostId
        setStreamStatus('connecting')
        socket.emit('stream_request')
      }
    }

    const handleStreamStop = () => {
      closeAllPcs()
      requestedHostRef.current = null
      setStreamStatus('idle')
      setRemoteCinemaStream(null)
      setActiveStream(null)
    }

    const handleStreamRequest = ({ fromId }: { fromId: string }) => {
      if (hostStreamRef.current) {
        createHostPeer(fromId).catch(() => {})
      }
    }

    const handleStreamOffer = async ({ fromId, offer }: { fromId: string; offer: RTCSessionDescriptionInit }) => {
      pcsRef.current.get(fromId)?.close()
      setStreamStatus('connecting')
      const iceConfig = await getIceServers()
      const pc = new RTCPeerConnection(iceConfig)
      pcsRef.current.set(fromId, pc)

      const assembledStream = new MediaStream()
      pc.ontrack = (event) => {
        const tracks = event.streams[0] ? event.streams[0].getTracks() : [event.track]
        tracks.forEach((t) => {
          if (!assembledStream.getTracks().some((x) => x.id === t.id)) {
            assembledStream.addTrack(t)
          }
        })
        setRemoteCinemaStream(new MediaStream(assembledStream.getTracks()))
      }

      pc.onicecandidate = ({ candidate }) => {
        if (candidate) {
          socket.emit('stream_ice', { toId: fromId, candidate: candidate.toJSON() })
        }
      }

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState
        if (state === 'connected' || state === 'completed') {
          if (reconnectTimerRef.current) {
            clearTimeout(reconnectTimerRef.current)
            reconnectTimerRef.current = null
          }
          setStreamStatus('connected')
        } else if (state === 'checking') {
          setStreamStatus('connecting')
        } else if (state === 'disconnected') {
          setStreamStatus('reconnecting')
          if (!reconnectTimerRef.current) {
            reconnectTimerRef.current = setTimeout(() => {
              reconnectTimerRef.current = null
              if (
                pc.iceConnectionState !== 'connected' &&
                pc.iceConnectionState !== 'completed' &&
                !hostStreamRef.current &&
                useStore.getState().activeStream
              ) {
                socket.emit('stream_request')
              }
            }, 4000)
          }
        } else if (state === 'failed') {
          setStreamStatus('failed')
          pc.close()
          pcsRef.current.delete(fromId)
          if (!reconnectTimerRef.current) {
            reconnectTimerRef.current = setTimeout(() => {
              reconnectTimerRef.current = null
              if (!hostStreamRef.current && useStore.getState().activeStream) {
                socket.emit('stream_request')
              }
            }, 1500)
          }
        }
      }

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'closed') {
          pcsRef.current.delete(fromId)
        }
      }

      await pc.setRemoteDescription(offer)
      await flushPendingIce(fromId, pc)
      const answer = await pc.createAnswer()
      const enhancedSdp = enhanceOpusStereoSdp(answer.sdp || '')
      try {
        await pc.setLocalDescription({ type: answer.type, sdp: enhancedSdp })
      } catch {
        await pc.setLocalDescription(answer)
      }
      socket.emit('stream_answer', { toId: fromId, answer: pc.localDescription! })
    }

    const handleStreamAnswer = async ({ fromId, answer }: { fromId: string; answer: RTCSessionDescriptionInit }) => {
      const pc = pcsRef.current.get(fromId)
      if (pc) {
        await pc.setRemoteDescription(answer).catch(() => {})
        await flushPendingIce(fromId, pc)
      }
    }

    const handleStreamIce = async ({ fromId, candidate }: { fromId: string; candidate: RTCIceCandidateInit }) => {
      const pc = pcsRef.current.get(fromId)
      if (pc && pc.remoteDescription) {
        await pc.addIceCandidate(candidate).catch(() => {})
      } else {
        const queue = pendingIceRef.current.get(fromId) || []
        queue.push(candidate)
        pendingIceRef.current.set(fromId, queue)
      }
    }

    socket.on('stream_start', handleStreamStart)
    socket.on('stream_stop', handleStreamStop)
    socket.on('stream_request', handleStreamRequest)
    socket.on('stream_offer', handleStreamOffer)
    socket.on('stream_answer', handleStreamAnswer)
    socket.on('stream_ice', handleStreamIce)

    return () => {
      socket.off('stream_start', handleStreamStart)
      socket.off('stream_stop', handleStreamStop)
      socket.off('stream_request', handleStreamRequest)
      socket.off('stream_offer', handleStreamOffer)
      socket.off('stream_answer', handleStreamAnswer)
      socket.off('stream_ice', handleStreamIce)
    }
  }, [socketVersion, closeAllPcs, createHostPeer, flushPendingIce, setActiveStream, setRemoteCinemaStream])

  // If joining mid-stream (or reconnecting), request stream offer once without tearing down listeners
  useEffect(() => {
    const socket = getSocket()
    if (
      isConnected &&
      socket &&
      activeStream &&
      activeStream.hostId !== socket.id &&
      !hostStreamRef.current &&
      requestedHostRef.current !== activeStream.hostId
    ) {
      requestedHostRef.current = activeStream.hostId
      setStreamStatus('connecting')
      socket.emit('stream_request')
    }
  }, [isConnected, socketVersion, activeStream?.hostId])

  const retryStream = useCallback(() => {
    closeAllPcs()
    requestedHostRef.current = null
    setRemoteCinemaStream(null)
    setStreamStatus('connecting')
    const socket = getSocket()
    if (socket && useStore.getState().activeStream) {
      requestedHostRef.current = useStore.getState().activeStream?.hostId || null
      socket.emit('stream_request')
    }
  }, [closeAllPcs, setRemoteCinemaStream])

  useEffect(() => {
    const socket = getSocket()
    if (isConnected && socket && hostStreamRef.current && hostMetaRef.current) {
      socket.emit('stream_start', hostMetaRef.current)
    }
  }, [isConnected, socketVersion])

  useEffect(() => {
    return () => {
      stopHosting(true)
    }
  }, [])

  return {
    quality,
    streamError,
    streamStatus,
    isHosting: !!hostStreamRef.current,
    startScreenShare,
    startLocalFileStream,
    stopHosting,
    retryStream,
  }
}
