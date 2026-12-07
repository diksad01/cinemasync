import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useFaceCam } from '@/hooks/useFaceCam'
import { getSocket } from '@/hooks/useSocket'
import { useStore } from '@/store'

interface FaceCamBarProps {
  roomId: string
  userName: string
  canFaceCam: boolean
}

type Corner = 'bl' | 'tl' | 'tr' | 'br'

function VideoTile({
  stream,
  label,
  muted,
  volume = 1,
  speaking = false,
}: {
  stream: MediaStream | null
  label: string
  muted?: boolean
  volume?: number
  speaking?: boolean
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [needsTap, setNeedsTap] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || !stream) return
    el.srcObject = stream
    el.playsInline = true
    if (!muted) {
      el.volume = Math.max(0, Math.min(1, volume))
    }
    el.play()
      .then(() => setNeedsTap(false))
      .catch(() => { if (!muted) setNeedsTap(true) })
  }, [stream, muted])

  useEffect(() => {
    if (ref.current && !muted) {
      ref.current.volume = Math.max(0, Math.min(1, volume))
    }
  }, [volume, muted])

  const hasVideoTrack = !!stream?.getVideoTracks().some((t) => t.enabled && t.readyState === 'live')

  return (
    <div
      className="relative rounded-2xl overflow-hidden shrink-0 transition-all"
      style={{
        width: 108,
        height: 80,
        background: 'var(--surface)',
        border: speaking ? '2px solid var(--gold)' : '1px solid var(--border-medium)',
        boxShadow: speaking ? '0 0 18px rgba(198,165,107,0.45)' : 'var(--shadow-editorial)',
      }}
    >
      {stream ? (
        <video
          ref={ref}
          autoPlay
          playsInline
          muted={muted}
          className={`w-full h-full object-cover ${hasVideoTrack ? '' : 'opacity-0'}`}
        />
      ) : null}

      {(!stream || !hasVideoTrack) && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-display font-semibold"
            style={{ background: 'var(--gold-glow)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }}
          >
            {label[0]?.toUpperCase()}
          </div>
        </div>
      )}

      {needsTap && (
        <button
          onClick={() => {
            ref.current?.play().then(() => setNeedsTap(false)).catch(() => {})
          }}
          className="absolute inset-0 flex items-center justify-center text-[10px] font-bold"
          style={{ background: 'rgba(23,37,54,0.85)', color: 'var(--gold)' }}
        >
          🔊 Tap
        </button>
      )}

      <div
        className="absolute bottom-0 inset-x-0 px-2 py-0.5 text-[10px] font-medium truncate flex items-center justify-between"
        style={{ background: 'rgba(23,37,54,0.75)', color: '#f7f1e8' }}
      >
        <span className="truncate">{label}</span>
        {speaking && <span className="text-[9px]" style={{ color: 'var(--gold)' }}>●</span>}
      </div>
    </div>
  )
}

export default function FaceCamBar({ roomId, userName, canFaceCam }: FaceCamBarProps) {
  useStore((s) => s.socketVersion)
  const socket = getSocket()
  const {
    localStream,
    peers,
    isMuted,
    isCamOff,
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
  } = useFaceCam({ socket, roomId, userName, enabled: canFaceCam })

  const {
    movieVolume,
    setMovieVolume,
    partnerVolume,
    setPartnerVolume,
    autoDuck,
    setAutoDuck,
  } = useStore()

  const [corner, setCorner] = useState<Corner>('bl')
  const [minimized, setMinimized] = useState(false)
  const [showMixer, setShowMixer] = useState(false)
  const [pttEnabled, setPttEnabled] = useState(false)
  const [pttHolding, setPttHolding] = useState(false)

  // Push-to-Talk Spacebar support on laptop (ignored when typing in inputs)
  useEffect(() => {
    if (!isActive || !pttEnabled) return
    setMicMuted(true)

    const isInput = (el: EventTarget | null) =>
      el instanceof HTMLElement && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)

    const onDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !isInput(e.target)) {
        e.preventDefault()
        setPttHolding(true)
        setMicMuted(false)
      }
    }
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isInput(e.target)) {
        e.preventDefault()
        setPttHolding(false)
        setMicMuted(true)
      }
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
    }
  }, [isActive, pttEnabled, setMicMuted])

  if (!canFaceCam) {
    return (
      <div
        className="absolute bottom-3 left-3 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full text-xs"
        style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
      >
        <span>🔒</span>
        <span style={{ color: 'var(--muted)' }}>Face cam —</span>
        <Link to="/pricing" style={{ color: 'var(--gold)' }} className="interactive">Couples+</Link>
      </div>
    )
  }

  const cornerClass: Record<Corner, string> = {
    bl: 'bottom-14 left-3 items-start',
    tl: 'top-14 left-3 items-start',
    tr: 'top-14 right-3 items-end',
    br: 'bottom-14 right-3 items-end',
  }

  const cycleCorner = () => {
    const order: Corner[] = ['bl', 'tl', 'tr', 'br']
    setCorner(order[(order.indexOf(corner) + 1) % order.length])
  }

  if (minimized && (isActive || peers.length > 0)) {
    return (
      <div className={`absolute ${cornerClass[corner]} z-20 flex flex-col gap-1.5`}>
        <button
          onClick={() => setMinimized(false)}
          className="px-3.5 py-1.5 rounded-full text-xs font-semibold glass shadow-xl flex items-center gap-2"
          style={{ border: '1px solid var(--gold-border)', color: 'var(--gold)' }}
        >
          <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'var(--green)' }} />
          Call ({peers.length + (isActive ? 1 : 0)}) · Expand
        </button>
      </div>
    )
  }

  return (
    <div className={`absolute ${cornerClass[corner]} z-20 flex flex-col gap-2 pointer-events-none`}>
      {(isActive || peers.length > 0) && (
        <div className="flex items-end gap-2 pointer-events-auto">
          {isActive && (
            <VideoTile stream={localStream} label={`${userName} (you)`} muted={true} />
          )}
          {peers.map((peer) => (
            <VideoTile
              key={peer.id}
              stream={peer.stream}
              label={peer.name}
              volume={partnerVolume}
              speaking={!!speakingPeers[peer.id]}
            />
          ))}
        </div>
      )}

      {showMixer && (
        <div
          className="w-64 rounded-2xl p-3.5 space-y-2.5 glass-strong shadow-2xl pointer-events-auto"
          style={{ border: '1px solid var(--border-medium)' }}
        >
          <div className="flex items-center justify-between">
            <span className="eyebrow">AUDIO MIXER</span>
            <button onClick={() => setShowMixer(false)} className="text-xs" style={{ color: 'var(--muted)' }}>✕</button>
          </div>
          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span style={{ color: 'var(--muted)' }}>Partner Voice</span>
              <span style={{ color: 'var(--text)' }}>{Math.round(partnerVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={partnerVolume}
              onChange={(e) => setPartnerVolume(parseFloat(e.target.value))}
              className="w-full h-1 appearance-none rounded-full cursor-pointer"
              style={{ background: `linear-gradient(to right, var(--gold) ${partnerVolume * 100}%, rgba(255,255,255,0.12) ${partnerVolume * 100}%)` }}
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span style={{ color: 'var(--muted)' }}>Movie Volume</span>
              <span style={{ color: 'var(--text)' }}>{Math.round(movieVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={movieVolume}
              onChange={(e) => setMovieVolume(parseFloat(e.target.value))}
              className="w-full h-1 appearance-none rounded-full cursor-pointer"
              style={{ background: `linear-gradient(to right, var(--gold) ${movieVolume * 100}%, rgba(255,255,255,0.12) ${movieVolume * 100}%)` }}
            />
          </div>
          <label className="flex items-center justify-between text-[11px] cursor-pointer pt-1">
            <span style={{ color: 'var(--muted)' }}>Auto-duck movie when talking</span>
            <input type="checkbox" checked={autoDuck} onChange={(e) => setAutoDuck(e.target.checked)} className="accent-amber-400" />
          </label>
          <label className="flex items-center justify-between text-[11px] cursor-pointer">
            <span style={{ color: 'var(--muted)' }}>Push-to-Talk (zero echo)</span>
            <input
              type="checkbox"
              checked={pttEnabled}
              onChange={(e) => {
                const next = e.target.checked
                setPttEnabled(next)
                setMicMuted(next)
              }}
              className="accent-amber-400"
            />
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
        {!isActive ? (
          <>
            <button
              onClick={startVoiceOnly}
              className="px-3 py-1.5 rounded-full text-[11px] font-semibold glass shadow-lg"
              style={{ color: 'var(--rose)', border: '1px solid var(--border-medium)' }}
            >
              🎙 Voice
            </button>
            <button
              onClick={startCam}
              className="px-3 py-1.5 rounded-full text-[11px] font-semibold shadow-lg"
              style={{ background: 'var(--burgundy)', color: '#fffdfc', border: '1px solid rgba(198,165,107,0.35)' }}
            >
              📹 FaceCam
            </button>
          </>
        ) : (
          <div
            className="flex items-center gap-1 px-2 py-1 rounded-full glass shadow-lg"
            style={{ border: '1px solid var(--border-medium)' }}
          >
            {pttEnabled ? (
              <button
                onMouseDown={() => { setPttHolding(true); setMicMuted(false) }}
                onMouseUp={() => { setPttHolding(false); setMicMuted(true) }}
                onMouseLeave={() => { if (pttHolding) { setPttHolding(false); setMicMuted(true) } }}
                onTouchStart={(e) => { e.preventDefault(); setPttHolding(true); setMicMuted(false) }}
                onTouchEnd={(e) => { e.preventDefault(); setPttHolding(false); setMicMuted(true) }}
                className="px-3 py-1 rounded-full text-[11px] font-semibold select-none"
                style={{
                  background: pttHolding ? 'var(--gold)' : 'var(--elevated)',
                  color: pttHolding ? '#172536' : 'var(--gold)',
                }}
              >
                {pttHolding ? '🎙 Talking…' : '🎙 Hold to Talk'}
              </button>
            ) : (
              <button
                onClick={toggleMute}
                title={isMuted ? 'Unmute' : 'Mute'}
                className="px-2 py-1 rounded-full text-[11px]"
                style={{ color: isMuted ? 'var(--red)' : 'var(--text)', background: isMuted ? 'rgba(248,113,113,0.16)' : 'transparent' }}
              >
                {isMuted ? '🔇' : '🎙'}
              </button>
            )}
            <button
              onClick={toggleCam}
              title={isCamOff ? 'Turn camera on' : 'Turn camera off'}
              className="px-2 py-1 rounded-full text-[11px]"
              style={{ color: isCamOff ? 'var(--red)' : 'var(--text)', background: isCamOff ? 'rgba(248,113,113,0.16)' : 'transparent' }}
            >
              {isCamOff ? '🚫' : '📹'}
            </button>
            {!isCamOff && (
              <button onClick={toggleCameraFacing} title="Flip camera" className="px-1.5 py-1 rounded-full text-[11px] sm:hidden" style={{ color: 'var(--muted)' }}>
                🔄
              </button>
            )}
            <button onClick={() => setShowMixer((m) => !m)} title="Audio mixer" className="px-2 py-1 rounded-full text-[11px]" style={{ color: showMixer ? 'var(--gold)' : 'var(--muted)' }}>
              🎚
            </button>
            <button onClick={cycleCorner} title="Move corner" className="px-1.5 py-1 rounded-full text-[11px]" style={{ color: 'var(--muted)' }}>
              ◰
            </button>
            <button onClick={() => setMinimized(true)} title="Minimize" className="px-1.5 py-1 rounded-full text-[11px]" style={{ color: 'var(--muted)' }}>
              ▾
            </button>
            <button onClick={stopCam} title="Leave call" className="px-2 py-1 rounded-full text-[11px]" style={{ color: 'var(--red)' }}>
              ✕
            </button>
          </div>
        )}
        {error && <p className="text-[10px] px-2 py-0.5 rounded bg-black/70" style={{ color: 'var(--red)' }}>{error}</p>}
      </div>
    </div>
  )
}
