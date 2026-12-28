import { useState, useEffect } from 'react'
import type { User } from 'firebase/auth'

export const APP_MODE = ((import.meta.env.VITE_APP_MODE as string) || 'personal').toLowerCase()
export const IS_PERSONAL_MODE = APP_MODE !== 'saas'

export interface PlanFeatures {
  tier: string
  canUpload: boolean
  canFaceCam: boolean
  canVoice: boolean
  canPremiumThemes: boolean
  maxViewers: number
  isLoggedIn: boolean
  isPersonalMode: boolean
  user: User | null
}

const TIER_FEATURES: Record<string, Omit<PlanFeatures, 'tier' | 'isLoggedIn' | 'isPersonalMode' | 'user'>> = {
  free:     { canUpload: false, canFaceCam: false, canVoice: false, canPremiumThemes: false, maxViewers: 2 },
  solo:     { canUpload: true,  canFaceCam: false, canVoice: false, canPremiumThemes: true,  maxViewers: 2 },
  couples:  { canUpload: true,  canFaceCam: true,  canVoice: true,  canPremiumThemes: true,  maxViewers: 2 },
  team:     { canUpload: true,  canFaceCam: true,  canVoice: true,  canPremiumThemes: true,  maxViewers: 10 },
  master:   { canUpload: true,  canFaceCam: true,  canVoice: true,  canPremiumThemes: true,  maxViewers: 10 },
  personal: { canUpload: true,  canFaceCam: true,  canVoice: true,  canPremiumThemes: true,  maxViewers: 10 },
}

export function usePlan(): PlanFeatures {
  const [tier, setTier] = useState(IS_PERSONAL_MODE ? 'personal' : 'free')
  const [user, setUser] = useState<User | null>(null)

  useEffect(() => {
    if (IS_PERSONAL_MODE) {
      setTier('personal')
      return
    }
    let unsub: (() => void) | undefined
    let cancelled = false

    Promise.all([
      import('firebase/auth'),
      import('firebase/firestore'),
      import('@/lib/firebase'),
    ]).then(([{ onAuthStateChanged }, { doc, getDoc }, { auth, db, MASTER_UID }]) => {
      if (cancelled) return
      unsub = onAuthStateChanged(auth, async (u) => {
        setUser(u)
        if (!u) { setTier('free'); return }
        if (u.uid === MASTER_UID) { setTier('master'); return }
        try {
          const snap = await getDoc(doc(db, 'users', u.uid))
          if (snap.exists()) {
            const d = snap.data()
            const exp = d.expiresAt ? new Date(d.expiresAt) : null
            setTier(d.active && (!exp || exp > new Date()) ? (d.tier || 'free') : 'free')
          } else {
            setTier('free')
          }
        } catch { setTier('free') }
      })
    }).catch(() => {})

    return () => {
      cancelled = true
      unsub?.()
    }
  }, [])

  const features = TIER_FEATURES[tier] || TIER_FEATURES.free

  return {
    tier,
    ...features,
    isLoggedIn: !!user,
    isPersonalMode: IS_PERSONAL_MODE,
    user,
  }
}
