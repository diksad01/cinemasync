import { useState, useEffect, useRef } from 'react'
import { api } from '@/lib/api'
import { useStore } from '@/store'
import { getSocket } from '@/hooks/useSocket'
import type { TinderMovie } from '@somniwatch/shared'

const TINDER_GENRES = ['All', 'Romance', 'Comedy', 'Drama', 'Sci-Fi', 'Animation', 'Thriller', 'Horror']
const MOOD_TAGS = ['Cozy night 🕯', 'Made us cry 😭', 'Best laugh 😂', 'Plot twist 🤯', 'Comfort watch 💛']
const WHEEL_COLORS = ['#762f46', '#1e3046', '#8f5d38', '#2c4460', '#5a2639', '#324d6e']

export default function CoupleSpace({
  onOpenSource,
  onOpenTicket,
}: {
  onOpenSource?: () => void
  onOpenTicket?: () => void
}) {
  const {
    roomId,
    userName,
    coupleData,
    tinderMatch,
    setTinderMatch,
    wheelResult,
    setWheelResult,
    setVideoUrl,
    addToQueue,
    addMessage,
  } = useStore()

  const [subTab, setSubTab] = useState<'watchlist' | 'picker' | 'story' | 'ticket'>('watchlist')
  const [pickerMode, setPickerMode] = useState<'tinder' | 'wheel'>('tinder')

  // Watchlist form
  const [wlTitle, setWlTitle] = useState('')
  const [wlPlatform, setWlPlatform] = useState('')
  const [wlUrl, setWlUrl] = useState('')

  // Tinder deck
  const [genre, setGenre] = useState('All')
  const [deck, setDeck] = useState<TinderMovie[]>([])
  const [deckIndex, setDeckIndex] = useState(0)
  const [loadingDeck, setLoadingDeck] = useState(false)
  const dragStartX = useRef<number | null>(null)
  const [dragOffset, setDragOffset] = useState(0)

  // Spin-the-wheel
  const [wheelInput, setWheelInput] = useState('')
  const [wheelItems, setWheelItems] = useState<string[]>([])
  const [wheelRotation, setWheelRotation] = useState(0)
  const [isSpinning, setIsSpinning] = useState(false)

  // Diary form
  const [diaryTitle, setDiaryTitle] = useState('')
  const [diaryRating, setDiaryRating] = useState(9)
  const [diaryNote, setDiaryNote] = useState('')
  const [diaryMood, setDiaryMood] = useState(MOOD_TAGS[0])
  const [diaryMinutes, setDiaryMinutes] = useState(110)

  // Rating modal inline per diary item
  const [ratingTargetId, setRatingTargetId] = useState<string | null>(null)
  const [inlineScore, setInlineScore] = useState(8)
  const [inlineNote, setInlineNote] = useState('')

  // Ticket customizer
  const [metaCinema, setMetaCinema] = useState(coupleData.cinemaName || "Saddiq & Addaulat's Cinema")
  const [metaNote, setMetaNote] = useState(coupleData.welcomeNote || '')
  const [metaTonight, setMetaTonight] = useState(coupleData.tonightTitle || '')
  const [metaDate, setMetaDate] = useState(coupleData.nextDateNight || '')
  const [metaSaved, setMetaSaved] = useState(false)

  useEffect(() => {
    setMetaCinema(coupleData.cinemaName || "Saddiq & Addaulat's Cinema")
    setMetaNote(coupleData.welcomeNote || '')
    setMetaTonight(coupleData.tonightTitle || '')
    setMetaDate(coupleData.nextDateNight || '')
  }, [coupleData.cinemaName, coupleData.welcomeNote, coupleData.tonightTitle, coupleData.nextDateNight])

  // Populate default wheel items from unwatched watchlist or curated classics
  useEffect(() => {
    const unwatched = coupleData.watchlist.filter((w) => !w.watched).map((w) => w.title).slice(0, 8)
    if (unwatched.length >= 2) {
      setWheelItems(unwatched)
    } else if (wheelItems.length === 0) {
      setWheelItems(['Before Sunrise', 'La La Land', 'Past Lives', 'About Time', 'Spirited Away', 'Her'])
    }
  }, [coupleData.watchlist.length])

  // Animate synced wheel spin when server broadcasts `wheel_spun`
  useEffect(() => {
    if (!wheelResult) return
    setWheelItems(wheelResult.items)
    const sliceAngle = 360 / wheelResult.items.length
    const targetSliceCenter = wheelResult.winnerIndex * sliceAngle + sliceAngle / 2
    // Pointer is at top (0deg); spin 5 full turns + align slice center to top
    const nextAngle = wheelRotation + 1800 + (360 - (wheelRotation % 360)) + (360 - targetSliceCenter)
    setIsSpinning(true)
    setWheelRotation(nextAngle)
    const t = setTimeout(() => setIsSpinning(false), 3800)
    return () => clearTimeout(t)
  }, [wheelResult?.spunAt])

  const loadDeck = async (g: string) => {
    setGenre(g)
    setLoadingDeck(true)
    try {
      const { data } = await api.get(`/api/tinder/deck?genre=${encodeURIComponent(g)}`)
      setDeck(Array.isArray(data) ? data : [])
      setDeckIndex(0)
    } catch {
      setDeck([])
    }
    setLoadingDeck(false)
  }

  useEffect(() => {
    if (subTab === 'picker' && pickerMode === 'tinder' && deck.length === 0) {
      loadDeck(genre)
    }
  }, [subTab, pickerMode])

  const addWatchlist = () => {
    if (!wlTitle.trim()) return
    getSocket()?.emit('watchlist_add', {
      title: wlTitle.trim(),
      platform: wlPlatform.trim(),
      url: wlUrl.trim(),
    })
    setWlTitle('')
    setWlPlatform('')
    setWlUrl('')
  }

  const playWatchlistItem = (url?: string, title?: string) => {
    if (!url) {
      onOpenSource?.()
      return
    }
    const isYT = /youtube\.com|youtu\.be/i.test(url)
    const videoType = isYT ? 'youtube' : 'direct'
    setVideoUrl(url, videoType)
    getSocket()?.emit('sync_url', { url, videoType })
    addMessage({
      id: crypto.randomUUID(),
      userId: 'system',
      name: 'System',
      text: `🎬 Now playing from Watchlist: ${title || url}`,
      timestamp: Date.now(),
      isSystem: true,
    })
  }

  const swipeMovie = (liked: boolean) => {
    const current = deck[deckIndex]
    if (!current) return
    getSocket()?.emit('tinder_swipe', { movie: current, liked })
    setDragOffset(0)
    setDeckIndex((i) => i + 1)
  }

  const spinWheel = () => {
    if (wheelItems.length < 2 || isSpinning) return
    setWheelResult(null)
    getSocket()?.emit('wheel_spin', { items: wheelItems })
  }

  const addDiaryEntry = () => {
    if (!diaryTitle.trim()) return
    getSocket()?.emit('diary_add', {
      title: diaryTitle.trim(),
      durationMinutes: diaryMinutes,
      rating: diaryRating,
      note: diaryNote.trim(),
      mood: diaryMood,
    })
    setDiaryTitle('')
    setDiaryNote('')
  }

  const submitPartnerRating = (id: string) => {
    getSocket()?.emit('diary_rate', { id, rating: inlineScore, note: inlineNote.trim() })
    setRatingTargetId(null)
    setInlineNote('')
  }

  const saveTicketMeta = () => {
    getSocket()?.emit('couple_meta_update', {
      cinemaName: metaCinema,
      welcomeNote: metaNote,
      tonightTitle: metaTonight,
      nextDateNight: metaDate,
    })
    setMetaSaved(true)
    setTimeout(() => setMetaSaved(false), 2000)
  }

  const currentCard = deck[deckIndex]
  const totalHours = (coupleData.totalMinutesWatched / 60).toFixed(1)
  const milestones = [
    { label: 'First Night', unlocked: coupleData.diary.length >= 1 },
    { label: '5 Movies', unlocked: coupleData.diary.length >= 5 },
    { label: '10 Hours', unlocked: coupleData.totalMinutesWatched >= 600 },
    { label: 'Memory Keeper', unlocked: (coupleData.memories?.length || 0) >= 3 },
  ]

  // Merge diary entries and polaroid memories chronologically for Our Story timeline
  const timeline = [
    ...coupleData.diary.map((d) => ({ kind: 'diary' as const, ts: d.watchedAt, data: d })),
    ...(coupleData.memories || []).map((m) => ({ kind: 'memory' as const, ts: m.createdAt, data: m })),
  ].sort((a, b) => b.ts - a.ts)

  return (
    <div className="flex flex-col h-full w-full overflow-hidden glass-strong">
      {/* Sub-navigation */}
      <div className="flex gap-1 px-2.5 py-2 shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
        {[
          { key: 'watchlist' as const, label: `📝 List (${coupleData.watchlist.length})` },
          { key: 'picker' as const, label: '🎡 Picker' },
          { key: 'story' as const, label: `📖 Story (${timeline.length})` },
          { key: 'ticket' as const, label: '💌 Ticket' },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setSubTab(t.key)}
            className="flex-1 py-1.5 rounded-full text-[11px] font-semibold transition-all"
            style={
              subTab === t.key
                ? { background: 'var(--elevated)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }
                : { color: 'var(--muted)', border: '1px solid transparent' }
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Match Celebration Modal */}
      {tinderMatch && (
        <div
          className="m-3 p-4 rounded-2xl text-center anim-scale-in shrink-0 hero-velvet"
        >
          <span className="eyebrow">IT’S A MATCH</span>
          <h4 className="font-display text-lg font-semibold text-[#f7f1e8] mt-1">
            {tinderMatch.movie.title} ({tinderMatch.movie.year})
          </h4>
          <p className="font-handwritten text-xl mb-3" style={{ color: '#d9a6a8' }}>
            Both {tinderMatch.matchedBy.join(' & ')} swiped right!
          </p>
          <div className="flex gap-2 justify-center">
            <button
              onClick={() => {
                getSocket()?.emit('watchlist_add', {
                  title: tinderMatch.movie.title,
                  year: tinderMatch.movie.year,
                  poster: tinderMatch.movie.poster || '',
                  platform: 'Matched!',
                })
                setTinderMatch(null)
              }}
              className="btn-champagne px-4 py-1.5 text-xs"
            >
              + Add to Watchlist
            </button>
            <button
              onClick={() => setTinderMatch(null)}
              className="px-4 py-1.5 rounded-full text-xs"
              style={{ color: '#b7c0cc', border: '1px solid rgba(198,165,107,0.3)' }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* ── WATCHLIST ─────────────────────────────────────────────── */}
      {subTab === 'watchlist' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div className="p-3 rounded-2xl space-y-2" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <input
              className="sw-input text-xs py-2"
              placeholder="Movie or show to watch together..."
              value={wlTitle}
              onChange={(e) => setWlTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addWatchlist()}
            />
            <div className="flex gap-2">
              <input
                className="sw-input text-xs py-1.5 flex-1"
                placeholder="Where? (Prime, Netflix, Laptop)"
                value={wlPlatform}
                onChange={(e) => setWlPlatform(e.target.value)}
              />
              <button onClick={addWatchlist} className="btn-burgundy px-4 py-1.5 text-xs shrink-0">
                Add
              </button>
            </div>
            <input
              className="sw-input text-xs py-1.5"
              placeholder="Optional URL (YouTube, .m3u8, MP4)"
              value={wlUrl}
              onChange={(e) => setWlUrl(e.target.value)}
            />
          </div>

          {coupleData.watchlist.length === 0 ? (
            <div className="text-center py-8 space-y-1">
              <p className="font-handwritten text-2xl" style={{ color: 'var(--rose)' }}>
                Our queue is waiting…
              </p>
              <p className="text-xs" style={{ color: 'var(--faint)' }}>
                Add movies for our next cozy night in.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {coupleData.watchlist.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-2xl flex items-center gap-2.5"
                  style={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    opacity: item.watched ? 0.55 : 1,
                  }}
                >
                  <button
                    onClick={() => getSocket()?.emit('watchlist_toggle', { id: item.id })}
                    className="w-5 h-5 rounded-full flex items-center justify-center text-xs shrink-0"
                    style={{
                      background: item.watched ? 'var(--gold)' : 'transparent',
                      border: `1px solid ${item.watched ? 'var(--gold)' : 'var(--border-medium)'}`,
                      color: '#172536',
                    }}
                  >
                    {item.watched ? '✓' : ''}
                  </button>
                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-xs font-semibold truncate ${item.watched ? 'line-through' : ''}`}
                      style={{ color: 'var(--text)' }}
                    >
                      {item.title}
                    </p>
                    <p className="text-[10px] truncate" style={{ color: 'var(--muted)' }}>
                      {item.platform ? `${item.platform} · ` : ''}added by {item.addedBy}
                    </p>
                  </div>
                  {item.url && (
                    <button
                      onClick={() => {
                        playWatchlistItem(item.url, item.title)
                        addToQueue({ url: item.url!, title: item.title, type: /youtube|youtu\.be/i.test(item.url!) ? 'youtube' : 'direct' })
                      }}
                      className="px-2.5 py-1 rounded-full text-[10px] font-semibold shrink-0"
                      style={{ background: 'var(--gold)', color: '#172536' }}
                    >
                      ▶
                    </button>
                  )}
                  <button
                    onClick={() => getSocket()?.emit('watchlist_remove', { id: item.id })}
                    className="text-xs px-1.5 py-1 shrink-0"
                    style={{ color: 'var(--faint)' }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── PICKER (TINDER + SPIN THE WHEEL) ─────────────────────── */}
      {subTab === 'picker' && (
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
          <div className="flex gap-2 shrink-0">
            <button
              onClick={() => setPickerMode('tinder')}
              className="flex-1 py-1.5 rounded-full text-xs font-semibold"
              style={
                pickerMode === 'tinder'
                  ? { background: 'var(--burgundy)', color: '#fffdfc' }
                  : { background: 'var(--surface)', color: 'var(--muted)', border: '1px solid var(--border)' }
              }
            >
              💘 Swipe Match
            </button>
            <button
              onClick={() => setPickerMode('wheel')}
              className="flex-1 py-1.5 rounded-full text-xs font-semibold"
              style={
                pickerMode === 'wheel'
                  ? { background: 'var(--burgundy)', color: '#fffdfc' }
                  : { background: 'var(--surface)', color: 'var(--muted)', border: '1px solid var(--border)' }
              }
            >
              🎡 Date Wheel
            </button>
          </div>

          {pickerMode === 'tinder' ? (
            <>
              <div className="flex gap-1.5 overflow-x-auto pb-1 shrink-0">
                {TINDER_GENRES.map((g) => (
                  <button
                    key={g}
                    onClick={() => loadDeck(g)}
                    className="px-2.5 py-1 rounded-full text-[10px] font-semibold shrink-0"
                    style={
                      genre === g
                        ? { background: 'var(--gold)', color: '#172536' }
                        : { color: 'var(--muted)', border: '1px solid var(--border)' }
                    }
                  >
                    {g}
                  </button>
                ))}
              </div>

              {loadingDeck ? (
                <div className="flex-1 flex items-center justify-center text-xs" style={{ color: 'var(--muted)' }}>
                  Shuffling movies…
                </div>
              ) : !currentCard ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
                  <p className="font-handwritten text-2xl mb-2" style={{ color: 'var(--rose)' }}>All swiped through!</p>
                  <button onClick={() => loadDeck(genre)} className="btn-champagne px-5 py-2 text-xs">
                    Reload Deck
                  </button>
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-between">
                  <div
                    className="rounded-2xl overflow-hidden select-none touch-pan-y transition-transform"
                    style={{
                      background: 'var(--surface)',
                      border: '1px solid var(--gold-border)',
                      transform: `translateX(${dragOffset}px) rotate(${dragOffset * 0.04}deg)`,
                      boxShadow: 'var(--shadow-editorial)',
                    }}
                    onTouchStart={(e) => { dragStartX.current = e.touches[0].clientX }}
                    onTouchMove={(e) => {
                      if (dragStartX.current !== null) setDragOffset(e.touches[0].clientX - dragStartX.current)
                    }}
                    onTouchEnd={() => {
                      if (dragOffset > 70) swipeMovie(true)
                      else if (dragOffset < -70) swipeMovie(false)
                      else setDragOffset(0)
                      dragStartX.current = null
                    }}
                  >
                    {currentCard.poster ? (
                      <img src={currentCard.poster} alt={currentCard.title} className="w-full h-40 object-cover" />
                    ) : (
                      <div className="hero-velvet w-full h-32 flex flex-col items-center justify-center p-4 text-center">
                        <span className="text-2xl mb-1">🎬</span>
                        <span className="eyebrow">{currentCard.genres.join(' · ')}</span>
                      </div>
                    )}
                    <div className="p-3.5">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <h4 className="font-display font-semibold text-base leading-tight" style={{ color: 'var(--text)' }}>{currentCard.title}</h4>
                        {currentCard.rating && (
                          <span className="text-[11px] font-bold shrink-0" style={{ color: 'var(--gold)' }}>⭐ {currentCard.rating}</span>
                        )}
                      </div>
                      <p className="text-[11px] mb-2" style={{ color: 'var(--faint)' }}>
                        {currentCard.year} · {currentCard.genres.join(', ')}
                      </p>
                      <p className="text-xs leading-relaxed line-clamp-3" style={{ color: 'var(--muted)' }}>
                        {currentCard.overview}
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-3 pt-3">
                    <button
                      onClick={() => swipeMovie(false)}
                      className="flex-1 py-2.5 rounded-full text-xs font-bold"
                      style={{ background: 'rgba(248,113,113,0.14)', color: 'var(--red)', border: '1px solid rgba(248,113,113,0.3)' }}
                    >
                      ✕ Pass
                    </button>
                    <button
                      onClick={() => swipeMovie(true)}
                      className="flex-1 py-2.5 btn-champagne text-xs"
                    >
                      💛 Watch Tonight
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* ── SPIN THE WHEEL ── */
            <div className="space-y-3 flex-1 flex flex-col items-center">
              <div className="relative w-52 h-52 flex items-center justify-center my-1">
                {/* Top pointer */}
                <div
                  className="absolute -top-1 left-1/2 -translate-x-1/2 z-20 w-0 h-0"
                  style={{
                    borderLeft: '8px solid transparent',
                    borderRight: '8px solid transparent',
                    borderTop: '14px solid #c6a56b',
                  }}
                />
                <svg
                  viewBox="0 0 200 200"
                  className="w-full h-full rounded-full"
                  style={{
                    transform: `rotate(${wheelRotation}deg)`,
                    transition: 'transform 3.6s cubic-bezier(0.15, 0.85, 0.2, 1)',
                    border: '2px solid rgba(198,165,107,0.55)',
                    boxShadow: 'var(--shadow-editorial)',
                  }}
                >
                  {wheelItems.map((label, idx) => {
                    const count = wheelItems.length
                    const angle = (2 * Math.PI) / count
                    const start = idx * angle - Math.PI / 2
                    const end = start + angle
                    const x1 = 100 + 100 * Math.cos(start)
                    const y1 = 100 + 100 * Math.sin(start)
                    const x2 = 100 + 100 * Math.cos(end)
                    const y2 = 100 + 100 * Math.sin(end)
                    const largeArc = angle > Math.PI ? 1 : 0
                    const mid = start + angle / 2
                    const tx = 100 + 62 * Math.cos(mid)
                    const ty = 100 + 62 * Math.sin(mid)
                    const deg = (mid * 180) / Math.PI
                    return (
                      <g key={`${label}-${idx}`}>
                        <path
                          d={`M 100 100 L ${x1} ${y1} A 100 100 0 ${largeArc} 1 ${x2} ${y2} Z`}
                          fill={WHEEL_COLORS[idx % WHEEL_COLORS.length]}
                          stroke="rgba(198,165,107,0.35)"
                          strokeWidth="1"
                        />
                        <text
                          x={tx}
                          y={ty}
                          fill="#f7f1e8"
                          fontSize="8.5"
                          fontWeight="600"
                          textAnchor="middle"
                          dominantBaseline="middle"
                          transform={`rotate(${deg}, ${tx}, ${ty})`}
                        >
                          {label.length > 13 ? label.slice(0, 12) + '…' : label}
                        </text>
                      </g>
                    )
                  })}
                  <circle cx="100" cy="100" r="14" fill="#c6a56b" stroke="#172536" strokeWidth="2" />
                </svg>
              </div>

              {wheelResult && !isSpinning && (
                <div className="paper-keepsake rounded-2xl px-4 py-2.5 text-center w-full anim-scale-in">
                  <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: '#762f46' }}>
                    TONIGHT’S PICK · SPUN BY {wheelResult.spunBy}
                  </span>
                  <div className="font-display font-semibold text-base" style={{ color: '#28282c' }}>
                    🎬 {wheelResult.winner}
                  </div>
                </div>
              )}

              <button
                onClick={spinWheel}
                disabled={isSpinning || wheelItems.length < 2}
                className="btn-champagne w-full py-2.5 text-xs disabled:opacity-40"
              >
                {isSpinning ? 'Spinning for both of us…' : 'Spin Together 🎡'}
              </button>

              <div className="w-full flex gap-1.5">
                <input
                  className="sw-input text-xs py-1.5 flex-1 rounded-full"
                  placeholder="Add option to wheel..."
                  value={wheelInput}
                  onChange={(e) => setWheelInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && wheelInput.trim()) {
                      setWheelItems((prev) => [...prev.slice(0, 11), wheelInput.trim()])
                      setWheelInput('')
                    }
                  }}
                />
                <button
                  onClick={() => {
                    if (!wheelInput.trim()) return
                    setWheelItems((prev) => [...prev.slice(0, 11), wheelInput.trim()])
                    setWheelInput('')
                  }}
                  className="btn-burgundy px-3 py-1.5 text-xs"
                >
                  +
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 w-full">
                {wheelItems.map((it, idx) => (
                  <button
                    key={`${it}-${idx}`}
                    onClick={() => setWheelItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="px-2.5 py-0.5 rounded-full text-[10px]"
                    style={{ background: 'var(--surface)', color: 'var(--muted)', border: '1px solid var(--border)' }}
                    title="Click to remove"
                  >
                    {it} ✕
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── OUR STORY TIMELINE (DIARY + POLAROIDS + MILESTONES) ──── */}
      {subTab === 'story' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* Stats */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Nights', value: String(coupleData.diary.length) },
              { label: 'Hours', value: totalHours },
              { label: 'Streak', value: `${coupleData.streak} 🔥` },
            ].map((stat) => (
              <div key={stat.label} className="p-2.5 rounded-2xl text-center" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
                <div className="font-display font-semibold text-base" style={{ color: 'var(--gold)' }}>{stat.value}</div>
                <div className="text-[10px]" style={{ color: 'var(--muted)' }}>{stat.label}</div>
              </div>
            ))}
          </div>

          {/* Milestones */}
          <div className="flex flex-wrap gap-1.5">
            {milestones.map((m) => (
              <span
                key={m.label}
                className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold"
                style={
                  m.unlocked
                    ? { background: 'var(--gold-glow)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }
                    : { background: 'var(--surface)', color: 'var(--faint)', border: '1px solid var(--border)', opacity: 0.6 }
                }
              >
                {m.unlocked ? '✦ ' : '○ '}{m.label}
              </span>
            ))}
          </div>

          {/* Log a movie */}
          <div className="p-3 rounded-2xl space-y-2" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <input
              className="sw-input text-xs py-2"
              placeholder="Log a movie night..."
              value={diaryTitle}
              onChange={(e) => setDiaryTitle(e.target.value)}
            />
            <div className="flex gap-1 overflow-x-auto pb-1">
              {MOOD_TAGS.map((m) => (
                <button
                  key={m}
                  onClick={() => setDiaryMood(m)}
                  className="px-2 py-0.5 rounded-full text-[10px] shrink-0"
                  style={
                    diaryMood === m
                      ? { background: 'var(--burgundy)', color: '#fffdfc' }
                      : { background: 'var(--elevated)', color: 'var(--muted)' }
                  }
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <span style={{ color: 'var(--muted)' }}>Score: {diaryRating}/10</span>
              <input
                type="range"
                min={1}
                max={10}
                value={diaryRating}
                onChange={(e) => setDiaryRating(Number(e.target.value))}
                className="flex-1 accent-amber-400"
              />
              <input
                type="number"
                min={10}
                max={300}
                value={diaryMinutes}
                onChange={(e) => setDiaryMinutes(Number(e.target.value))}
                className="w-14 px-2 py-1 rounded-lg text-xs text-center"
                style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
              />
              <span className="text-[10px]" style={{ color: 'var(--faint)' }}>min</span>
            </div>
            <div className="flex gap-2">
              <input
                className="sw-input text-xs py-1.5 flex-1 rounded-full"
                placeholder="Memory note..."
                value={diaryNote}
                onChange={(e) => setDiaryNote(e.target.value)}
              />
              <button onClick={addDiaryEntry} className="btn-burgundy px-4 py-1.5 text-xs shrink-0">
                Save
              </button>
            </div>
          </div>

          {/* Unified Timeline (Polaroid Keepsakes + Diary Cards) */}
          <div className="space-y-2.5">
            {timeline.map((item) =>
              item.kind === 'memory' ? (
                <div key={item.data.id} className="paper-keepsake rounded-2xl p-3 space-y-2">
                  {item.data.imageDataUrl && (
                    <img
                      src={item.data.imageDataUrl}
                      alt={item.data.caption}
                      className="w-full h-32 object-cover rounded-xl"
                    />
                  )}
                  <div className="flex items-center justify-between text-[10px]" style={{ color: '#68656b' }}>
                    <span className="font-semibold uppercase tracking-wider" style={{ color: '#762f46' }}>
                      📸 {item.data.movieTitle}
                    </span>
                    <span>{new Date(item.data.createdAt).toLocaleDateString()}</span>
                  </div>
                  <p className="font-handwritten text-xl leading-snug" style={{ color: '#28282c' }}>
                    “{item.data.caption}”
                  </p>
                  <div className="flex items-center justify-between text-[10px]" style={{ color: '#68656b' }}>
                    <span>Captured by {item.data.createdBy}</span>
                    <button
                      onClick={() => getSocket()?.emit('memory_remove', { id: item.data.id })}
                      style={{ color: '#dc2626' }}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <div key={item.data.id} className="p-3 rounded-2xl space-y-2" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>{item.data.title}</p>
                    <span className="text-[10px] shrink-0" style={{ color: 'var(--faint)' }}>
                      {new Date(item.data.watchedAt).toLocaleDateString()}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {item.data.mood && (
                      <span className="px-2 py-0.5 rounded-full text-[10px]" style={{ background: 'var(--burgundy)', color: '#fffdfc' }}>
                        {item.data.mood}
                      </span>
                    )}
                    {Object.entries(item.data.ratings || {}).map(([who, score]) => (
                      <span
                        key={who}
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{ background: 'var(--gold-glow)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }}
                      >
                        {who}: ⭐ {score}/10
                      </span>
                    ))}
                  </div>

                  {Object.entries(item.data.notes || {}).map(([who, note]) => (
                    <p key={who} className="font-handwritten text-lg leading-snug" style={{ color: 'var(--rose)' }}>
                      “{note}” — {who}
                    </p>
                  ))}

                  {ratingTargetId === item.data.id ? (
                    <div className="pt-1 space-y-1.5">
                      <div className="flex items-center gap-2 text-[11px]">
                        <span style={{ color: 'var(--muted)' }}>Your score: {inlineScore}/10</span>
                        <input type="range" min={1} max={10} value={inlineScore} onChange={(e) => setInlineScore(Number(e.target.value))} className="flex-1 accent-amber-400" />
                      </div>
                      <div className="flex gap-1.5">
                        <input className="sw-input text-xs py-1 flex-1 rounded-full" placeholder="Your note..." value={inlineNote} onChange={(e) => setInlineNote(e.target.value)} />
                        <button onClick={() => submitPartnerRating(item.data.id)} className="btn-champagne px-3 py-1 text-[11px]">Save</button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        setRatingTargetId(item.data.id)
                        setInlineScore(item.data.ratings?.[userName] || 8)
                        setInlineNote(item.data.notes?.[userName] || '')
                      }}
                      className="text-[10px]"
                      style={{ color: 'var(--gold)' }}
                    >
                      + Add / update your rating
                    </button>
                  )}
                </div>
              )
            )}
          </div>
          {roomId && (
            <p className="text-[10px] text-center pt-1" style={{ color: 'var(--faint)' }}>
              Keepsakes saved for {roomId}
            </p>
          )}
        </div>
      )}

      {/* ── VIP TICKET CUSTOMIZER ────────────────────────────────── */}
      {subTab === 'ticket' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div className="paper-keepsake rounded-2xl p-4 space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: '#762f46' }}>
              LIVE TICKET PREVIEW FOR ADDAULAT
            </span>
            <div className="font-display font-semibold text-base" style={{ color: '#28282c' }}>{metaCinema}</div>
            {metaTonight && <div className="text-xs font-semibold" style={{ color: '#762f46' }}>Tonight: {metaTonight}</div>}
            <p className="font-handwritten text-xl" style={{ color: '#762f46' }}>“{metaNote}”</p>
          </div>

          <div className="p-3 rounded-2xl space-y-2.5" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <div>
              <label className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--gold)' }}>Cinema Name</label>
              <input className="sw-input text-xs py-2" value={metaCinema} onChange={(e) => setMetaCinema(e.target.value)} />
            </div>
            <div>
              <label className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--gold)' }}>Tonight’s Movie Title</label>
              <input className="sw-input text-xs py-2" placeholder="e.g. Past Lives" value={metaTonight} onChange={(e) => setMetaTonight(e.target.value)} />
            </div>
            <div>
              <label className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--gold)' }}>Welcome Note on Her Ticket</label>
              <textarea
                rows={2}
                className="sw-input text-xs py-2 resize-none"
                value={metaNote}
                onChange={(e) => setMetaNote(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--gold)' }}>Next Date Night</label>
              <input className="sw-input text-xs py-2" placeholder="e.g. Friday · 9:00 PM" value={metaDate} onChange={(e) => setMetaDate(e.target.value)} />
            </div>
            <button onClick={saveTicketMeta} className="btn-burgundy w-full py-2.5 text-xs">
              {metaSaved ? 'Saved to Ticket ✓' : 'Update VIP Ticket'}
            </button>
            {onOpenTicket && (
              <button
                onClick={onOpenTicket}
                className="btn-champagne w-full py-2.5 text-xs"
              >
                🎟 Generate &amp; Share VIP Ticket (PNG / WhatsApp)
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
