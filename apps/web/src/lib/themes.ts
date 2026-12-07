export interface Theme {
  id: string
  name: string
  icon: string
  premium: boolean
  vars: Record<string, string>
}

export const THEMES: Theme[] = [
  {
    id: 'our-midnight',
    name: 'Midnight',
    icon: '🌙',
    premium: false,
    vars: {
      '--bg': '#172536',
      '--surface': '#1e3046',
      '--elevated': '#243952',
      '--surface-hover': 'rgba(247,241,232,0.06)',
      '--text': '#f7f1e8',
      '--muted': '#b7c0cc',
      '--faint': '#7d8da1',
      '--gold': '#c6a56b',
      '--gold-hover': '#b5945b',
      '--gold-border': 'rgba(198,165,107,0.38)',
      '--gold-glow': 'rgba(198,165,107,0.14)',
      '--gold-glow-strong': 'rgba(198,165,107,0.28)',
      '--burgundy': '#762f46',
      '--burgundy-hover': '#612539',
      '--rose': '#d9a6a8',
      '--green': '#4ade80',
      '--red': '#f87171',
      '--cyan': '#d9a6a8',
      '--border': 'rgba(198,165,107,0.22)',
      '--border-medium': 'rgba(198,165,107,0.40)',
      '--backdrop': 'rgba(23,37,54,0.92)',
      '--shadow-editorial': '0 22px 48px -18px rgba(7,13,21,0.55)',
    },
  },
  {
    id: 'our-ivory',
    name: 'Ivory',
    icon: '🕯',
    premium: false,
    vars: {
      '--bg': '#f7f1e8',
      '--surface': '#fffdfc',
      '--elevated': '#f1e9dc',
      '--surface-hover': 'rgba(40,40,44,0.05)',
      '--text': '#28282c',
      '--muted': '#68656b',
      '--faint': '#8c888f',
      '--gold': '#c6a56b',
      '--gold-hover': '#b5945b',
      '--gold-border': 'rgba(198,165,107,0.45)',
      '--gold-glow': 'rgba(198,165,107,0.16)',
      '--gold-glow-strong': 'rgba(198,165,107,0.30)',
      '--burgundy': '#762f46',
      '--burgundy-hover': '#612539',
      '--rose': '#762f46',
      '--green': '#15803d',
      '--red': '#dc2626',
      '--cyan': '#762f46',
      '--border': 'rgba(40,40,44,0.10)',
      '--border-medium': 'rgba(198,165,107,0.40)',
      '--backdrop': 'rgba(247,241,232,0.94)',
      '--shadow-editorial': '0 18px 42px -18px rgba(23,37,54,0.14)',
    },
  },
  {
    id: 'candlelight-rose',
    name: 'Candlelight Rose',
    icon: '🌹',
    premium: false,
    vars: {
      '--bg': '#1c1218',
      '--surface': '#281922',
      '--elevated': '#33212c',
      '--surface-hover': 'rgba(247,241,232,0.06)',
      '--text': '#f7f1e8',
      '--muted': '#cbb7be',
      '--faint': '#8d7580',
      '--gold': '#c6a56b',
      '--gold-hover': '#b5945b',
      '--gold-border': 'rgba(224,163,168,0.34)',
      '--gold-glow': 'rgba(224,163,168,0.14)',
      '--gold-glow-strong': 'rgba(224,163,168,0.28)',
      '--burgundy': '#8f3955',
      '--burgundy-hover': '#762f46',
      '--rose': '#e0a3a8',
      '--green': '#4ade80',
      '--red': '#f87171',
      '--cyan': '#e0a3a8',
      '--border': 'rgba(224,163,168,0.20)',
      '--border-medium': 'rgba(224,163,168,0.38)',
      '--backdrop': 'rgba(28,18,24,0.94)',
      '--shadow-editorial': '0 22px 48px -18px rgba(10,4,8,0.6)',
    },
  },
  {
    id: 'starlight-indigo',
    name: 'Starlight Indigo',
    icon: '✨',
    premium: false,
    vars: {
      '--bg': '#10172b',
      '--surface': '#17213d',
      '--elevated': '#1e2b4d',
      '--surface-hover': 'rgba(247,241,232,0.06)',
      '--text': '#f7f1e8',
      '--muted': '#b3bdd4',
      '--faint': '#7382a3',
      '--gold': '#d8b97c',
      '--gold-hover': '#c6a56b',
      '--gold-border': 'rgba(216,185,124,0.34)',
      '--gold-glow': 'rgba(216,185,124,0.14)',
      '--gold-glow-strong': 'rgba(216,185,124,0.28)',
      '--burgundy': '#762f46',
      '--burgundy-hover': '#612539',
      '--rose': '#d6b0c4',
      '--green': '#4ade80',
      '--red': '#f87171',
      '--cyan': '#d6b0c4',
      '--border': 'rgba(216,185,124,0.20)',
      '--border-medium': 'rgba(216,185,124,0.38)',
      '--backdrop': 'rgba(16,23,43,0.94)',
      '--shadow-editorial': '0 22px 48px -18px rgba(5,8,18,0.6)',
    },
  },
]

export function normalizeThemeId(id: string | null | undefined): string {
  if (!id || id === 'midnight-gold') return 'our-midnight'
  return THEMES.some((t) => t.id === id) ? id : 'our-midnight'
}

export function getTheme(id: string): Theme {
  const norm = normalizeThemeId(id)
  return THEMES.find((t) => t.id === norm) || THEMES[0]
}

export function applyTheme(id: string) {
  const norm = normalizeThemeId(id)
  const theme = getTheme(norm)
  const root = document.documentElement
  Object.entries(theme.vars).forEach(([key, value]) => {
    root.style.setProperty(key, value)
  })
  root.dataset.theme = norm === 'our-ivory' ? 'light' : 'dark'
  localStorage.setItem('sw_theme', norm)
}
