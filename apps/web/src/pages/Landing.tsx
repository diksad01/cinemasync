import { Link, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { api, getApiBase, setApiBase } from '@/lib/api'
import { useCursorGlow } from '@/hooks/useCursorGlow'
import { useIntersectionAnimation } from '@/hooks/useIntersectionAnimation'
import { IS_PERSONAL_MODE } from '@/hooks/usePlan'
import { useStore } from '@/store'
import { applyTheme } from '@/lib/themes'
import ConstellationBackdrop from '@/components/ConstellationBackdrop'
import TicketGeneratorModal from '@/components/TicketGeneratorModal'

const features = [
  { icon: '🎬', eyebrow: 'WATCH ANYTHING', title: 'Screen & Tab Cinema', desc: 'Share Prime Video, Netflix, DStv Stream, or VLC from your laptop — she watches on iPhone Safari with stereo sound.' },
  { icon: '⚡', eyebrow: 'ZERO WAIT', title: 'Instant Local Stream', desc: 'Stream a downloaded movie straight from your laptop in 2 seconds with synced .srt subtitles and zero upload.' },
  { icon: '🫶', eyebrow: 'COUPLE RITUALS', title: 'Made for Two', desc: 'VIP Cinema Ticket invites, Hold Hands pulse, 1-tap whispers, Polaroid memories, and a shared Our Story diary.' },
  { icon: '🌙', eyebrow: 'LATE NIGHTS', title: 'Starlight Sleep Mode', desc: 'Drift off together on voice or FaceCam as the movie gently fades out into a quiet starry night.' },
]

function FeatureCard({ icon, eyebrow, title, desc, index }: { icon: string; eyebrow: string; title: string; desc: string; index: number }) {
  const ref = useIntersectionAnimation('anim-fade-up')
  return (
    <div ref={ref} className="card p-6 group" style={{ animationDelay: `${index * 80}ms` }}>
      <div className="flex items-center justify-between mb-3">
        <span className="eyebrow">{eyebrow}</span>
        <span className="text-xl">{icon}</span>
      </div>
      <h3 className="font-display font-semibold text-lg mb-2" style={{ color: 'var(--text)' }}>{title}</h3>
      <p className="text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>{desc}</p>
    </div>
  )
}

export default function Landing() {
  useCursorGlow()
  const navigate = useNavigate()
  const { userName, setUserName, theme, setTheme } = useStore()

  const [coupleSlug, setCoupleSlug] = useState(() => localStorage.getItem('sw_couple_slug') || 'our-cinema')
  const [joinCode, setJoinCode] = useState('')
  const [openingCouple, setOpeningCouple] = useState(false)
  const [showTicketModal, setShowTicketModal] = useState(false)
  const [activeIdentity, setActiveIdentity] = useState(userName || 'Saddiq')
  const [backendUrl, setBackendUrl] = useState(() => getApiBase())
  const [showBackendCfg, setShowBackendCfg] = useState(false)
  const [backendSaved, setBackendSaved] = useState(false)

  useEffect(() => {
    if (userName) setActiveIdentity(userName)
  }, [userName])

  const toggleMidnightIvory = () => {
    const next = theme === 'our-ivory' ? 'our-midnight' : 'our-ivory'
    setTheme(next)
    applyTheme(next)
  }

  const openPrivateCinema = async () => {
    const cleanSlug = coupleSlug.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '') || 'our-cinema'
    localStorage.setItem('sw_couple_slug', cleanSlug)
    const finalName = activeIdentity.trim() || 'Saddiq'
    setUserName(finalName)
    setOpeningCouple(true)
    try {
      await api.post('/api/create-permanent-room', { slug: cleanSlug, userName: finalName })
    } catch {
      // already created
    }
    setOpeningCouple(false)
    navigate(`/room/${cleanSlug.toUpperCase()}`)
  }

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'var(--bg)' }}>
      {/* Soft Our Story ambient radial glows */}
      <div
        className="pointer-events-none fixed -top-24 left-1/2 -translate-x-1/2 w-[26rem] h-[26rem] rounded-full blur-3xl opacity-20"
        style={{ background: 'radial-gradient(circle, #c6a56b 0%, transparent 70%)' }}
      />
      <div
        className="pointer-events-none fixed -bottom-24 -right-20 w-[22rem] h-[22rem] rounded-full blur-3xl opacity-20"
        style={{ background: 'radial-gradient(circle, #d9a6a8 0%, transparent 70%)' }}
      />

      {/* Sticky Glassmorphic Header */}
      <header
        className="sticky top-0 z-30 h-[60px] glass"
        style={{ borderBottom: '1px solid var(--border)' }}
      >
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-2xl flex items-center justify-center font-display text-xs font-bold shrink-0"
              style={{
                background: '#172536',
                color: '#c6a56b',
                border: '1px solid rgba(198,165,107,0.45)',
              }}
            >
              S&amp;A
            </div>
            <div>
              <div className="font-display font-semibold text-base leading-tight" style={{ color: 'var(--text)' }}>
                Our Cinema
              </div>
              <div className="text-[10px] tracking-widest uppercase" style={{ color: 'var(--gold)' }}>
                Saddiq &amp; Addaulat
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!IS_PERSONAL_MODE && (
              <Link to="/pricing" className="text-xs px-3 py-1.5 rounded-full" style={{ color: 'var(--muted)' }}>
                Plans
              </Link>
            )}
            <button
              onClick={toggleMidnightIvory}
              className="px-3 py-1.5 rounded-full text-xs font-medium transition-colors"
              style={{
                background: 'var(--surface)',
                color: 'var(--gold)',
                border: '1px solid var(--border)',
              }}
            >
              {theme === 'our-ivory' ? '🌙 Midnight' : '🕯 Ivory'}
            </button>
            <Link to="/room/new" className="btn-burgundy text-xs px-4 py-2">
              + New Room
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 pt-8 pb-20 space-y-12">
        {/* Midnight-to-Plum Hero Spotlight Card */}
        <section className="hero-velvet rounded-2xl p-6 sm:p-10 relative overflow-hidden anim-fade-up">
          <ConstellationBackdrop className="absolute inset-0 w-full h-full opacity-80" />

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Left Editorial Intro */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="eyebrow">PRIVATE COUPLE CINEMA · MADE FOR TWO</span>
                <span
                  className="text-[10px] px-2.5 py-0.5 rounded-full font-semibold"
                  style={{ background: 'rgba(198,165,107,0.16)', color: '#c6a56b', border: '1px solid rgba(198,165,107,0.35)' }}
                >
                  2 / 2 Universe
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight leading-tight text-[#f7f1e8]">
                Saddiq &amp; Addaulat’s Cinema
              </h1>

              <p className="font-handwritten text-2xl sm:text-3xl" style={{ color: '#d9a6a8' }}>
                “Every little moment matters — even miles apart.”
              </p>

              <p className="text-sm leading-relaxed max-w-xl" style={{ color: '#b7c0cc' }}>
                A quiet, private theater built just for the two of us. Watch together on laptop, iPhone, or Android with FaceCam, synced whispers, and our own keepsake diary.
              </p>

              {/* Quick identity + room launcher */}
              <div className="pt-2 space-y-3 max-w-md">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] uppercase tracking-wider" style={{ color: '#b7c0cc' }}>Who’s entering?</span>
                  {['Saddiq', 'Addaulat'].map((person) => (
                    <button
                      key={person}
                      onClick={() => setActiveIdentity(person)}
                      className="px-3.5 py-1 rounded-full text-xs font-semibold transition-all"
                      style={
                        activeIdentity.toLowerCase() === person.toLowerCase()
                          ? { background: '#c6a56b', color: '#172536' }
                          : { background: 'rgba(247,241,232,0.08)', color: '#f7f1e8', border: '1px solid rgba(198,165,107,0.3)' }
                      }
                    >
                      {person}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    className="rounded-full px-4 py-2.5 text-sm outline-none flex-1"
                    style={{
                      background: 'rgba(23,37,54,0.75)',
                      color: '#f7f1e8',
                      border: '1px solid rgba(198,165,107,0.35)',
                    }}
                    placeholder="our-cinema"
                    value={coupleSlug}
                    onChange={(e) => setCoupleSlug(e.target.value)}
                  />
                  <button
                    onClick={openPrivateCinema}
                    disabled={openingCouple}
                    className="btn-champagne px-6 py-2.5 text-sm shrink-0"
                  >
                    {openingCouple ? 'Opening…' : 'Enter Our Cinema →'}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Warm Ivory Paper Keepsake Ticket Preview */}
            <div className="lg:col-span-5">
              <div className="paper-keepsake rounded-2xl p-5 sm:p-6 relative overflow-hidden">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[10px] font-semibold tracking-widest uppercase" style={{ color: '#762f46' }}>
                    ADMIT TWO · SCREENING PASS
                  </span>
                  <span className="text-xs font-mono" style={{ color: '#68656b' }}>#OUR-CINEMA</span>
                </div>
                <h3 className="font-display text-xl font-semibold mb-1" style={{ color: '#28282c' }}>
                  Another night to make a beautiful memory.
                </h3>
                <p className="font-handwritten text-xl mb-4" style={{ color: '#762f46' }}>
                  “Grab a blanket, Addaulat — your seat is waiting.”
                </p>

                <div className="pt-3 border-t border-dashed space-y-2.5" style={{ borderColor: 'rgba(40,40,44,0.18)' }}>
                  <button
                    onClick={() => setShowTicketModal(true)}
                    className="btn-champagne w-full py-2 text-xs"
                  >
                    🎟 Generate &amp; Send Ticket to Addaulat
                  </button>
                  <div className="flex items-center gap-2">
                    <input
                      className="flex-1 rounded-full px-3.5 py-2 text-xs outline-none"
                      style={{ background: '#f1e9dc', color: '#28282c', border: '1px solid rgba(40,40,44,0.12)' }}
                      placeholder="Have an invite code?"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      onKeyDown={(e) => { if (e.key === 'Enter' && joinCode.trim()) navigate(`/join/${joinCode.trim()}`) }}
                    />
                    <button
                      onClick={() => { if (joinCode.trim()) navigate(`/join/${joinCode.trim()}`) }}
                      className="btn-burgundy px-4 py-2 text-xs shrink-0"
                    >
                      View Ticket
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Grid */}
        <section className="space-y-5">
          <div className="text-center space-y-1">
            <span className="eyebrow">DESIGNED FOR DISTANCE</span>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold" style={{ color: 'var(--text)' }}>
              Quietly crafted for movie nights together
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {features.map((f, i) => (
              <FeatureCard key={f.title} {...f} index={i} />
            ))}
          </div>
        </section>
      </main>

      {showTicketModal && (
        <TicketGeneratorModal
          roomId={(coupleSlug.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '') || 'our-cinema').toUpperCase()}
          onClose={() => setShowTicketModal(false)}
        />
      )}

      <footer className="relative z-10 border-t px-6 py-8 text-center text-xs space-y-3" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
        <p className="font-handwritten text-lg mb-1" style={{ color: 'var(--rose)' }}>
          Made with love for Saddiq &amp; Addaulat
        </p>
        <div className="flex items-center justify-center gap-3">
          <span style={{ color: 'var(--faint)' }}>Our Cinema · Private by default</span>
          <button
            onClick={() => setShowBackendCfg((s) => !s)}
            className="px-2.5 py-1 rounded-full text-[10px]"
            style={{ background: 'var(--surface)', color: 'var(--gold)', border: '1px solid var(--border)' }}
          >
            ⚙ Backend URL{getApiBase() ? ' ✓' : ''}
          </button>
        </div>
        {showBackendCfg && (
          <div className="max-w-md mx-auto flex gap-2 pt-1">
            <input
              className="sw-input text-xs py-2 flex-1 rounded-full"
              placeholder="https://cinemasync-backend.onrender.com"
              value={backendUrl}
              onChange={(e) => setBackendUrl(e.target.value)}
            />
            <button
              onClick={() => {
                setApiBase(backendUrl)
                setBackendSaved(true)
                setTimeout(() => setBackendSaved(false), 2000)
              }}
              className="btn-champagne px-4 py-2 text-xs shrink-0"
            >
              {backendSaved ? 'Saved ✓' : 'Save'}
            </button>
          </div>
        )}
      </footer>
    </div>
  )
}
