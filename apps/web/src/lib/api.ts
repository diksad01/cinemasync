import axios from 'axios'

const STORAGE_KEY = 'sw_api_url'
const DEFAULT_PROD_API = 'https://cinemasync-mkcl.onrender.com'

function normalizeOrigin(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  try {
    const parsed = new URL(trimmed)
    return parsed.origin
  } catch {
    return trimmed
  }
}

// Capture ?backend=https://... if passed in URL so mobile links work automatically
if (typeof window !== 'undefined') {
  try {
    const params = new URLSearchParams(window.location.search)
    const paramBackend = params.get('backend')
    if (paramBackend) {
      const normalized = normalizeOrigin(paramBackend)
      if (normalized) localStorage.setItem(STORAGE_KEY, normalized)
    }
  } catch {}
}

export function getApiBase(): string {
  if (typeof window !== 'undefined') {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored && stored.trim()) return normalizeOrigin(stored)
  }
  const envUrl = (import.meta.env.VITE_API_URL as string | undefined) || ''
  if (envUrl && envUrl.trim()) return normalizeOrigin(envUrl)
  if (
    import.meta.env.PROD &&
    typeof window !== 'undefined' &&
    (window.location.hostname.endsWith('.web.app') || window.location.hostname.endsWith('.firebaseapp.com'))
  ) {
    return DEFAULT_PROD_API
  }
  return ''
}

export function setApiBase(url: string): void {
  if (typeof window === 'undefined') return
  const norm = normalizeOrigin(url)
  if (norm) localStorage.setItem(STORAGE_KEY, norm)
  else localStorage.removeItem(STORAGE_KEY)
}

export function apiUrl(path: string): string {
  if (!path) return path
  if (/^(https?:|blob:|data:)/i.test(path)) return path
  const base = getApiBase()
  if (!base) return path
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

export function getSocketUrl(): string {
  const base = getApiBase()
  if (base) return base
  if (typeof window !== 'undefined') {
    return import.meta.env.PROD ? window.location.origin : 'http://localhost:3001'
  }
  return 'http://localhost:3001'
}

export const api = axios.create()

api.interceptors.request.use((config) => {
  const base = getApiBase()
  if (base) config.baseURL = base
  return config
})
