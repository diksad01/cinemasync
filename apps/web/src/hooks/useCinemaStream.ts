import { useRef, useEffect, useCallback, useState } from 'react'
import { useStore } from '@/store'
import { getSocket } from '@/hooks/useSocket'
import { getIceServers, enhanceOpusStereoSdp } from '@/lib/ice'

interface AudioGraph {
  ctx: AudioContext
  source: MediaElementAudioSourceNode
  localGain: GainNode
  dest: MediaStreamAudioDestinationNode
}

const elementAudioGraphs = new WeakMap<HTMLVideoElement, AudioGraph>()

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
  const [quality, setQuality] = useState<'480p' | '720p' | '1080p'>('720p')
  const qualityRef = useRef<'480p' | '720p' | '1080p'>('720p')
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map())
  const hostStreamRef = useRef<MediaStream | null>(null)
  const localVideoElRef = useRef<HTMLVideoElement | null>(null)
  const localObjectUrlRef = useRef<string | null>(null)
  const activeGraphRef = useRef<AudioGraph | null>(null)
  const hostMetaRef = useRef<{ mode: 'screen' | 'local'; title: string } | null>(null)

  const closeAllPcs = useCallback(() => {
    pcsRef.current.forEach((pc) => pc.close())
    pcsRef.current.clear()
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
              ? 4_500_000
              : qualityRef.current === '720p'
              ? 2_500_000
              : 1_200_000
          sender.setParameters(params).catch(() => {})
        } catch {}
      }
    })

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        socket.emit('stream_ice', { toId: viewerId, candidate: candidate.toJSON() })
      }
    }

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        pcsRef.current.delete(viewerId)
      }
    }

    const offer = await pc.createOffer()
    const enhancedSdp = enhanceOpusStereoSdp(offer.sdp || '')
    await pc.setLocalDescription({ type: offer.type, sdp: enhancedSdp })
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
        text: `📺 Started ${selectedQuality} screen share (${stream.getAudioTracks().length ? 'with audio' : 'no audio track shared'})`,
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

      // Wait briefly for metadata so captureStream has valid video/audio tracks
      if (hostVideoEl.readyState < 1) {
        await new Promise<void>((resolve) => {
          const done = () => resolve()
          const timer = setTimeout(done, 4000)
          hostVideoEl.addEventListener('loadedmetadata', () => { clearTimeout(timer); done() }, { once: true })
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
      const st = useStore.getState()
      const effVol = st.isPartnerSpeaking && st.autoDuck ? st.movieVolume * 0.65 : st.movieVolume
      graph.localGain.gain.value = effVol

      const captured: MediaStream = captureFn.call(hostVideoEl, 30)
      const videoTracks = captured.getVideoTracks()
      const audioTracks = graph.dest.stream.getAudioTracks()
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

      getSocket()?.emit('stream_start', { mode: 'local', title: file.name })
      addMessage({
        id: crypto.randomUUID(),
        userId: 'system',
        name: 'System',
        text: `🎬 Streaming local file live: ${file.name}`,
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
      if (info.hostId !== socket.id) {
        socket.emit('stream_request')
      }
    }

    const handleStreamStop = () => {
      closeAllPcs()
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
      const iceConfig = await getIceServers()
      const pc = new RTCPeerConnection(iceConfig)
      pcsRef.current.set(fromId, pc)

      pc.ontrack = (event) => {
        const stream = event.streams[0] || new MediaStream([event.track])
        setRemoteCinemaStream(stream)
      }

      pc.onicecandidate = ({ candidate }) => {
        if (candidate) {
          socket.emit('stream_ice', { toId: fromId, candidate: candidate.toJSON() })
        }
      }

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          pcsRef.current.delete(fromId)
        }
      }

      await pc.setRemoteDescription(offer)
      const answer = await pc.createAnswer()
      const enhancedSdp = enhanceOpusStereoSdp(answer.sdp || '')
      await pc.setLocalDescription({ type: answer.type, sdp: enhancedSdp })
      socket.emit('stream_answer', { toId: fromId, answer: pc.localDescription! })
    }

    const handleStreamAnswer = async ({ fromId, answer }: { fromId: string; answer: RTCSessionDescriptionInit }) => {
      const pc = pcsRef.current.get(fromId)
      if (pc) {
        await pc.setRemoteDescription(answer).catch(() => {})
      }
    }

    const handleStreamIce = async ({ fromId, candidate }: { fromId: string; candidate: RTCIceCandidateInit }) => {
      const pc = pcsRef.current.get(fromId)
      if (pc) {
        await pc.addIceCandidate(candidate).catch(() => {})
      }
    }

    socket.on('stream_start', handleStreamStart)
    socket.on('stream_stop', handleStreamStop)
    socket.on('stream_request', handleStreamRequest)
    socket.on('stream_offer', handleStreamOffer)
    socket.on('stream_answer', handleStreamAnswer)
    socket.on('stream_ice', handleStreamIce)

    // If joining mid-stream, request offer immediately once connected
    if (isConnected && activeStream && activeStream.hostId !== socket.id && !hostStreamRef.current) {
      socket.emit('stream_request')
    }

    return () => {
      socket.off('stream_start', handleStreamStart)
      socket.off('stream_stop', handleStreamStop)
      socket.off('stream_request', handleStreamRequest)
      socket.off('stream_offer', handleStreamOffer)
      socket.off('stream_answer', handleStreamAnswer)
      socket.off('stream_ice', handleStreamIce)
    }
  }, [activeStream?.hostId, isConnected, socketVersion, closeAllPcs, createHostPeer, setActiveStream, setRemoteCinemaStream])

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
    isHosting: !!hostStreamRef.current,
    startScreenShare,
    startLocalFileStream,
    stopHosting,
  }
}
