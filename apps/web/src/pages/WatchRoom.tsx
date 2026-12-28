import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useStore } from '@/store'
import { useSocket, getSocket } from '@/hooks/useSocket'
import { useFileShare } from '@/hooks/useFileShare'
import { useCinemaStream } from '@/hooks/useCinemaStream'
import { usePlan } from '@/hooks/usePlan'
import { useUsername } from '@/hooks/useUsername'
import { useSessionTimer } from '@/hooks/useSessionTimer'
import { getApiBase, setApiBase } from '@/lib/api'
import { applyTheme } from '@/lib/themes'
import VideoPlayer from '@/components/VideoPlayer'
import ChatSidebar from '@/components/ChatSidebar'
import CountdownOverlay from '@/components/CountdownOverlay'
import SyncToast from '@/components/SyncToast'
import EmojiReaction from '@/components/EmojiReaction'
import ThemeSwitcher from '@/components/ThemeSwitcher'
import VideoQueue from '@/components/VideoQueue'
import FaceCamBar from '@/components/FaceCamBar'
import PinnedMoments from '@/components/PinnedMoments'
import IntermissionOverlay from '@/components/IntermissionOverlay'
import PokeOverlay from '@/components/PokeOverlay'
import LightsDimOverlay from '@/components/LightsDimOverlay'
import HoldHandOverlay from '@/components/HoldHandOverlay'
import TouchpointOverlay from '@/components/TouchpointOverlay'
import { KnockNotification } from '@/components/KnockOverlay'
import { UpgradeWarningBanner, SessionEndedOverlay } from '@/components/UpgradeBanner'

const CoupleSpace = lazy(() => import('@/components/CoupleSpace'))
const IncomingFileModal = lazy(() => import('@/components/IncomingFileModal'))
const MovieBrowser = lazy(() => import('@/components/MovieBrowser'))
const SourceModal = lazy(() => import('@/components/SourceModal'))
const SleepModeOverlay = lazy(() => import('@/components/SleepModeOverlay'))
const TicketGeneratorModal = lazy(() => import('@/components/TicketGeneratorModal'))

function isYouTube(url: string) {
  return /youtube\.com|youtu\.be/i.test(url)
}

function captureVideoSnapshot(): string {
  try {
    const vid = document.querySelector('.video-container video') as HTMLVideoElement | null
    if (!vid || vid.readyState < 2 || !vid.videoWidth) return ''
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')
    if (!ctx) return ''
    ctx.drawImage(vid, 0, 0, 320, 180)
    return canvas.toDataURL('image/jpeg', 0.65)
  } catch {
    return ''
  }
}

export default function WatchRoom() {
  const { roomId } = useParams<{ roomId: string }>()
  const navigate = useNavigate()
  const {
    userName,
    userColor,
    setVideoUrl,
    users,
    isConnected,
    isChatOpen,
    toggleChat,
    setRoom,
    setUserName,
    addMessage,
    hostId,
    controlMode,
    intermission,
    coupleData,
    readyNames,
    theme,
    setTheme,
    socketVersion,
  } = useStore()

  const pendingUrl = useRef(localStorage.getItem('sw_pending_url') || '')
  const [receivingProgress, setReceivingProgress] = useState(0)
  const [copied, setCopied] = useState(false)
  const [backendInput, setBackendInput] = useState('')
  const [hasTurnRelay, setHasTurnRelay] = useState(true)
  const [showBrowser, setShowBrowser] = useState(false)
  const [showSource, setShowSource] = useState(false)
  const [showSleepPicker, setShowSleepPicker] = useState(false)
  const [showTicketModal, setShowTicketModal] = useState(false)
  const [panelTab, setPanelTab] = useState<'chat' | 'couple'>('chat')
  const [isReady, setIsReady] = useState(false)
  const [isHoldingHand, setIsHoldingHand] = useState(false)

  // Polaroid Memory Capture Modal
  const [showMemoryModal, setShowMemoryModal] = useState(false)
  const [memorySnap, setMemorySnap] = useState('')
  const [memoryCaption, setMemoryCaption] = useState('')
  const [memoryMovie, setMemoryMovie] = useState('')

  const plan = usePlan()
  const { name: storedName } = useUsername()
  const isUnlimited = plan.isPersonalMode || plan.tier !== 'free'
  const { showWarning, sessionEnded, dismissWarning } = useSessionTimer(isUnlimited)

  useEffect(() => {
    if (!userName) {
      const saved = storedName || localStorage.getItem('sw_name') || ''
      if (saved) {
        setUserName(saved)
      } else if (roomId) {
        navigate(`/join/${roomId}`, { replace: true })
      } else {
        navigate('/')
      }
    }
  }, [userName, roomId])

  useSocket(roomId || null, userName, userColor, plan.maxViewers)
  const socket = getSocket()

  const {
    streamError,
    streamStatus,
    startScreenShare,
    startLocalFileStream,
    stopHosting,
    retryStream,
  } = useCinemaStream()

  const {
    acceptFile,
    rejectFile,
    incomingFile,
    handleFileOffer,
    handleFileAccepted,
    handleWebRTCOffer,
    handleWebRTCAnswer,
    handleWebRTCIce,
  } = useFileShare({
    socket,
    roomId: roomId || '',
    onFileReady: (url, fileName) => {
      setVideoUrl(url, 'direct')
      addMessage({ id: crypto.randomUUID(), userId: 'system', name: 'System', text: `🎬 ${fileName} is ready — enjoy!`, timestamp: Date.now(), isSystem: true })
    },
    onProgress: setReceivingProgress,
  })

  useEffect(() => {
    if (!socket) return
    socket.on('file_offer', handleFileOffer)
    socket.on('file_accepted', handleFileAccepted)
    socket.on('webrtc_offer', handleWebRTCOffer)
    socket.on('webrtc_answer', handleWebRTCAnswer)
    socket.on('webrtc_ice', handleWebRTCIce)
    socket.on('file_transfer_progress', ({ progress }: { progress: number }) => setReceivingProgress(progress))

    return () => {
      socket.off('file_offer', handleFileOffer)
      socket.off('file_accepted', handleFileAccepted)
      socket.off('webrtc_offer', handleWebRTCOffer)
      socket.off('webrtc_answer', handleWebRTCAnswer)
      socket.off('webrtc_ice', handleWebRTCIce)
      socket.off('file_transfer_progress')
    }
  }, [socket, socketVersion, handleFileOffer, handleFileAccepted, handleWebRTCOffer, handleWebRTCAnswer, handleWebRTCIce])

  useEffect(() => {
    if (isConnected && pendingUrl.current && roomId) {
      const sock = getSocket()
      if (sock) {
        const vt = isYouTube(pendingUrl.current) ? 'youtube' : 'direct'
        setVideoUrl(pendingUrl.current, vt)
        sock.emit('sync_url', { url: pendingUrl.current, videoType: vt })
      }
      localStorage.removeItem('sw_pending_url')
      pendingUrl.current = ''
    }
  }, [isConnected, roomId])

  useEffect(() => { if (roomId) setRoom(roomId) }, [roomId])

  // Reset local ready state when readyNames empties after countdown triggers
  useEffect(() => {
    if (readyNames.length === 0) setIsReady(false)
  }, [readyNames.length])

  const copyOrShareLink = async () => {
    const shareUrl = new URL(`/join/${roomId}`, window.location.origin)
    const apiBase = getApiBase()
    if (apiBase && apiBase !== window.location.origin) {
      shareUrl.searchParams.set('backend', apiBase)
    }
    const url = shareUrl.toString()
    if (navigator.share) {
      try {
        await navigator.share({ title: coupleData.cinemaName || 'Pluto Cinema', url })
        return
      } catch {}
    }
    navigator.clipboard.writeText(url).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  useEffect(() => {
    const base = getApiBase()
    fetch(`${base}/api/config`)
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (cfg && typeof cfg.hasTurn === 'boolean') setHasTurnRelay(cfg.hasTurn)
      })
      .catch(() => {})
  }, [])

  const isHost = hostId === getSocket()?.id

  const toggleControlMode = () => {
    if (!isHost) return
    const next = controlMode === 'shared' ? 'host' : 'shared'
    getSocket()?.emit('control_mode', { controlMode: next })
  }

  const toggleReady = () => {
    const next = !isReady
    setIsReady(next)
    getSocket()?.emit('ready_toggle', { ready: next })
  }

  const startHoldHand = () => {
    if (isHoldingHand) return
    setIsHoldingHand(true)
    getSocket()?.emit('hold_hand', { holding: true })
  }

  const endHoldHand = () => {
    if (!isHoldingHand) return
    setIsHoldingHand(false)
    getSocket()?.emit('hold_hand', { holding: false })
  }

  const openPolaroidModal = () => {
    setMemorySnap(captureVideoSnapshot())
    setMemoryMovie(coupleData.tonightTitle || 'Movie Night')
    setMemoryCaption('')
    setShowMemoryModal(true)
  }

  const savePolaroidMemory = () => {
    if (!memoryCaption.trim()) return
    const vid = document.querySelector('.video-container video') as HTMLVideoElement | null
    getSocket()?.emit('memory_add', {
      caption: memoryCaption.trim(),
      movieTitle: memoryMovie.trim() || 'Movie Night',
      timestampSec: vid ? vid.currentTime : undefined,
      imageDataUrl: memorySnap || undefined,
    })
    setShowMemoryModal(false)
    setPanelTab('couple')
  }

  const triggerIntermission = () => {
    const sock = getSocket()
    if (!sock) return
    if (intermission?.active) sock.emit('intermission_end')
    else sock.emit('intermission_start', { reason: 'Getting snacks 🍿' })
  }

  const toggleQuickTheme = () => {
    const next = theme === 'our-ivory' ? 'our-midnight' : 'our-ivory'
    setTheme(next)
    applyTheme(next)
  }

  const leave = () => {
    endHoldHand()
    stopHosting(true)
    getSocket()?.disconnect()
    setRoom(null)
    navigate('/')
  }

  return (
    <div
      className="h-[100dvh] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
      style={{ background: 'var(--bg)' }}
    >
      {/* Sticky Our Story Glassmorphic Header */}
      <header
        className="flex items-center justify-between px-3 py-2 h-[56px] shrink-0 z-20 glass"
        style={{ borderBottom: '1px solid var(--border)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center font-display text-[11px] font-bold shrink-0"
            style={{ background: '#172536', color: '#c6a56b', border: '1px solid rgba(198,165,107,0.4)' }}
          >
            S&amp;A
          </div>
          <div className="hidden sm:block min-w-0">
            <div className="font-display font-semibold text-sm leading-tight truncate" style={{ color: 'var(--text)' }}>
              {coupleData.cinemaName || 'Pluto Cinema'}
            </div>
            <div className="text-[10px] flex items-center gap-1.5" style={{ color: 'var(--muted)' }}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: isConnected ? 'var(--green)' : 'var(--red)' }} />
              <span>{users.length} watching · {roomId}</span>
            </div>
          </div>
          <span className="sm:hidden room-code text-[10px] flex items-center gap-1.5 max-w-[116px] truncate">
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: isConnected ? 'var(--green)' : 'var(--red)' }} />
            <span className="truncate">{users.length} · {roomId}</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            onClick={() => setShowSource(true)}
            className="text-xs px-3 py-1.5 rounded-full font-semibold shrink-0"
            style={{ background: 'var(--gold)', color: '#172536' }}
          >
            🎬 Watch
          </button>

          <button
            onClick={toggleReady}
            title="Both tap Ready to dim the lights & start together"
            className="text-xs px-2.5 py-1.5 rounded-full font-semibold shrink-0 transition-colors"
            style={{
              background: isReady ? 'var(--burgundy)' : 'var(--elevated)',
              color: isReady ? '#fffdfc' : 'var(--gold)',
              border: '1px solid var(--border)',
            }}
          >
            🍿 {readyNames.length > 0 ? `${readyNames.length}/2` : 'Ready'}
          </button>

          <button
            onMouseDown={startHoldHand}
            onMouseUp={endHoldHand}
            onMouseLeave={endHoldHand}
            onTouchStart={(e) => { e.preventDefault(); startHoldHand() }}
            onTouchEnd={(e) => { e.preventDefault(); endHoldHand() }}
            title="Press & hold together to hold hands across the miles"
            className="text-xs px-2.5 py-1.5 rounded-full shrink-0 select-none transition-all"
            style={{
              background: isHoldingHand ? 'var(--burgundy)' : 'var(--elevated)',
              color: isHoldingHand ? '#fffdfc' : 'var(--rose)',
              border: '1px solid var(--border)',
            }}
          >
            🫶
          </button>

          <button
            onClick={openPolaroidModal}
            title="Snap Polaroid Memory"
            className="text-xs px-2 py-1.5 rounded-full shrink-0"
            style={{ color: 'var(--gold)', border: '1px solid var(--border)' }}
          >
            📸
          </button>

          <button
            onClick={() => setShowSleepPicker(true)}
            title="Starlight Sleep Mode"
            className="text-xs px-2 py-1.5 rounded-full shrink-0"
            style={{ color: 'var(--rose)', border: '1px solid var(--border)' }}
          >
            🌙
          </button>

          <button
            onClick={triggerIntermission}
            title="Snack Break / Intermission"
            className="text-xs px-2 py-1.5 rounded-full shrink-0 hidden sm:inline-flex"
            style={{
              color: intermission?.active ? 'var(--gold)' : 'var(--muted)',
              border: '1px solid var(--border)',
              background: intermission?.active ? 'var(--gold-glow)' : 'transparent',
            }}
          >
            🍿 Break
          </button>

          {isHost && (
            <button
              onClick={toggleControlMode}
              title={controlMode === 'shared' ? 'Shared playback control' : 'Host-only playback control'}
              className="text-[11px] px-2.5 py-1.5 rounded-full hidden lg:inline-flex items-center gap-1 shrink-0"
              style={{ color: controlMode === 'host' ? 'var(--gold)' : 'var(--muted)', border: '1px solid var(--border)' }}
            >
              {controlMode === 'host' ? '🔒 Host' : '🤝 Shared'}
            </button>
          )}

          <button
            onClick={() => setShowTicketModal(true)}
            title="Generate & Share VIP Screening Ticket"
            className="text-xs px-3 py-1.5 rounded-full font-semibold shrink-0"
            style={{ background: 'var(--burgundy)', color: '#fffdfc', border: '1px solid rgba(198,165,107,0.35)' }}
          >
            🎟 Ticket
          </button>

          <button
            onClick={copyOrShareLink}
            className="text-xs px-3 py-1.5 rounded-full font-medium shrink-0"
            style={
              copied
                ? { color: 'var(--green)', border: '1px solid rgba(74,222,128,0.35)', background: 'rgba(74,222,128,0.08)' }
                : { color: 'var(--rose)', border: '1px solid var(--border)' }
            }
          >
            {copied ? 'Copied ✓' : '🔗 Invite'}
          </button>

          <button
            onClick={toggleQuickTheme}
            title="Toggle Midnight / Ivory"
            className="text-xs px-2.5 py-1.5 rounded-full hidden sm:inline-flex shrink-0"
            style={{ color: 'var(--gold)', border: '1px solid var(--border)' }}
          >
            {theme === 'our-ivory' ? '🌙' : '🕯'}
          </button>

          <div className="hidden xl:flex items-center gap-1.5">
            <PinnedMoments
              roomId={roomId || ''}
              getCurrentTime={() => (document.querySelector('video') as HTMLVideoElement)?.currentTime ?? 0}
              onSeek={(t) => { const v = document.querySelector('video') as HTMLVideoElement; if (v) v.currentTime = t }}
            />
            <VideoQueue />
            <ThemeSwitcher userPlan={plan.tier} />
          </div>

          <button onClick={toggleChat} className="text-xs hidden md:block px-2 shrink-0" style={{ color: 'var(--muted)' }}>
            {isChatOpen ? 'Hide Panel' : 'Panel'}
          </button>

          <button
            onClick={leave}
            className="text-xs px-2.5 py-1.5 rounded-full shrink-0"
            style={{ color: 'var(--red)', border: '1px solid rgba(248,113,113,0.28)' }}
          >
            Leave
          </button>
        </div>
      </header>

      {isConnected && !hasTurnRelay && (
        <div
          className="px-4 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{
            background: 'rgba(198, 165, 107, 0.14)',
            borderBottom: '1px solid rgba(198, 165, 107, 0.28)',
            color: 'var(--ink)',
          }}
        >
          <span>
            <strong style={{ color: 'var(--gold)' }}>Video relay not configured on this server</strong> — if live screen/local streaming stays black on mobile data, use{' '}
            <a
              href={`https://our-cinema-sa.web.app/room/${roomId}`}
              className="underline font-semibold"
              style={{ color: 'var(--gold)' }}
            >
              our-cinema-sa.web.app
            </a>{' '}
            or add TURN variables to Railway.
          </span>
        </div>
      )}

      {!isConnected && (() => {
        const apiBase = getApiBase()
        const needsBackend =
          typeof window !== 'undefined' &&
          (window.location.hostname.endsWith('.web.app') || window.location.hostname.endsWith('.firebaseapp.com')) &&
          !apiBase
        return (
          <div
            className="px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0"
            style={{
              background: 'rgba(118, 47, 70, 0.22)',
              borderBottom: '1px solid rgba(198, 165, 107, 0.28)',
              color: 'var(--ink)',
            }}
          >
            {needsBackend ? (
              <>
                <span>
                  <strong style={{ color: 'var(--gold)' }}>Server not connected yet</strong> — paste your Render backend URL so both of you appear in the room:
                </span>
                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!backendInput.trim()) return
                    setApiBase(backendInput.trim())
                    window.location.reload()
                  }}
                >
                  <input
                    type="url"
                    value={backendInput}
                    onChange={(e) => setBackendInput(e.target.value)}
                    placeholder="https://cinemasync-backend.onrender.com"
                    className="px-2.5 py-1 rounded-lg text-xs w-64"
                    style={{
                      background: 'var(--bg)',
                      border: '1px solid var(--border)',
                      color: 'var(--ink)',
                    }}
                  />
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-lg text-xs font-medium"
                    style={{ background: 'var(--gold)', color: '#172536' }}
                  >
                    Connect Backend
                  </button>
                </form>
              </>
            ) : (
              <span>
                Connecting to cinema server{apiBase ? ` (${apiBase})` : ''}... Render free tier can take ~30s to wake up.
              </span>
            )}
          </div>
        )
      })()}

      <KnockNotification roomId={roomId || ''} isHost={isHost} />

      {incomingFile && (
        <Suspense fallback={null}>
          <IncomingFileModal
            fileName={incomingFile.fileName}
            fileSize={incomingFile.fileSize}
            fromName={users.find((u) => u.id === incomingFile.fromId)?.name ?? 'Partner'}
            progress={receivingProgress}
            isReceiving={receivingProgress > 0}
            onAccept={() => acceptFile(incomingFile.fromId)}
            onReject={() => rejectFile(incomingFile.fromId)}
          />
        </Suspense>
      )}

      {/* Main Responsive Layout */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Video Theater (always dark midnight cinema interior) */}
        <div className="relative w-full aspect-video md:aspect-auto md:flex-1 md:h-full shrink-0 bg-[#0d1623] overflow-hidden">
          <VideoPlayer
            onOpenSource={() => setShowSource(true)}
            onStopStream={() => stopHosting(true)}
            streamError={streamError}
            streamStatus={streamStatus}
            onRetryStream={retryStream}
            onStartLocalStream={(file, vidEl) => {
              startLocalFileStream(file, vidEl)
            }}
          />

          <LightsDimOverlay
            onComplete={() => {
              const vid = document.querySelector('.video-container video') as HTMLVideoElement | null
              if (vid && vid.paused) {
                vid.play().catch(() => {})
              }
            }}
          />
          <HoldHandOverlay />
          <TouchpointOverlay />
          <IntermissionOverlay />
          <PokeOverlay />
          <CountdownOverlay />
          <SyncToast />
          <EmojiReaction />
          <Suspense fallback={null}>
            <SleepModeOverlay showPicker={showSleepPicker} onClosePicker={() => setShowSleepPicker(false)} />
          </Suspense>

          <FaceCamBar
            roomId={roomId || ''}
            userName={userName}
            canFaceCam={plan.canFaceCam}
          />
        </div>

        {/* Right / Bottom Panel */}
        <aside
          className={`flex-1 md:flex-none md:w-[370px] flex flex-col overflow-hidden min-h-0 ${
            isChatOpen ? 'flex' : 'flex md:hidden'
          }`}
          style={{ borderLeft: '1px solid var(--border)', borderTop: '1px solid var(--border)' }}
        >
          <div className="flex gap-1.5 px-3 py-2 shrink-0 glass-strong" style={{ borderBottom: '1px solid var(--border)' }}>
            <button
              onClick={() => setPanelTab('chat')}
              className="flex-1 py-1.5 rounded-full text-xs font-semibold transition-all"
              style={
                panelTab === 'chat'
                  ? { background: 'var(--elevated)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }
                  : { color: 'var(--muted)', border: '1px solid transparent' }
              }
            >
              💬 Chat
            </button>
            <button
              onClick={() => setPanelTab('couple')}
              className="flex-1 py-1.5 rounded-full text-xs font-semibold transition-all"
              style={
                panelTab === 'couple'
                  ? { background: 'var(--elevated)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }
                  : { color: 'var(--muted)', border: '1px solid transparent' }
              }
            >
              💛 Our Story ({coupleData.watchlist.length})
            </button>
          </div>

          <div className="flex-1 overflow-hidden min-h-0">
            {panelTab === 'chat' ? (
              <ChatSidebar />
            ) : (
              <Suspense fallback={null}>
                <CoupleSpace onOpenSource={() => setShowSource(true)} onOpenTicket={() => setShowTicketModal(true)} />
              </Suspense>
            )}
          </div>
        </aside>
      </div>

      {/* Polaroid Memory Modal */}
      {showMemoryModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(23,37,54,0.84)', backdropFilter: 'blur(10px)' }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowMemoryModal(false) }}
        >
          <div className="paper-keepsake rounded-2xl max-w-sm w-full p-5 space-y-3 anim-scale-in">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: '#762f46' }}>
                📸 SAVE POLAROID MEMORY
              </span>
              <button onClick={() => setShowMemoryModal(false)} className="text-sm" style={{ color: '#68656b' }}>✕</button>
            </div>
            {memorySnap && (
              <img src={memorySnap} alt="Scene capture" className="w-full h-36 object-cover rounded-xl" />
            )}
            <input
              className="w-full rounded-xl px-3.5 py-2 text-xs outline-none"
              style={{ background: '#f1e9dc', color: '#28282c', border: '1px solid rgba(40,40,44,0.12)' }}
              placeholder="Movie title..."
              value={memoryMovie}
              onChange={(e) => setMemoryMovie(e.target.value)}
            />
            <textarea
              rows={2}
              className="w-full rounded-xl px-3.5 py-2 text-sm outline-none resize-none"
              style={{ background: '#f1e9dc', color: '#28282c', border: '1px solid rgba(40,40,44,0.12)' }}
              placeholder="Write a memory note for Addaulat & Saddiq..."
              value={memoryCaption}
              onChange={(e) => setMemoryCaption(e.target.value)}
              autoFocus
            />
            <button onClick={savePolaroidMemory} className="btn-burgundy w-full py-2.5 text-xs">
              Save to Our Story 💛
            </button>
          </div>
        </div>
      )}

      {showSource && (
        <Suspense fallback={null}>
          <SourceModal
            onClose={() => setShowSource(false)}
            onStartScreenShare={startScreenShare}
            onOpenBrowser={() => setShowBrowser(true)}
            streamError={streamError}
          />
        </Suspense>
      )}

      {showTicketModal && (
        <Suspense fallback={null}>
          <TicketGeneratorModal
            roomId={roomId || 'PLUTO-CINEMA'}
            onClose={() => setShowTicketModal(false)}
          />
        </Suspense>
      )}

      {showBrowser && (
        <Suspense fallback={null}>
          <MovieBrowser onClose={() => setShowBrowser(false)} />
        </Suspense>
      )}

      {!plan.isPersonalMode && showWarning && !sessionEnded && (
        <UpgradeWarningBanner onDismiss={dismissWarning} />
      )}
      {!plan.isPersonalMode && sessionEnded && <SessionEndedOverlay />}
    </div>
  )
}
