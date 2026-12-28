import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route } from 'react-router-dom'
import { applyTheme, normalizeThemeId } from './lib/themes'

const Landing = lazy(() => import('./pages/Landing'))
const CreateRoom = lazy(() => import('./pages/CreateRoom'))
const WatchRoom = lazy(() => import('./pages/WatchRoom'))
const JoinPage = lazy(() => import('./pages/JoinPage'))
const Pricing = lazy(() => import('./pages/Pricing'))
const PaymentSuccess = lazy(() => import('./pages/PaymentSuccess'))
const Account = lazy(() => import('./pages/Account'))

function PageFallback() {
  return (
    <div
      className="min-h-screen flex items-center justify-center text-sm"
      style={{ background: 'var(--bg)', color: 'var(--gold)' }}
    >
      Opening Pluto Cinema…
    </div>
  )
}

export default function App() {
  useEffect(() => {
    const saved = normalizeThemeId(localStorage.getItem('sw_theme'))
    applyTheme(saved)
  }, [])

  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/room/new" element={<CreateRoom />} />
        <Route path="/room/:roomId" element={<WatchRoom />} />
        <Route path="/join/:roomId" element={<JoinPage />} />
        <Route path="/payment/success" element={<PaymentSuccess />} />
        <Route path="/account" element={<Account />} />
      </Routes>
    </Suspense>
  )
}
