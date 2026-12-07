import { useState, useEffect, useRef } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useStore } from '@/store'
import { useRipple } from '@/hooks/useRipple'
import { usePlan } from '@/hooks/usePlan'
import { api } from '@/lib/api'

interface SearchResult {
  id: number | string
  title: string
  year?: string
  poster?: string | null
  thumbnail?: string
  identifier?: string
  directUrl?: string
  source: 'omdb' | 'archive'
}

const PLAN_LABELS: Record<string, { icon: string; name: string }> = {
  free:     { icon: '✨', name: 'Free' },
  solo:     { icon: '💛', name: 'Solo' },
  couples:  { icon: '❤️', name: 'Couples' },
  team:     { icon: '👥', name: 'Team' },
  master:   { icon: '★',  name: 'Master' },
  personal: { icon: '💛', name: 'Couple Mode' },
}

export default function CreateRoom() {
  const { userName, setUserName, setLocalFileRequest } = useStore()
  const navigate = useNavigate()
  const ripple = useRipple()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(userName || '')
  const [url, setUrl] = useState('')
  const [tab, setTab] = useState<'url' | 'screen' | 'local' | 'search' | 'upload'>('url')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [coupleSlug, setCoupleSlug] = useState(() => localStorage.getItem('sw_couple_slug') || 'pluto-cinema')
  const { tier: plan, canUpload, isPersonalMode, user: fireUser } = usePlan()

  useEffect(() => { if (userName) setName(userName) }, [userName])

  const makeCode = () =>
    Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('')

  const search = async () => {
    if (!query.trim()) return
    setLoading(true); setError(''); setResults([])
    try {
      const { data } = await api.get(`/api/omdb/search?q=${encodeURIComponent(query)}`)
      if (data.results?.length) setResults(data.results.map((m: any) => ({ ...m, source: 'omdb' })))
      else setError('No results found')
    } catch { setError('Search failed') }
    setLoading(false)
  }

  const extractVideo = async () => {
    if (!url.trim()) return
    setLoading(true); setError('')
    try {
      const { data } = await api.get(`/api/extract?url=${encodeURIComponent(url)}`)
      if (data.url) {
        setUrl(data.url)
        setError('')
      }
    } catch {
      // URL might be direct
    }
    setLoading(false)
  }

  const handleFileSelect = (file: File) => {
    if (!file.type.startsWith('video/')) {
      setError('Please select a video file')
      return
    }
    setUploadFile(file)
    setError('')
  }

  const openCoupleRoom = async () => {
    if (!name.trim()) return setError('Enter your name first')
    const slug = coupleSlug.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '') || 'pluto-cinema'
    localStorage.setItem('sw_couple_slug', slug)
    setUserName(name.trim())
    try {
      await api.post('/api/create-permanent-room', { slug, userName: name.trim() })
    } catch {}
    navigate(`/room/${slug.toUpperCase()}`)
  }

  const createRoom = async (allowEmpty = false) => {
    if (!name.trim()) return setError('Enter your name')
    setUserName(name.trim())
    const tempCode = makeCode()

    if (tab === 'upload' && uploadFile) {
      setLoading(true)
      setError('')
      setUploadProgress(0)
      try {
        const form = new FormData()
        form.append('video', uploadFile)
        const { data } = await api.post(`/api/upload/${tempCode}`, form, {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (e) => {
            if (e.total) setUploadProgress(Math.round((e.loaded / e.total) * 100))
          },
        })
        localStorage.setItem('sw_pending_url', data.url)
        setLoading(false)
        navigate(`/room/${tempCode}`)
        return
      } catch {
        setError('Upload failed — try Instant Local Stream instead!')
        setLoading(false)
        return
      }
    }

    if (url.trim()) {
      localStorage.setItem('sw_pending_url', url.trim())
    } else if (!allowEmpty && tab === 'url') {
      return setError('Paste a URL or click "Open Empty Room" to pick inside')
    }
    navigate(`/room/${tempCode}`)
  }

  const planMeta = PLAN_LABELS[plan] || PLAN_LABELS.personal

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'var(--bg)' }}>
      <div className="orb orb-gold" style={{ width: 500, height: 500, top: '-15%', right: '-10%', animationDuration: '10s' }} />
      <div className="orb orb-cyan" style={{ width: 400, height: 400, bottom: '-10%', left: '-5%', animationDuration: '13s', animationDelay: '-4s' }} />

      {/* Nav */}
      <nav className="relative z-10 flex items-center justify-between px-6 py-4 max-w-4xl mx-auto anim-fade-in">
        <a href="/" className="text-sw-gold font-bold text-xl interactive">SomniWatch</a>
        <div className="flex items-center gap-4">
          {!isPersonalMode && <Link to="/pricing" className="text-xs interactive" style={{ color: 'var(--muted)' }}>Pricing</Link>}
          {!isPersonalMode && (fireUser ? (
            <Link to="/account" className="flex items-center gap-2 interactive">
              <span
                className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                style={{ background: 'var(--gold-glow)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }}
              >
                {planMeta.icon} {planMeta.name}
              </span>
            </Link>
          ) : (
            <Link to="/account" className="text-xs font-medium interactive" style={{ color: 'var(--gold)' }}>Sign In</Link>
          ))}
          {isPersonalMode && (
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full" style={{ background: 'var(--gold-glow)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }}>
              {planMeta.icon} {planMeta.name}
            </span>
          )}
        </div>
      </nav>

      <div className="relative z-10 max-w-xl mx-auto px-6 pt-8 pb-16 anim-scale-in">
        <h1 className="text-2xl font-bold mb-6 anim-fade-up">Start a Watch Night</h1>

        {/* Name */}
        <div className="anim-fade-up" style={{ animationDelay: '60ms' }}>
          <label className="block text-sm mb-2" style={{ color: 'var(--muted)' }}>Your name</label>
          <input
            className="sw-input mb-5"
            placeholder="Enter your name"
            value={name}
            onChange={e => setName(e.target.value)}
          />
        </div>

        {/* Private Couple Room quick card */}
        <div className="card card-gold p-4 mb-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold" style={{ color: 'var(--gold)' }}>💛 Private Couple Cinema</span>
            <span className="text-[10px]" style={{ color: 'var(--muted)' }}>Saves watchlist &amp; diary</span>
          </div>
          <div className="flex gap-2">
            <input
              className="sw-input text-sm py-2 flex-1"
              value={coupleSlug}
              onChange={(e) => setCoupleSlug(e.target.value)}
              placeholder="pluto-cinema"
            />
            <button onClick={openCoupleRoom} className="btn-primary px-4 py-2 text-xs shrink-0">
              Open →
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-4 mb-4 anim-fade-up overflow-x-auto pb-1">
          {[
            { key: 'url' as const, label: 'Paste URL' },
            { key: 'screen' as const, label: 'Screen Share' },
            { key: 'local' as const, label: 'Instant Local' },
            { key: 'search' as const, label: 'Search' },
            { key: 'upload' as const, label: 'Upload' },
          ].map(t => (
            <button
              key={t.key}
              className={`text-sm font-medium pb-1 transition-all duration-200 whitespace-nowrap ${tab === t.key ? 'text-sw-gold border-b-2 border-sw-gold' : 'text-sw-muted hover:text-sw-text'}`}
              onClick={() => { setTab(t.key); setError('') }}
            >{t.label}</button>
          ))}
        </div>

        {/* Paste URL */}
        {tab === 'url' && (
          <div className="flex gap-2 mb-6">
            <input
              className="sw-input flex-1"
              placeholder="YouTube, .m3u8 HLS, or MP4 URL..."
              value={url}
              onChange={e => setUrl(e.target.value)}
            />
            <button onClick={(e) => { ripple(e); extractVideo() }} disabled={loading} className="btn-primary px-4 py-3 text-sm shrink-0">
              {loading ? '…' : 'Load'}
            </button>
          </div>
        )}

        {/* Screen Share */}
        {tab === 'screen' && (
          <div className="card p-5 mb-6 space-y-3">
            <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
              Enter the room first, then click <strong style={{ color: 'var(--gold)' }}>🎬 Watch → Screen Share</strong> to broadcast your browser tab or desktop in 1080p60 with stereo audio.
            </p>
            <button onClick={() => createRoom(true)} className="btn-primary w-full py-3 text-sm">
              Enter Room &amp; Share Screen →
            </button>
          </div>
        )}

        {/* Instant Local Stream */}
        {tab === 'local' && (
          <div className="card p-5 mb-6 space-y-3">
            <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
              Pick a downloaded movie file on your laptop and stream it live over WebRTC in 2 seconds — no waiting for uploads!
            </p>
            <input
              type="file"
              accept="video/*"
              className="sw-input text-xs"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) {
                  setLocalFileRequest(f)
                  createRoom(true)
                }
              }}
            />
          </div>
        )}

        {/* Search */}
        {tab === 'search' && (
          <div>
            <div className="flex gap-2 mb-4">
              <input
                className="sw-input flex-1"
                placeholder="Search any movie..."
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && search()}
              />
              <button onClick={(e) => { ripple(e); search() }} disabled={loading} className="btn-primary px-4 py-3 text-sm shrink-0">
                {loading ? '…' : 'Search'}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6 max-h-80 overflow-y-auto stagger">
              {results.map((r, i) => {
                const poster = r.poster || r.thumbnail || ''
                const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${r.title} ${r.year || ''} full movie`)}`
                return (
                  <button
                    key={r.id ?? r.identifier ?? i}
                    className="card p-2 text-left anim-fade-up flex flex-col"
                    onClick={() => window.open(ytSearchUrl, '_blank')}
                  >
                    {poster
                      ? <img src={poster} alt={r.title} className="w-full rounded-lg mb-2 object-cover" style={{ aspectRatio: '2/3', background: 'var(--surface)' }} />
                      : <div className="w-full rounded-lg mb-2 flex items-center justify-center text-3xl" style={{ aspectRatio: '2/3', background: 'var(--surface)' }}>🎬</div>
                    }
                    <p className="text-xs text-sw-text line-clamp-2">{r.title}</p>
                    {r.year && <p className="text-[10px] mt-0.5" style={{ color: 'var(--faint)' }}>{r.year}</p>}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Upload */}
        {tab === 'upload' && (
          <div className="mb-6">
            {!canUpload ? (
              <div className="card p-6 text-center">
                <p className="text-sm font-semibold mb-2">File upload requires a paid plan</p>
                <Link to="/pricing" className="btn-primary px-5 py-2 text-sm inline-block">View Plans</Link>
              </div>
            ) : (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) handleFileSelect(f)
                  }}
                />
                {!uploadFile ? (
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full card p-8 text-center cursor-pointer"
                    style={{ border: '2px dashed var(--gold-border)' }}
                  >
                    <div className="text-3xl mb-2">📁</div>
                    <p className="text-sm font-semibold">Drop a movie file or click to browse</p>
                    <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>MP4, MKV, WebM · Up to 4 GB</p>
                  </button>
                ) : (
                  <div className="card card-gold p-4 flex items-center justify-between">
                    <span className="text-sm truncate">{uploadFile.name}</span>
                    <button onClick={() => setUploadFile(null)} className="text-xs" style={{ color: 'var(--muted)' }}>✕</button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {url && tab === 'url' && (
          <div className="card card-gold p-3 mb-4">
            <p className="text-xs mb-1" style={{ color: 'var(--muted)' }}>Selected video</p>
            <p className="text-sm text-sw-text truncate">{url}</p>
          </div>
        )}

        {error && <p className="text-sm mb-4" style={{ color: 'var(--red)' }}>{error}</p>}

        {tab !== 'screen' && tab !== 'local' && (
          <div className="flex gap-3">
            <button
              onClick={(e) => { ripple(e); createRoom(false) }}
              disabled={loading || (tab === 'upload' && !canUpload)}
              className="btn-primary flex-1 py-3.5 text-sm anim-gold-pulse disabled:opacity-40"
            >
              {loading && uploadProgress > 0 ? `Uploading... ${uploadProgress}%` : 'Create Room →'}
            </button>
            <button
              onClick={() => createRoom(true)}
              className="px-4 py-3.5 rounded-xl text-xs font-semibold interactive"
              style={{ color: 'var(--muted)', border: '1px solid var(--border)' }}
            >
              Open Empty Room
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
