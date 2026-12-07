import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link, useSearchParams } from 'react-router-dom'
import { api } from '@/lib/api'
import { useStore } from '@/store'
import { useUsername } from '@/hooks/useUsername'
import ConstellationBackdrop from '@/components/ConstellationBackdrop'

interface CoupleMeta {
  cinemaName: string
  welcomeNote: string
  tonightTitle: string
  nextDateNight: string
  movieNightCount: number
  streak: number
}

export default function JoinPage() {
  const { roomId } = useParams<{ roomId: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { setUserName } = useStore()
  const { name: storedName, saveName } = useUsername()

  const [name, setName] = useState(storedName || 'Addaulat')
  const [roomInfo, setRoomInfo] = useState<{
    videoUrl: string | null
    userCount: number
    coupleMeta?: CoupleMeta
  } | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!roomId) return
    api
      .get(`/api/room/${roomId}`)
      .then(({ data }) => {
        setRoomInfo({ videoUrl: data.videoUrl, userCount: data.userCount, coupleMeta: data.coupleMeta })
        setLoading(false)
      })
      .catch(() => {
        setRoomInfo({ videoUrl: null, userCount: 0 })
        setLoading(false)
      })
  }, [roomId])

  const takeSeat = () => {
    if (!name.trim()) return setError('Please enter your name')
    saveName(name.trim())
    setUserName(name.trim())
    navigate(`/room/${roomId}`)
  }

  const meta = roomInfo?.coupleMeta
  const movieFromUrl = searchParams.get('movie')
  const timeFromUrl = searchParams.get('time')
  const noteFromUrl = searchParams.get('note')
  const effectiveMovie = movieFromUrl || meta?.tonightTitle || ''
  const effectiveTime = timeFromUrl || meta?.nextDateNight || ''
  const effectiveNote = noteFromUrl || meta?.welcomeNote || 'Grab a blanket, Addaulat — your seat is ready tonight.'

  return (
    <div
      className="min-h-[100dvh] flex items-center justify-center px-4 py-8 relative overflow-hidden"
      style={{ background: 'linear-gradient(135deg, #172536 0%, #1e2d44 55%, #3a1f32 100%)' }}
    >
      <ConstellationBackdrop className="absolute inset-0 w-full h-full opacity-80" />

      <div className="relative z-10 max-w-md w-full space-y-5">
        <div className="text-center anim-fade-up">
          <Link to="/" className="eyebrow hover:opacity-80 transition">
            OUR CINEMA · PRIVATE SCREENING
          </Link>
          <p className="font-handwritten text-2xl mt-1" style={{ color: '#d9a6a8' }}>
            You’ve been invited to tonight’s screening
          </p>
        </div>

        {loading ? (
          <div className="paper-keepsake rounded-2xl p-8 text-center anim-scale-in">
            <div className="anim-shimmer w-36 h-4 rounded mx-auto mb-3" />
            <div className="anim-shimmer w-56 h-3 rounded mx-auto" />
          </div>
        ) : (
          /* Warm Ivory VIP Admit-Two Cinema Ticket */
          <div className="paper-keepsake rounded-2xl overflow-hidden relative anim-scale-in">
            {/* Ticket stub notches */}
            <div
              className="hidden sm:block absolute -left-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full"
              style={{ background: '#1e2d44' }}
            />
            <div
              className="hidden sm:block absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full"
              style={{ background: '#2a2439' }}
            />

            {/* Header strip */}
            <div className="px-6 pt-6 pb-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[10px] font-semibold tracking-widest uppercase" style={{ color: '#762f46' }}>
                  ADMIT TWO · MOVIE NIGHT #{meta?.movieNightCount || 1}
                </span>
                <span
                  className="text-[11px] font-mono px-2.5 py-0.5 rounded-full"
                  style={{ background: '#f1e9dc', color: '#762f46', border: '1px solid rgba(118,47,70,0.2)' }}
                >
                  {roomId}
                </span>
              </div>

              <h1 className="font-display text-2xl font-semibold leading-snug mb-1" style={{ color: '#28282c' }}>
                {meta?.cinemaName || "Saddiq & Addaulat's Cinema"}
              </h1>

              {effectiveMovie && (
                <p className="text-xs font-semibold mb-1" style={{ color: '#762f46' }}>
                  Tonight’s Feature: {effectiveMovie}
                </p>
              )}

              {effectiveTime && (
                <p className="text-[11px] font-medium mb-2" style={{ color: '#68656b' }}>
                  🕒 {effectiveTime}
                </p>
              )}

              <div
                className="mt-3 p-3.5 rounded-xl"
                style={{ background: '#f7f1e8', border: '1px solid rgba(198,165,107,0.35)' }}
              >
                <p className="font-handwritten text-2xl leading-snug" style={{ color: '#762f46' }}>
                  “{effectiveNote}”
                </p>
              </div>
            </div>

            {/* Perforated divider */}
            <div className="border-t border-dashed mx-5" style={{ borderColor: 'rgba(40,40,44,0.18)' }} />

            {/* Lower Ticket Action Stub */}
            <div className="px-6 py-5 space-y-4">
              <div className="flex items-center justify-between text-xs" style={{ color: '#68656b' }}>
                <span>
                  {roomInfo && roomInfo.userCount > 0
                    ? `${roomInfo.userCount} already in theater`
                    : 'Theater is quiet and waiting'}
                </span>
                {meta && meta.streak > 0 && (
                  <span className="font-semibold" style={{ color: '#762f46' }}>
                    {meta.streak} night streak 🔥
                  </span>
                )}
              </div>

              {/* Quick identity pills */}
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: '#68656b' }}>
                  Your Name on the Ticket
                </label>
                <div className="flex gap-2 mb-2.5">
                  {['Addaulat', 'Saddiq'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setName(preset)}
                      className="px-3.5 py-1 rounded-full text-xs font-semibold transition-all"
                      style={
                        name.toLowerCase() === preset.toLowerCase()
                          ? { background: '#762f46', color: '#fffdfc' }
                          : { background: '#f1e9dc', color: '#28282c', border: '1px solid rgba(40,40,44,0.12)' }
                      }
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  className="w-full rounded-xl px-4 py-2.5 text-sm outline-none"
                  style={{ background: '#f1e9dc', color: '#28282c', border: '1px solid rgba(40,40,44,0.15)', fontSize: 16 }}
                  placeholder="Enter your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && takeSeat()}
                />
              </div>

              {error && <p className="text-xs font-medium" style={{ color: '#dc2626' }}>{error}</p>}

              <button onClick={takeSeat} className="btn-burgundy w-full py-3.5 text-sm">
                Take Your Seat →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
