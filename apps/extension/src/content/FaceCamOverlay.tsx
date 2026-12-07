import React, { useEffect, useRef, useState, useCallback } from 'react'

interface Peer {
  id: string
  name: string
  stream: MediaStream | null
}

function getIceConfig(): Promise<RTCConfiguration> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'GET_ICE_SERVERS' }, (res: any) => {
      if (Array.isArray(res?.iceServers) && res.iceServers.length > 0) {
        resolve({ iceServers: res.iceServers })
      } else {
        resolve({
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        })
      }
    })
  })
}

function CamTile({ stream, label, muted, volume }: { stream: MediaStream | null; label: string; muted?: boolean; volume: number }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream
      if (!muted) ref.current.volume = volume
    }
  }, [stream, muted])

  useEffect(() => {
    if (ref.current && !muted) ref.current.volume = volume
  }, [volume, muted])

  const hasVideo = !!stream?.getVideoTracks().some((t) => t.enabled && t.readyState === 'live')

  return (
    <div className="sw-cam-tile">
      {stream && hasVideo ? (
        <video ref={ref} autoPlay playsInline muted={muted} className="sw-cam-video" />
      ) : (
        <div className="sw-cam-avatar">{label[0]?.toUpperCase() || '?'}</div>
      )}
      {stream && !hasVideo && <video ref={ref} autoPlay playsInline muted={muted} style={{ width: 0, height: 0, opacity: 0 }} />}
      <div className="sw-cam-label">{label}</div>
    </div>
  )
}

export default function FaceCamOverlay({ userName }: { userName: string }) {
  const [isActive, setIsActive] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [isCamOff, setIsCamOff] = useState(false)
  const [partnerVol, setPartnerVol] = useState(1)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [peers, setPeers] = useState<Peer[]>([])
  const [pos, setPos] = useState({ x: 20, y: 20 })
  const [error, setError] = useState('')

  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map())
  const localStreamRef = useRef<MediaStream | null>(null)
  const selfIdRef = useRef<string>('')
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)

  const createPc = useCallback(async (peerId: string) => {
    pcsRef.current.get(peerId)?.close()
    const cfg = await getIceConfig()
    const pc = new RTCPeerConnection(cfg)

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        chrome.runtime.sendMessage({ type: 'CAM_ICE', toId: peerId, candidate: candidate.toJSON() })
      }
    }

    pc.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track])
      setPeers((prev) => {
        const ex = prev.find((p) => p.id === peerId)
        if (ex) return prev.map((p) => (p.id === peerId ? { ...p, stream } : p))
        return [...prev, { id: peerId, name: peerId, stream }]
      })
    }

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        setPeers((prev) => prev.filter((p) => p.id !== peerId))
        pcsRef.current.delete(peerId)
      }
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => pc.addTrack(t, localStreamRef.current!))
    }

    pcsRef.current.set(peerId, pc)
    return pc
  }, [])

  const startCall = async (withVideo: boolean) => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: withVideo ? { width: { ideal: 360 }, height: { ideal: 270 } } : false,
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      localStreamRef.current = stream
      setLocalStream(stream)
      setIsActive(true)
      setIsCamOff(!withVideo)
      setIsMuted(false)
      chrome.runtime.sendMessage({ type: 'CAM_JOIN', userName })
    } catch (e: any) {
      setError(e?.message || 'Cam/Mic permission blocked on this site')
    }
  }

  const stopCall = () => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop())
    localStreamRef.current = null
    setLocalStream(null)
    setIsActive(false)
    setPeers([])
    pcsRef.current.forEach((pc) => pc.close())
    pcsRef.current.clear()
    chrome.runtime.sendMessage({ type: 'CAM_LEAVE' })
  }

  const toggleMute = () => {
    if (!localStreamRef.current) return
    localStreamRef.current.getAudioTracks().forEach((t) => { t.enabled = !t.enabled })
    setIsMuted((m) => !m)
  }

  const toggleCam = () => {
    if (!localStreamRef.current) return
    const tracks = localStreamRef.current.getVideoTracks()
    if (!tracks.length) return
    tracks.forEach((t) => { t.enabled = !t.enabled })
    setIsCamOff((c) => !c)
  }

  useEffect(() => {
    const handler = async (msg: any) => {
      if (msg.type === 'CAM_PEERS') {
        if (msg.selfId) selfIdRef.current = msg.selfId
        const list = (msg.peers || []) as { id: string; name: string }[]
        setPeers((prev) => list.map((p) => ({ ...p, stream: prev.find((e) => e.id === p.id)?.stream || null })))
        for (const p of list) {
          if (selfIdRef.current && selfIdRef.current < p.id && !pcsRef.current.has(p.id) && localStreamRef.current) {
            const pc = await createPc(p.id)
            const offer = await pc.createOffer()
            await pc.setLocalDescription(offer)
            chrome.runtime.sendMessage({ type: 'CAM_OFFER', toId: p.id, offer })
          }
        }
      }

      if (msg.type === 'CAM_JOIN') {
        setPeers((prev) => (prev.find((p) => p.id === msg.fromId) ? prev : [...prev, { id: msg.fromId, name: msg.fromName, stream: null }]))
        if (!localStreamRef.current) return
        const pc = await createPc(msg.fromId)
        const offer = await pc.createOffer()
        await pc.setLocalDescription(offer)
        chrome.runtime.sendMessage({ type: 'CAM_OFFER', toId: msg.fromId, offer })
      }

      if (msg.type === 'CAM_OFFER') {
        const pc = pcsRef.current.get(msg.fromId) || (await createPc(msg.fromId))
        setPeers((prev) => (prev.find((p) => p.id === msg.fromId) ? prev : [...prev, { id: msg.fromId, name: msg.fromName || 'Partner', stream: null }]))
        await pc.setRemoteDescription(msg.offer)
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        chrome.runtime.sendMessage({ type: 'CAM_ANSWER', toId: msg.fromId, answer })
      }

      if (msg.type === 'CAM_ANSWER') {
        const pc = pcsRef.current.get(msg.fromId)
        if (pc && pc.signalingState !== 'stable') {
          await pc.setRemoteDescription(msg.answer).catch(() => {})
        }
      }

      if (msg.type === 'CAM_ICE') {
        const pc = pcsRef.current.get(msg.fromId)
        if (pc) await pc.addIceCandidate(msg.candidate).catch(() => {})
      }

      if (msg.type === 'CAM_LEAVE') {
        pcsRef.current.get(msg.fromId)?.close()
        pcsRef.current.delete(msg.fromId)
        setPeers((prev) => prev.filter((p) => p.id !== msg.fromId))
      }
    }

    chrome.runtime.onMessage.addListener(handler)
    return () => {
      chrome.runtime.onMessage.removeListener(handler)
    }
  }, [createPc])

  return (
    <div
      className="sw-cam-dock"
      style={{ left: pos.x, bottom: pos.y }}
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).tagName === 'BUTTON' || (e.target as HTMLElement).tagName === 'INPUT') return
        dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y }
        const onMove = (ev: MouseEvent) => {
          if (!dragRef.current) return
          setPos({
            x: Math.max(8, dragRef.current.origX + (ev.clientX - dragRef.current.startX)),
            y: Math.max(8, dragRef.current.origY - (ev.clientY - dragRef.current.startY)),
          })
        }
        const onUp = () => {
          dragRef.current = null
          window.removeEventListener('mousemove', onMove)
          window.removeEventListener('mouseup', onUp)
        }
        window.addEventListener('mousemove', onMove)
        window.addEventListener('mouseup', onUp)
      }}
    >
      {(isActive || peers.length > 0) && (
        <div className="sw-cam-tiles">
          {isActive && <CamTile stream={localStream} label={`${userName} (you)`} muted={true} volume={1} />}
          {peers.map((p) => (
            <CamTile key={p.id} stream={p.stream} label={p.name} volume={partnerVol} />
          ))}
        </div>
      )}

      <div className="sw-cam-controls">
        {!isActive ? (
          <>
            <button className="sw-cam-btn" onClick={() => startCall(false)}>🎙 Voice</button>
            <button className="sw-cam-btn sw-cam-btn-gold" onClick={() => startCall(true)}>📹 FaceCam</button>
          </>
        ) : (
          <>
            <button className="sw-cam-btn" onClick={toggleMute}>{isMuted ? '🔇' : '🎙'}</button>
            <button className="sw-cam-btn" onClick={toggleCam}>{isCamOff ? '🚫' : '📹'}</button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={partnerVol}
              onChange={(e) => setPartnerVol(parseFloat(e.target.value))}
              title="Partner Voice Volume"
              style={{ width: 54 }}
            />
            <button className="sw-cam-btn sw-cam-btn-red" onClick={stopCall}>✕</button>
          </>
        )}
      </div>
      {error && <div className="sw-cam-err">{error}</div>}
    </div>
  )
}
