import { useState, useRef, useEffect, useCallback } from 'react'
import { Socket } from 'socket.io-client'
import { getIceServers } from '@/lib/ice'
import { useStore } from '@/store'

export interface FaceCamPeer {
  id: string
  name: string
  stream: MediaStream | null
}

interface UseFaceCamOptions {
  socket: Socket | null
  roomId: string
  userName: string
  enabled: boolean
}

export function useFaceCam({ socket, roomId, userName, enabled }: UseFaceCamOptions) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [peers, setPeers] = useState<FaceCamPeer[]>([])
  const [isMuted, setIsMuted] = useState(false)
  const [isCamOff, setIsCamOff] = useState(false)
  const [isVoiceOnly, setIsVoiceOnly] = useState(false)
  const [isActive, setIsActive] = useState(false)
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user')
  const [speakingPeers, setSpeakingPeers] = useState<Record<string, boolean>>({})
  const [error, setError] = useState<string | null>(null)

  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map())
  const localStreamRef = useRef<MediaStream | null>(null)
  const makingOfferRef = useRef<Map<string, boolean>>(new Map())
  const analysersRef = useRef<Map<string, { ctx: AudioContext; timer: ReturnType<typeof setInterval> }>>(new Map())

  const setIsPartnerSpeaking = useStore((s) => s.setIsPartnerSpeaking)

  const stopAnalyser = useCallback((peerId: string) => {
    const entry = analysersRef.current.get(peerId)
    if (entry) {
      clearInterval(entry.timer)
      entry.ctx.close().catch(() => {})
      analysersRef.current.delete(peerId)
    }
  }, [])

  const attachVoiceActivityDetector = useCallback((peerId: string, stream: MediaStream) => {
    stopAnalyser(peerId)
    if (!stream.getAudioTracks().length) return
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
      const ctx = new AudioCtx()
      const src = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      src.connect(analyser)
      const data = new Uint8Array(analyser.frequencyBinCount)

      const timer = setInterval(() => {
        analyser.getByteFrequencyData(data)
        let sum = 0
        for (let i = 0; i < data.length; i++) sum += data[i]
        const avg = sum / data.length
        const speaking = avg > 14
        setSpeakingPeers((prev) => {
          if (!!prev[peerId] === speaking) return prev
          const next = { ...prev, [peerId]: speaking }
          setIsPartnerSpeaking(Object.values(next).some(Boolean))
          return next
        })
      }, 140)

      analysersRef.current.set(peerId, { ctx, timer })
    } catch {
      // Ignore Web Audio restriction errors before user gesture
    }
  }, [setIsPartnerSpeaking, stopAnalyser])

  const createPc = useCallback(async (peerId: string): Promise<RTCPeerConnection> => {
    pcsRef.current.get(peerId)?.close()
    const iceConfig = await getIceServers()
    const pc = new RTCPeerConnection(iceConfig)

    pc.onicecandidate = ({ candidate }) => {
      if (candidate && socket) {
        socket.emit('cam_ice', { toId: peerId, candidate, roomId })
      }
    }

    pc.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track])
      attachVoiceActivityDetector(peerId, stream)
      setPeers((prev) => {
        const existing = prev.find((p) => p.id === peerId)
        if (existing) return prev.map((p) => (p.id === peerId ? { ...p, stream } : p))
        return [...prev, { id: peerId, name: peerId, stream }]
      })
    }

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        stopAnalyser(peerId)
        setPeers((prev) => prev.filter((p) => p.id !== peerId))
        pcsRef.current.delete(peerId)
      }
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!)
      })
    }

    pcsRef.current.set(peerId, pc)
    return pc
  }, [attachVoiceActivityDetector, roomId, socket, stopAnalyser])

  const startMedia = useCallback(async (withVideo: boolean) => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: withVideo
          ? { width: { ideal: 480 }, height: { ideal: 360 }, facingMode }
          : false,
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      localStreamRef.current = stream
      setLocalStream(stream)
      setIsVoiceOnly(!withVideo)
      setIsCamOff(!withVideo)
      setIsMuted(false)
      setIsActive(true)
      if (socket) socket.emit('cam_join', { roomId, userName })
    } catch (e: any) {
      setError(e.message || 'Microphone/camera access denied')
    }
  }, [facingMode, roomId, socket, userName])

  const startCam = useCallback(() => startMedia(true), [startMedia])
  const startVoiceOnly = useCallback(() => startMedia(false), [startMedia])

  const stopCam = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop())
    localStreamRef.current = null
    setLocalStream(null)
    setIsActive(false)
    setIsVoiceOnly(false)
    setPeers([])
    setSpeakingPeers({})
    setIsPartnerSpeaking(false)
    analysersRef.current.forEach((_, id) => stopAnalyser(id))
    pcsRef.current.forEach((pc) => pc.close())
    pcsRef.current.clear()
    if (socket) socket.emit('cam_leave', { roomId })
  }, [roomId, setIsPartnerSpeaking, socket, stopAnalyser])

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return
    localStreamRef.current.getAudioTracks().forEach((t) => { t.enabled = !t.enabled })
    setIsMuted((m) => !m)
  }, [])

  const setMicMuted = useCallback((muted: boolean) => {
    if (!localStreamRef.current) return
    localStreamRef.current.getAudioTracks().forEach((t) => { t.enabled = !muted })
    setIsMuted(muted)
  }, [])

  const toggleCam = useCallback(async () => {
    if (!localStreamRef.current) return
    const existingVideo = localStreamRef.current.getVideoTracks()[0]
    if (!existingVideo) {
      // Upgrade from voice-only to FaceCam
      try {
        const vidStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode },
        })
        const newTrack = vidStream.getVideoTracks()[0]
        if (newTrack) {
          localStreamRef.current.addTrack(newTrack)
          setLocalStream(new MediaStream(localStreamRef.current.getTracks()))
          setIsVoiceOnly(false)
          setIsCamOff(false)
          for (const [peerId, pc] of pcsRef.current.entries()) {
            pc.addTrack(newTrack, localStreamRef.current)
            const offer = await pc.createOffer()
            await pc.setLocalDescription(offer)
            socket?.emit('cam_offer', { toId: peerId, offer, roomId })
          }
        }
      } catch (e: any) {
        setError(e.message || 'Camera unavailable')
      }
      return
    }
    localStreamRef.current.getVideoTracks().forEach((t) => { t.enabled = !t.enabled })
    setIsCamOff((c) => !c)
  }, [facingMode, roomId, socket])

  const toggleCameraFacing = useCallback(async () => {
    if (!localStreamRef.current) return
    const nextMode = facingMode === 'user' ? 'environment' : 'user'
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: nextMode },
      })
      const newTrack = newStream.getVideoTracks()[0]
      if (!newTrack) return
      const oldTrack = localStreamRef.current.getVideoTracks()[0]
      if (oldTrack) {
        localStreamRef.current.removeTrack(oldTrack)
        oldTrack.stop()
      }
      localStreamRef.current.addTrack(newTrack)
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()))
      setFacingMode(nextMode)

      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
        if (sender) await sender.replaceTrack(newTrack)
      }
    } catch {}
  }, [facingMode])

  useEffect(() => {
    if (!socket || !enabled) return

    const sendOfferTo = async (peerId: string) => {
      const pc = await createPc(peerId)
      makingOfferRef.current.set(peerId, true)
      try {
        const offer = await pc.createOffer()
        await pc.setLocalDescription(offer)
        socket.emit('cam_offer', { toId: peerId, offer, roomId })
      } finally {
        makingOfferRef.current.set(peerId, false)
      }
    }

    const handleCamJoin = async ({ fromId, fromName }: { fromId: string; fromName: string }) => {
      setPeers((prev) => (prev.find((p) => p.id === fromId) ? prev : [...prev, { id: fromId, name: fromName, stream: null }]))
      if (!localStreamRef.current) return
      await sendOfferTo(fromId)
    }

    const handleCamPeerNames = async ({ peers: peerList }: { peers: { id: string; name: string }[] }) => {
      setPeers((prev) =>
        peerList.map((p) => ({
          ...p,
          stream: prev.find((e) => e.id === p.id)?.stream || null,
        }))
      )
      // Deterministic initiator for already-joined peers if polite tie-breaker passes
      for (const p of peerList) {
        if ((socket.id || '') < p.id && !pcsRef.current.has(p.id) && localStreamRef.current) {
          await sendOfferTo(p.id)
        }
      }
    }

    const handleCamOffer = async ({ fromId, fromName, offer }: { fromId: string; fromName: string; offer: RTCSessionDescriptionInit }) => {
      const polite = (socket.id || '') > fromId
      const existingPc = pcsRef.current.get(fromId)
      const offerCollision = existingPc && (makingOfferRef.current.get(fromId) || existingPc.signalingState !== 'stable')
      if (offerCollision && !polite) return

      const pc = existingPc || (await createPc(fromId))
      setPeers((prev) => (prev.find((p) => p.id === fromId) ? prev : [...prev, { id: fromId, name: fromName, stream: null }]))
      await pc.setRemoteDescription(offer)
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      socket.emit('cam_answer', { toId: fromId, answer, roomId })
    }

    const handleCamAnswer = async ({ fromId, answer }: { fromId: string; answer: RTCIceCandidateInit | RTCSessionDescriptionInit }) => {
      const pc = pcsRef.current.get(fromId)
      if (pc && pc.signalingState !== 'stable') {
        await pc.setRemoteDescription(answer as RTCSessionDescriptionInit).catch(() => {})
      }
    }

    const handleCamIce = async ({ fromId, candidate }: { fromId: string; candidate: RTCIceCandidateInit }) => {
      const pc = pcsRef.current.get(fromId)
      if (pc) {
        await pc.addIceCandidate(candidate).catch(() => {})
      }
    }

    const handleCamLeave = ({ fromId }: { fromId: string }) => {
      stopAnalyser(fromId)
      pcsRef.current.get(fromId)?.close()
      pcsRef.current.delete(fromId)
      setPeers((prev) => prev.filter((p) => p.id !== fromId))
    }

    socket.on('cam_join', handleCamJoin)
    socket.on('cam_offer', handleCamOffer)
    socket.on('cam_answer', handleCamAnswer)
    socket.on('cam_ice', handleCamIce)
    socket.on('cam_leave', handleCamLeave)
    socket.on('cam_peers', handleCamPeerNames)

    return () => {
      socket.off('cam_join', handleCamJoin)
      socket.off('cam_offer', handleCamOffer)
      socket.off('cam_answer', handleCamAnswer)
      socket.off('cam_ice', handleCamIce)
      socket.off('cam_leave', handleCamLeave)
      socket.off('cam_peers', handleCamPeerNames)
    }
  }, [socket, enabled, createPc, roomId, stopAnalyser])

  useEffect(() => {
    return () => {
      stopCam()
    }
  }, [])

  return {
    localStream,
    peers,
    isMuted,
    isCamOff,
    isVoiceOnly,
    isActive,
    speakingPeers,
    error,
    startCam,
    startVoiceOnly,
    stopCam,
    toggleMute,
    setMicMuted,
    toggleCam,
    toggleCameraFacing,
  }
}
