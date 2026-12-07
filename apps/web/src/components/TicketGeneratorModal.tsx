import { useState, useEffect, useMemo } from 'react'
import { api } from '@/lib/api'
import { useStore } from '@/store'
import { getSocket } from '@/hooks/useSocket'
import {
  buildTicketInviteMessage,
  buildTicketShareUrl,
  renderTicketPngBlob,
  type TicketConfig,
} from '@/lib/ticketCanvas'

interface TicketGeneratorModalProps {
  roomId: string
  onClose: () => void
}

export default function TicketGeneratorModal({ roomId, onClose }: TicketGeneratorModalProps) {
  const { coupleData, setCoupleData } = useStore()

  const [cinemaName, setCinemaName] = useState(coupleData.cinemaName || "Saddiq & Addaulat's Cinema")
  const [movieTitle, setMovieTitle] = useState(coupleData.tonightTitle || '')
  const [showtime, setShowtime] = useState(coupleData.nextDateNight || 'Tonight · 9:00 PM')
  const [welcomeNote, setWelcomeNote] = useState(
    coupleData.welcomeNote || 'Grab a blanket, Addaulat — your seat is ready tonight.'
  )
  const [style, setStyle] = useState<'ivory' | 'midnight'>('ivory')
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')

  // Fetch saved couple metadata if opened directly from Landing before joining socket
  useEffect(() => {
    api
      .get(`/api/couple/${encodeURIComponent(roomId)}`)
      .then(({ data }) => {
        if (data?.coupleData) {
          setCoupleData(data.coupleData)
          setCinemaName((prev) => prev || data.coupleData.cinemaName)
          if (data.coupleData.tonightTitle) setMovieTitle((prev) => prev || data.coupleData.tonightTitle)
          if (data.coupleData.nextDateNight) setShowtime(data.coupleData.nextDateNight)
          if (data.coupleData.welcomeNote) setWelcomeNote(data.coupleData.welcomeNote)
        }
      })
      .catch(() => {})
  }, [roomId])

  const shareUrl = useMemo(
    () => buildTicketShareUrl(roomId, { movie: movieTitle, time: showtime, note: welcomeNote }),
    [roomId, movieTitle, showtime, welcomeNote]
  )

  const ticketConfig: TicketConfig = useMemo(
    () => ({
      roomId: roomId.toUpperCase(),
      cinemaName,
      movieTitle,
      showtime,
      welcomeNote,
      shareUrl,
      movieNightNumber: (coupleData.diary?.length || 0) + 1,
      style,
      guestName: 'Addaulat',
    }),
    [roomId, cinemaName, movieTitle, showtime, welcomeNote, shareUrl, coupleData.diary?.length, style]
  )

  const persistTicketMeta = async () => {
    const payload = {
      cinemaName,
      welcomeNote,
      tonightTitle: movieTitle,
      nextDateNight: showtime,
    }
    getSocket()?.emit('couple_meta_update', payload)
    try {
      const { data } = await api.post(`/api/couple/${encodeURIComponent(roomId)}/meta`, payload)
      if (data?.coupleData) setCoupleData(data.coupleData)
    } catch {}
  }

  const flash = (msg: string) => {
    setStatusMsg(msg)
    setTimeout(() => setStatusMsg(''), 2500)
  }

  const handleCopyAll = async () => {
    await persistTicketMeta()
    const msg = buildTicketInviteMessage(ticketConfig)
    await navigator.clipboard.writeText(msg).catch(() => {})
    flash('Ticket invite & room link copied ✓')
  }

  const handleWhatsApp = async () => {
    await persistTicketMeta()
    const msg = buildTicketInviteMessage(ticketConfig)
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer')
    flash('Opened WhatsApp invite ✓')
  }

  const handleDownloadPng = async () => {
    setBusy(true)
    try {
      await persistTicketMeta()
      const blob = await renderTicketPngBlob(ticketConfig)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `our-cinema-ticket-${roomId.toLowerCase()}.png`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
      flash('Ticket PNG downloaded ✓')
    } catch {
      flash('Could not render ticket image')
    }
    setBusy(false)
  }

  const handleShareNative = async () => {
    setBusy(true)
    try {
      await persistTicketMeta()
      const blob = await renderTicketPngBlob(ticketConfig)
      const file = new File([blob], `our-cinema-ticket-${roomId.toLowerCase()}.png`, { type: 'image/png' })
      const text = buildTicketInviteMessage(ticketConfig)

      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: cinemaName,
          text,
          files: [file],
        })
        flash('Shared ticket & link ✓')
      } else if (navigator.share) {
        await navigator.share({
          title: cinemaName,
          text,
          url: shareUrl,
        })
        flash('Shared ticket link ✓')
      } else {
        await handleDownloadPng()
        await navigator.clipboard.writeText(text).catch(() => {})
        flash('Downloaded PNG & copied invite link ✓')
      }
    } catch {
      // user cancelled native share sheet
    }
    setBusy(false)
  }

  const isIvory = style === 'ivory'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      style={{ background: 'rgba(23,37,54,0.88)', backdropFilter: 'blur(12px)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        className="w-full max-w-2xl rounded-2xl overflow-hidden anim-scale-in max-h-[92dvh] flex flex-col"
        style={{ background: 'var(--surface)', border: '1px solid var(--border-medium)', boxShadow: 'var(--shadow-editorial)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
          <div>
            <span className="eyebrow">VIP SCREENING INVITATION</span>
            <h3 className="font-display font-semibold text-base" style={{ color: 'var(--text)' }}>
              Generate Ticket for Addaulat
            </h3>
          </div>
          <button onClick={onClose} className="text-sm px-2 py-1" style={{ color: 'var(--muted)' }}>✕</button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Style switcher */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>Ticket Card Style</span>
            <div className="flex gap-1.5">
              {[
                { id: 'ivory' as const, label: '🕯 Warm Ivory' },
                { id: 'midnight' as const, label: '🌙 Midnight Velvet' },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => setStyle(s.id)}
                  className="px-3 py-1 rounded-full text-xs font-semibold transition-colors"
                  style={
                    style === s.id
                      ? { background: 'var(--gold)', color: '#172536' }
                      : { background: 'var(--elevated)', color: 'var(--muted)', border: '1px solid var(--border)' }
                  }
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Live Ticket Preview */}
          <div
            className="rounded-2xl p-4 sm:p-5 relative overflow-hidden"
            style={{ background: 'linear-gradient(135deg, #172536 0%, #1e2d44 55%, #3a1f32 100%)', border: '1px solid rgba(198,165,107,0.4)' }}
          >
            <div
              className="rounded-2xl overflow-hidden flex flex-col sm:flex-row relative"
              style={{
                background: isIvory ? '#fffdfc' : '#1e3046',
                color: isIvory ? '#28282c' : '#f7f1e8',
                border: '1px solid rgba(198,165,107,0.55)',
              }}
            >
              {/* Main Ticket Left */}
              <div className="flex-1 p-4 sm:p-5 space-y-2">
                <div className="text-[10px] font-semibold tracking-widest uppercase" style={{ color: isIvory ? '#762f46' : '#c6a56b' }}>
                  ADMIT TWO · MOVIE NIGHT #{ticketConfig.movieNightNumber}
                </div>
                <div className="font-display text-xl font-semibold leading-tight">{cinemaName || "Saddiq & Addaulat's Cinema"}</div>
                {movieTitle.trim() && (
                  <div className="text-xs font-semibold" style={{ color: isIvory ? '#762f46' : '#c6a56b' }}>
                    🎬 Tonight: {movieTitle}
                  </div>
                )}
                {showtime.trim() && (
                  <div className="text-[11px]" style={{ color: isIvory ? '#68656b' : '#b7c0cc' }}>
                    🕒 {showtime}
                  </div>
                )}
                <div
                  className="p-2.5 rounded-xl mt-2"
                  style={{
                    background: isIvory ? '#f7f1e8' : '#172536',
                    border: '1px solid rgba(198,165,107,0.3)',
                  }}
                >
                  <p className="font-handwritten text-xl leading-snug" style={{ color: isIvory ? '#762f46' : '#d9a6a8' }}>
                    “{welcomeNote}”
                  </p>
                </div>
                <p className="text-[10px] font-mono truncate pt-1" style={{ color: isIvory ? '#68656b' : '#b7c0cc' }}>
                  {shareUrl}
                </p>
              </div>

              {/* Right Stub */}
              <div
                className="sm:w-36 p-4 flex sm:flex-col items-center justify-between sm:justify-center gap-2 border-t sm:border-t-0 sm:border-l border-dashed"
                style={{ borderColor: isIvory ? 'rgba(40,40,44,0.2)' : 'rgba(198,165,107,0.35)' }}
              >
                <span className="text-[10px] font-semibold tracking-widest uppercase" style={{ color: isIvory ? '#762f46' : '#c6a56b' }}>
                  VIP PASS
                </span>
                <span className="font-display text-lg font-semibold">S &amp; A</span>
                <span
                  className="px-3 py-1 rounded-full font-mono text-xs font-bold"
                  style={{
                    background: isIvory ? '#762f46' : '#c6a56b',
                    color: isIvory ? '#fffdfc' : '#172536',
                  }}
                >
                  {roomId.toUpperCase()}
                </span>
              </div>
            </div>
          </div>

          {/* Ticket Customization Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--gold)' }}>Cinema Name</label>
              <input className="sw-input text-xs py-2" value={cinemaName} onChange={(e) => setCinemaName(e.target.value)} />
            </div>
            <div>
              <label className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--gold)' }}>Showtime</label>
              <input className="sw-input text-xs py-2" placeholder="Tonight · 9:00 PM" value={showtime} onChange={(e) => setShowtime(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--gold)' }}>Tonight’s Movie</label>
              <input className="sw-input text-xs py-2" placeholder="e.g. Past Lives (or leave blank for Surprise!)" value={movieTitle} onChange={(e) => setMovieTitle(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--gold)' }}>Personal Note for Addaulat</label>
              <textarea
                rows={2}
                className="sw-input text-xs py-2 resize-none"
                value={welcomeNote}
                onChange={(e) => setWelcomeNote(e.target.value)}
              />
            </div>
          </div>

          {statusMsg && (
            <div className="text-center text-xs font-semibold" style={{ color: 'var(--green)' }}>
              {statusMsg}
            </div>
          )}

          {/* Share Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button onClick={handleWhatsApp} disabled={busy} className="btn-burgundy py-2.5 px-4 text-xs flex items-center justify-center gap-2">
              <span>💬</span> Send on WhatsApp (Link + Note)
            </button>
            <button onClick={handleShareNative} disabled={busy} className="btn-champagne py-2.5 px-4 text-xs flex items-center justify-center gap-2">
              <span>📤</span> Share Ticket Image + Link
            </button>
            <button
              onClick={handleDownloadPng}
              disabled={busy}
              className="py-2.5 px-4 rounded-full text-xs font-semibold"
              style={{ background: 'var(--elevated)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              🖼 Download Ticket PNG
            </button>
            <button
              onClick={handleCopyAll}
              disabled={busy}
              className="py-2.5 px-4 rounded-full text-xs font-semibold"
              style={{ background: 'var(--elevated)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }}
            >
              🔗 Copy Link &amp; Invite Text
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
