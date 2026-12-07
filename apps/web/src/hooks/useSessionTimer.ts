import { useState, useEffect } from 'react'

export function useSessionTimer(isUnlimited: boolean) {
  const [showWarning, setShowWarning] = useState(false)
  const [sessionEnded, setSessionEnded] = useState(false)

  useEffect(() => {
    if (isUnlimited) {
      setShowWarning(false)
      setSessionEnded(false)
      return
    }

    const warningTimer = setTimeout(() => setShowWarning(true), 110 * 60 * 1000)
    const endTimer = setTimeout(() => setSessionEnded(true), 120 * 60 * 1000)

    return () => {
      clearTimeout(warningTimer)
      clearTimeout(endTimer)
    }
  }, [isUnlimited])

  return { showWarning, sessionEnded, dismissWarning: () => setShowWarning(false) }
}
