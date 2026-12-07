import { create } from 'zustand'
import type {
  User,
  ChatMessage,
  ControlMode,
  ActiveStreamInfo,
  IntermissionState,
  CoupleData,
  TinderMovie,
} from '@somniwatch/shared'
import { normalizeThemeId } from '@/lib/themes'

export interface LocalSubtitleState {
  name: string
  rawVtt: string
  offset: number
  fontSize: 'sm' | 'md' | 'lg'
  enabled: boolean
}

export interface WheelResult {
  items: string[]
  winnerIndex: number
  winner: string
  spunBy: string
  spunAt: number
}

export interface SleepModeState {
  active: boolean
  endsAt: number | null
  starlight: boolean
}

const emptyCoupleData: CoupleData = {
  watchlist: [],
  diary: [],
  tinderVotes: {},
  streak: 0,
  lastWatchDate: null,
  totalMinutesWatched: 0,
  partnerNames: [],
  cinemaName: "Saddiq & Addaulat's Cinema",
  welcomeNote: 'Grab a blanket, Addaulat — your seat is ready tonight.',
  tonightTitle: '',
  nextDateNight: '',
  memories: [],
}

interface SomniStore {
  userId: string
  userName: string
  userColor: string
  setUserName: (name: string) => void
  setUserColor: (color: string) => void

  roomId: string | null
  videoUrl: string | null
  videoType: string | null
  hostId: string | null
  users: User[]
  setRoom: (roomId: string | null) => void
  setVideoUrl: (url: string | null, type?: string | null) => void
  setHostId: (id: string | null) => void
  setUsers: (users: User[]) => void

  controlMode: ControlMode
  setControlMode: (mode: ControlMode) => void

  activeStream: ActiveStreamInfo | null
  setActiveStream: (stream: ActiveStreamInfo | null) => void

  remoteCinemaStream: MediaStream | null
  setRemoteCinemaStream: (stream: MediaStream | null) => void

  localCinemaStream: MediaStream | null
  setLocalCinemaStream: (stream: MediaStream | null) => void

  movieVolume: number
  setMovieVolume: (v: number) => void
  partnerVolume: number
  setPartnerVolume: (v: number) => void
  autoDuck: boolean
  setAutoDuck: (v: boolean) => void
  isPartnerSpeaking: boolean
  setIsPartnerSpeaking: (v: boolean) => void

  bufferingUsers: Record<string, string>
  setBufferingUsers: (users: Record<string, string>) => void

  intermission: IntermissionState | null
  setIntermission: (state: IntermissionState | null) => void

  subtitle: LocalSubtitleState | null
  setSubtitle: (sub: LocalSubtitleState | null) => void

  coupleData: CoupleData
  setCoupleData: (data: CoupleData) => void

  tinderMatch: { movie: TinderMovie; matchedBy: string[] } | null
  setTinderMatch: (match: { movie: TinderMovie; matchedBy: string[] } | null) => void

  lastPoke: { from: string; kind: string; at: number } | null
  setLastPoke: (poke: { from: string; kind: string; at: number } | null) => void

  readyNames: string[]
  setReadyNames: (names: string[]) => void

  lightsDimAt: number | null
  setLightsDimAt: (ts: number | null) => void

  handHolders: string[]
  setHandHolders: (holders: string[]) => void

  lastTouchpoint: { from: string; label: string; emoji: string; at: number } | null
  setLastTouchpoint: (tp: { from: string; label: string; emoji: string; at: number } | null) => void

  wheelResult: WheelResult | null
  setWheelResult: (res: WheelResult | null) => void

  sleepMode: SleepModeState
  setSleepMode: (state: SleepModeState) => void

  clockOffsetMs: number
  setClockOffsetMs: (offset: number) => void

  localFileRequest: File | null
  setLocalFileRequest: (file: File | null) => void

  messages: ChatMessage[]
  addMessage: (msg: ChatMessage) => void
  clearMessages: () => void

  isSyncing: boolean
  setIsSyncing: (v: boolean) => void

  isChatOpen: boolean
  toggleChat: () => void
  setChatOpen: (v: boolean) => void

  isConnected: boolean
  setConnected: (v: boolean) => void

  socketVersion: number
  bumpSocketVersion: () => void

  theme: string
  setTheme: (id: string) => void

  queue: { url: string; title: string; type: string }[]
  addToQueue: (item: { url: string; title: string; type: string }) => void
  removeFromQueue: (index: number) => void
  setQueue: (q: { url: string; title: string; type: string }[]) => void
  playNext: () => { url: string; title: string; type: string } | null
}

const savedName = typeof window !== 'undefined' ? localStorage.getItem('sw_name') || '' : ''
const savedColor = typeof window !== 'undefined' ? localStorage.getItem('sw_color') || '#c6a56b' : '#c6a56b'
const savedTheme = typeof window !== 'undefined' ? normalizeThemeId(localStorage.getItem('sw_theme')) : 'our-midnight'

export const useStore = create<SomniStore>((set, get) => ({
  userId: crypto.randomUUID(),
  userName: savedName,
  userColor: savedColor,
  setUserName: (name) => {
    localStorage.setItem('sw_name', name)
    set({ userName: name })
  },
  setUserColor: (color) => {
    localStorage.setItem('sw_color', color)
    set({ userColor: color })
  },

  roomId: null,
  videoUrl: null,
  videoType: null,
  hostId: null,
  users: [],
  setRoom: (roomId) => set({ roomId }),
  setVideoUrl: (url, type) => set({ videoUrl: url, videoType: type || null }),
  setHostId: (id) => set({ hostId: id }),
  setUsers: (users) => set({ users }),

  controlMode: 'shared',
  setControlMode: (controlMode) => set({ controlMode }),

  activeStream: null,
  setActiveStream: (activeStream) => set({ activeStream }),

  remoteCinemaStream: null,
  setRemoteCinemaStream: (remoteCinemaStream) => set({ remoteCinemaStream }),

  localCinemaStream: null,
  setLocalCinemaStream: (localCinemaStream) => set({ localCinemaStream }),

  movieVolume: 1,
  setMovieVolume: (movieVolume) => set({ movieVolume }),
  partnerVolume: 1,
  setPartnerVolume: (partnerVolume) => set({ partnerVolume }),
  autoDuck: true,
  setAutoDuck: (autoDuck) => set({ autoDuck }),
  isPartnerSpeaking: false,
  setIsPartnerSpeaking: (isPartnerSpeaking) => set({ isPartnerSpeaking }),

  bufferingUsers: {},
  setBufferingUsers: (bufferingUsers) => set({ bufferingUsers }),

  intermission: null,
  setIntermission: (intermission) => set({ intermission }),

  subtitle: null,
  setSubtitle: (subtitle) => set({ subtitle }),

  coupleData: emptyCoupleData,
  setCoupleData: (coupleData) => set({ coupleData }),

  tinderMatch: null,
  setTinderMatch: (tinderMatch) => set({ tinderMatch }),

  lastPoke: null,
  setLastPoke: (lastPoke) => set({ lastPoke }),

  readyNames: [],
  setReadyNames: (readyNames) => set({ readyNames }),

  lightsDimAt: null,
  setLightsDimAt: (lightsDimAt) => set({ lightsDimAt }),

  handHolders: [],
  setHandHolders: (handHolders) => set({ handHolders }),

  lastTouchpoint: null,
  setLastTouchpoint: (lastTouchpoint) => set({ lastTouchpoint }),

  wheelResult: null,
  setWheelResult: (wheelResult) => set({ wheelResult }),

  sleepMode: { active: false, endsAt: null, starlight: false },
  setSleepMode: (sleepMode) => set({ sleepMode }),

  clockOffsetMs: 0,
  setClockOffsetMs: (clockOffsetMs) => set({ clockOffsetMs }),

  localFileRequest: null,
  setLocalFileRequest: (localFileRequest) => set({ localFileRequest }),

  messages: [],
  addMessage: (msg) => set((s) => ({ messages: [...s.messages.slice(-200), msg] })),
  clearMessages: () => set({ messages: [] }),

  isSyncing: false,
  setIsSyncing: (v) => set({ isSyncing: v }),

  isChatOpen: true,
  toggleChat: () => set((s) => ({ isChatOpen: !s.isChatOpen })),
  setChatOpen: (v) => set({ isChatOpen: v }),

  isConnected: false,
  setConnected: (v) => set({ isConnected: v }),

  socketVersion: 0,
  bumpSocketVersion: () => set((s) => ({ socketVersion: s.socketVersion + 1 })),

  theme: savedTheme,
  setTheme: (id) => {
    const norm = normalizeThemeId(id)
    localStorage.setItem('sw_theme', norm)
    set({ theme: norm })
  },

  queue: [],
  addToQueue: (item) => set((s) => ({ queue: [...s.queue, item] })),
  removeFromQueue: (index) => set((s) => ({ queue: s.queue.filter((_, i) => i !== index) })),
  setQueue: (q) => set({ queue: q }),
  playNext: () => {
    const state = get()
    if (state.queue.length === 0) return null
    const [next, ...rest] = state.queue
    set({ queue: rest, videoUrl: next.url, videoType: next.type })
    return next
  },
}))
