import { useRef, useState } from 'react'
import { api } from '@/lib/api'
import { useStore } from '@/store'
import { getSocket } from '@/hooks/useSocket'

interface SourceModalProps {
  onClose: () => void
  onStartScreenShare: (quality: '480p' | '720p' | '1080p') => Promise<boolean>
  onOpenBrowser: () => void
  streamError?: string | null
}

const STREAMING_LAUNCHPAD = [
  { name: 'Prime Video', url: 'https://www.primevideo.com/', icon: '🟦' },
  { name: 'Netflix', url: 'https://www.netflix.com/', icon: '🟥' },
  { name: 'YouTube Free', url: 'https://www.youtube.com/feed/storefront?bp=ogUCKAI%3D', icon: '▶' },
  { name: 'DStv Stream', url: 'https://www.dstv.com/stream/', icon: '📺' },
  { name: 'Plex Free', url: 'https://watch.plex.tv/', icon: '🟨' },
  { name: 'Crunchyroll', url: 'https://www.crunchyroll.com/', icon: '🟧' },
]

function detectVideoType(url: string): string {
  if (/youtube\.com|youtu\.be/i.test(url)) return 'youtube'
  if (/vimeo\.com|archive\.org\/embed/i.test(url)) return 'iframe'
  return 'direct'
}

export default function SourceModal({
  onClose,
  onStartScreenShare,
  onOpenBrowser,
  streamError,
}: SourceModalProps) {
  const [tab, setTab] = useState<'screen' | 'local' | 'link'>('screen')
  const [quality, setQuality] = useState<'480p' | '720p' | '1080p'>('720p')
  const [urlInput, setUrlInput] = useState('')
  const [extracting, setExtracting] = useState(false)
  const [error, setError] = useState('')
  const liveFileRef = useRef<HTMLInputElement>(null)
  const dualFileRef = useRef<HTMLInputElement>(null)

  const { setVideoUrl, setLocalFileRequest, addMessage } = useStore()
  const canScreenShare = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia

  const handleLoadLink = async () => {
    const raw = urlInput.trim()
    if (!raw) return
    setError('')
    let finalUrl = raw
    let vType = detectVideoType(raw)

    if (vType === 'direct' && !/\.(mp4|webm|m3u8|mkv|mov)(\?|$)/i.test(raw)) {
      setExtracting(true)
      try {
        const { data } = await api.get(`/api/extract?url=${encodeURIComponent(raw)}`)
        if (data?.url) {
          finalUrl = data.url
          vType = data.videoType === 'iframe' ? detectVideoType(data.url) : 'direct'
        }
      } catch {}
      setExtracting(false)
    }

    setVideoUrl(finalUrl, vType)
    getSocket()?.emit('sync_url', { url: finalUrl, videoType: vType })
    addMessage({
      id: crypto.randomUUID(),
      userId: 'system',
      name: 'System',
      text: `🎬 Loaded ${vType === 'youtube' ? 'YouTube' : 'video'} link`,
      timestamp: Date.now(),
      isSystem: true,
    })
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(23,37,54,0.86)', backdropFilter: 'blur(12px)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        className="w-full max-w-lg rounded-2xl overflow-hidden anim-scale-in max-h-[90dvh] flex flex-col"
        style={{ background: 'var(--surface)', border: '1px solid var(--border-medium)', boxShadow: 'var(--shadow-editorial)' }}
      >
        <div className="flex items-center justify-between px-5 py-3.5 shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
          <div>
            <span className="eyebrow">SCREENING SOURCE</span>
            <h3 className="font-display font-semibold text-base" style={{ color: 'var(--text)' }}>Choose What to Watch</h3>
          </div>
          <button onClick={onClose} className="text-sm px-2 py-1" style={{ color: 'var(--muted)' }}>✕</button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 px-5 pt-3 shrink-0">
          {[
            { key: 'screen' as const, label: '🖥 Screen Share' },
            { key: 'local' as const, label: '📁 Local Movie' },
            { key: 'link' as const, label: '🔗 Link / HLS' },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => { setTab(t.key); setError('') }}
              className="flex-1 py-2 rounded-full text-xs font-semibold transition-all"
              style={
                tab === t.key
                  ? { background: 'var(--gold)', color: '#172536' }
                  : { color: 'var(--muted)', border: '1px solid var(--border)' }
              }
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* ── SCREEN SHARE ── */}
          {tab === 'screen' && (
            canScreenShare ? (
              <div className="space-y-3.5">
                <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                  Open a movie tab on your laptop and stream it in real time to your partner with stereo audio.
                </p>

                {/* Streaming Launchpad */}
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--gold)' }}>
                    Quick Launchpad (Open Tab, Then Share)
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {STREAMING_LAUNCHPAD.map((site) => (
                      <button
                        key={site.name}
                        onClick={() => window.open(site.url, '_blank')}
                        className="px-2.5 py-2 rounded-xl text-[11px] font-medium flex items-center gap-1.5 transition-colors"
                        style={{ background: 'var(--elevated)', color: 'var(--text)', border: '1px solid var(--border)' }}
                      >
                        <span>{site.icon}</span>
                        <span className="truncate">{site.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quality */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs" style={{ color: 'var(--muted)' }}>Quality:</span>
                  {[
                    { key: '480p' as const, label: '480p Data-Saver' },
                    { key: '720p' as const, label: '720p Smooth' },
                    { key: '1080p' as const, label: '1080p60 HD' },
                  ].map((q) => (
                    <button
                      key={q.key}
                      onClick={() => setQuality(q.key)}
                      className="px-3 py-1 rounded-full text-xs font-semibold"
                      style={
                        quality === q.key
                          ? { background: 'var(--gold-glow)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }
                          : { color: 'var(--muted)', border: '1px solid var(--border)' }
                      }
                    >
                      {q.label}
                    </button>
                  ))}
                </div>

                {/* Anti-echo reminder */}
                <div className="p-3 rounded-xl text-[11px] leading-relaxed" style={{ background: 'var(--bg)', color: 'var(--muted)', border: '1px solid var(--border)' }}>
                  <strong style={{ color: 'var(--gold)' }}>Zero-Echo Tip:</strong> Always pick <strong style={{ color: 'var(--text)' }}>Chrome Tab</strong> (never “Entire Screen”) and check <strong style={{ color: 'var(--text)' }}>Share tab audio</strong> so she never hears her own voice echo. For Prime Video / Netflix without black screen, turn off Chrome Graphics Acceleration in <span className="font-mono">chrome://settings/system</span>.
                </div>

                {(streamError || error) && (
                  <p className="text-xs" style={{ color: 'var(--red)' }}>{streamError || error}</p>
                )}
                <button
                  onClick={async () => {
                    const ok = await onStartScreenShare(quality)
                    if (ok) onClose()
                  }}
                  className="btn-champagne w-full py-3 text-sm"
                >
                  Start Tab / Screen Share →
                </button>
              </div>
            ) : (
              <div className="text-center py-4 space-y-2">
                <p className="text-2xl">📱</p>
                <p className="text-xs font-semibold" style={{ color: 'var(--text)' }}>Mobile browsers watch — laptops host Screen Share</p>
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Have Saddiq start Screen Share from his laptop, or switch to the Link / Local tab here.
                </p>
              </div>
            )
          )}

          {/* ── INSTANT LOCAL MOVIE ── */}
          {tab === 'local' && (
            <div className="space-y-3">
              <input
                ref={liveFileRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) {
                    setVideoUrl(null, 'local_host')
                    setLocalFileRequest(f)
                    onClose()
                  }
                  e.target.value = ''
                }}
              />
              <input
                ref={dualFileRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) {
                    setVideoUrl(f.name, 'dual_local')
                    getSocket()?.emit('sync_url', { url: f.name, videoType: 'dual_local' })
                    onClose()
                  }
                  e.target.value = ''
                }}
              />

              <button
                onClick={() => liveFileRef.current?.click()}
                className="w-full p-4 rounded-2xl text-left transition-colors"
                style={{ background: 'var(--bg)', border: '1px solid var(--gold-border)' }}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-bold" style={{ color: 'var(--gold)' }}>⚡ Stream Live to Partner (2s start)</span>
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full font-semibold" style={{ background: 'var(--burgundy)', color: '#fffdfc' }}>Easiest</span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                  Pick an MP4/WebM/MKV from your laptop — streams directly via WebRTC in real time with zero upload.
                </p>
              </button>

              <button
                onClick={() => dualFileRef.current?.click()}
                className="w-full p-4 rounded-2xl text-left transition-colors"
                style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
              >
                <div className="text-sm font-bold mb-1" style={{ color: 'var(--text)' }}>📂 Dual Local File Sync (Saves Data)</div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                  If you both already downloaded the same movie file, 0 MB of video is streamed — only timestamps sync!
                </p>
              </button>

              <p className="text-[11px] px-1 leading-relaxed" style={{ color: 'var(--faint)' }}>
                Tip: If a 2hr <span className="font-mono">.mkv</span> only shows ~1 min or has no audio in the browser (incomplete download index or AC3/HEVC track), play it in <strong style={{ color: 'var(--muted)' }}>VLC</strong> and share the VLC window via <strong style={{ color: 'var(--muted)' }}>🖥 Screen Share</strong> instead.
              </p>
            </div>
          )}

          {/* ── LINK / HLS / YOUTUBE ── */}
          {tab === 'link' && (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                Paste any YouTube movie link, HLS (`.m3u8`), direct `.mp4`/`.webm`, Archive.org, or Vimeo link.
              </p>
              <input
                className="sw-input text-sm"
                placeholder="https://youtube.com/watch?v=... or https://.../stream.m3u8"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleLoadLink()}
              />
              {error && <p className="text-xs" style={{ color: 'var(--red)' }}>{error}</p>}
              <div className="flex gap-2">
                <button onClick={handleLoadLink} disabled={extracting} className="btn-burgundy flex-1 py-2.5 text-sm">
                  {extracting ? 'Extracting…' : 'Load Video →'}
                </button>
                <button
                  onClick={() => { onClose(); onOpenBrowser() }}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold"
                  style={{ border: '1px solid var(--border)', color: 'var(--muted)' }}
                >
                  🎬 Browse
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
