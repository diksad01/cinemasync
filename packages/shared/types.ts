export type ControlMode = 'shared' | 'host'

export interface User {
  id: string
  name: string
  color?: string
  avatar?: string
  isFounder?: boolean
}

export interface PinnedMoment {
  id: string
  userId: string
  name: string
  time: number
  note: string
  pinnedAt: number
}

export interface WatchlistItem {
  id: string
  title: string
  platform?: string
  url?: string
  poster?: string
  year?: string
  addedBy: string
  addedAt: number
  watched: boolean
}

export interface DiaryEntry {
  id: string
  title: string
  poster?: string
  watchedAt: number
  durationMinutes?: number
  mood?: string
  ratings: Record<string, number>
  notes: Record<string, string>
}

export interface PolaroidMemory {
  id: string
  caption: string
  movieTitle: string
  timestampSec?: number
  imageDataUrl?: string
  mood?: string
  createdBy: string
  createdAt: number
}

export interface TinderMovie {
  id: string
  title: string
  year: string
  rating?: string | null
  genres: string[]
  overview: string
  poster?: string | null
}

export interface CoupleData {
  watchlist: WatchlistItem[]
  diary: DiaryEntry[]
  tinderVotes: Record<string, Record<string, boolean>>
  streak: number
  lastWatchDate: string | null
  totalMinutesWatched: number
  partnerNames: string[]
  cinemaName: string
  welcomeNote: string
  tonightTitle: string
  nextDateNight: string
  memories: PolaroidMemory[]
}

export interface IntermissionState {
  active: boolean
  byName: string
  reason: string
  startedAt: number
}

export interface SubtitleTrack {
  name: string
  vttContent: string
}

export interface ActiveStreamInfo {
  hostId: string
  hostName: string
  mode: 'screen' | 'local'
  title: string
}

export interface Room {
  roomId: string
  videoUrl: string | null
  videoType: string | null
  users: User[]
  createdAt: number
  hostId: string
  currentTime: number
  isPlaying: boolean
  lastUpdate: number
  controlMode?: ControlMode
  activeStream?: ActiveStreamInfo | null
  intermission?: IntermissionState | null
  subtitle?: SubtitleTrack | null
}

export interface ChatMessage {
  id: string
  userId: string
  name: string
  text: string
  color?: string
  timestamp: number
  isSystem?: boolean
  isReaction?: boolean
}

export interface SyncState {
  isPlaying: boolean
  currentTime: number
  updatedAt: number
}

export interface ServerToClientEvents {
  room_created:       (data: { roomId: string; videoUrl: string | null }) => void
  room_joined:        (data: { room: Room }) => void
  room_state:         (data: {
    videoUrl: string | null
    videoType: string | null
    currentTime: number
    isPlaying: boolean
    users: User[]
    serverTime?: number
    controlMode?: ControlMode
    activeStream?: ActiveStreamInfo | null
    intermission?: IntermissionState | null
    subtitle?: SubtitleTrack | null
    coupleData?: CoupleData
  }) => void
  room_users:         (data: User[]) => void
  user_joined:        (data: { name: string; id: string }) => void
  user_left:          (data: { name: string; id: string }) => void
  chat_msg:           (data: { message: string; userName: string; color: string; timestamp: number; id: string }) => void
  sync_play:          (data: { currentTime: number; from: string; serverTime?: number }) => void
  sync_pause:         (data: { currentTime: number; from: string; serverTime?: number }) => void
  sync_seek:          (data: { currentTime: number; from: string; serverTime?: number }) => void
  sync_url:           (data: { url: string; videoType: string; from: string }) => void
  sync_buffer:        (data: { bufferingUsers: Record<string, string> }) => void
  sync_pong:          (data: { clientTime: number; serverTime: number }) => void
  control_mode:       (data: { controlMode: ControlMode }) => void
  subtitle_sync:      (data: SubtitleTrack | null) => void
  reaction:           (data: { emoji: string; from: string; id: string }) => void
  host_info:          (data: { hostSocketId: string }) => void
  request_state_sync: () => void
  countdown_start:    (data: { from: string }) => void
  kicked:             () => void
  muted:              (data: { mute: boolean }) => void
  typing:             (data: { userName: string; isTyping: boolean; id: string }) => void
  room_upload:        (data: { fileName: string }) => void
  error:              (data: { message: string }) => void
  room_full:          (data: { maxViewers: number }) => void
  moment_pinned:      (pin: PinnedMoment) => void
  pins_list:          (data: { pins: PinnedMoment[] }) => void
  knock_request:      (data: { fromId: string; fromName: string }) => void
  knock_accepted:     () => void
  knock_declined:     () => void
  knock_expired:      () => void
  queue_updated:      (data: { queue: { id: string; url: string; title: string; thumbnail?: string; addedBy?: string }[] }) => void
  // Cinema stream WebRTC
  stream_start:       (data: ActiveStreamInfo) => void
  stream_stop:        () => void
  stream_request:     (data: { fromId: string; fromName: string }) => void
  stream_offer:       (data: { fromId: string; fromName: string; offer: RTCSessionDescriptionInit }) => void
  stream_answer:      (data: { fromId: string; answer: RTCSessionDescriptionInit }) => void
  stream_ice:         (data: { fromId: string; candidate: RTCIceCandidateInit }) => void
  // Couple Space
  couple_state:       (data: CoupleData) => void
  tinder_match:       (data: { movie: TinderMovie; matchedBy: string[] }) => void
  intermission_start: (data: IntermissionState) => void
  intermission_end:   () => void
  poke:               (data: { from: string; kind: string; timestamp: number }) => void
  ready_state:        (data: { readyNames: string[] }) => void
  lights_dim_start:   (data: { startedAt: number }) => void
  hold_hand_state:    (data: { holders: string[] }) => void
  touchpoint:         (data: { from: string; label: string; emoji: string; timestamp: number }) => void
  wheel_spun:         (data: { items: string[]; winnerIndex: number; winner: string; spunBy: string; spunAt: number }) => void
  // WebRTC file transfer
  webrtc_offer:       (data: { offer: RTCSessionDescriptionInit; from: string }) => void
  webrtc_answer:      (data: { answer: RTCSessionDescriptionInit; from: string }) => void
  webrtc_ice:         (data: { candidate: RTCIceCandidateInit; from: string }) => void
  webrtc_stop:        (data: { from: string }) => void
}

export interface ClientToServerEvents {
  join:               (data: { roomCode: string; userName: string; userColor?: string; password?: string; maxViewers?: number }) => void
  leave_room:         (data: { roomId: string }) => void
  chat_msg:           (data: { message: string; userName: string }) => void
  sync_play:          (data: { currentTime: number }) => void
  sync_pause:         (data: { currentTime: number }) => void
  sync_seek:          (data: { currentTime: number }) => void
  sync_url:           (data: { url: string; videoType: string }) => void
  sync_buffer:        (data: { buffering: boolean }) => void
  sync_ping:          (data: { clientTime: number }) => void
  control_mode:       (data: { controlMode: ControlMode }) => void
  subtitle_sync:      (data: SubtitleTrack | null) => void
  reaction:           (data: { emoji: string }) => void
  typing:             (data: { isTyping: boolean }) => void
  countdown_start:    () => void
  host_kick:          (data: { targetId: string }) => void
  host_mute:          (data: { targetId: string; mute: boolean }) => void
  queue_add:          (data: { url: string; title?: string; type?: string }) => void
  queue_remove:       (data: { roomId: string; itemId: string }) => void
  queue_reorder:      (data: { roomId: string; queue: unknown[] }) => void
  queue_next:         (data: { roomId: string }) => void
  pin_moment:         (data: { roomId: string; time: number; note: string }) => void
  get_pins:           (data: { roomId: string }) => void
  knock:              (data: { roomId: string; userName: string }) => void
  knock_respond:      (data: { toId: string; accepted: boolean }) => void
  // Cinema stream WebRTC
  stream_start:       (data: { mode: 'screen' | 'local'; title: string }) => void
  stream_stop:        () => void
  stream_request:     () => void
  stream_offer:       (data: { toId: string; offer: RTCSessionDescriptionInit }) => void
  stream_answer:      (data: { toId: string; answer: RTCSessionDescriptionInit }) => void
  stream_ice:         (data: { toId: string; candidate: RTCIceCandidateInit }) => void
  // Couple Space
  watchlist_add:      (data: { title: string; platform?: string; url?: string; poster?: string; year?: string }) => void
  watchlist_remove:   (data: { id: string }) => void
  watchlist_toggle:   (data: { id: string }) => void
  diary_add:          (data: { title: string; poster?: string; durationMinutes?: number; rating?: number; note?: string; mood?: string }) => void
  diary_rate:         (data: { id: string; rating?: number; note?: string }) => void
  tinder_swipe:       (data: { movie: TinderMovie; liked: boolean }) => void
  intermission_start: (data: { reason: string }) => void
  intermission_end:   () => void
  poke:               (data: { kind?: string }) => void
  couple_meta_update: (data: { cinemaName?: string; welcomeNote?: string; tonightTitle?: string; nextDateNight?: string }) => void
  ready_toggle:       (data: { ready: boolean }) => void
  hold_hand:          (data: { holding: boolean }) => void
  touchpoint:         (data: { label: string; emoji: string }) => void
  memory_add:         (data: { caption: string; movieTitle: string; timestampSec?: number; imageDataUrl?: string; mood?: string }) => void
  memory_remove:      (data: { id: string }) => void
  wheel_spin:         (data: { items: string[] }) => void
  // WebRTC file transfer
  webrtc_offer:       (data: { offer: RTCSessionDescriptionInit }) => void
  webrtc_answer:      (data: { answer: RTCSessionDescriptionInit }) => void
  webrtc_ice:         (data: { candidate: RTCIceCandidateInit }) => void
  webrtc_stop:        () => void
}

// Chrome extension message passing
export type BackgroundMessage =
  | { type: 'CREATE_ROOM'; videoUrl?: string; userName: string; userColor?: string }
  | { type: 'JOIN_ROOM';   roomId: string;   userName: string; userColor?: string }
  | { type: 'SEND_CHAT';   roomId: string;   name: string; text: string }
  | { type: 'SEND_REACTION'; roomId: string; name: string; emoji: string }
  | { type: 'SYNC_PLAY';   roomId?: string;   time: number }
  | { type: 'SYNC_PAUSE';  roomId?: string;   time: number }
  | { type: 'SYNC_SEEK';   roomId?: string;   time: number }
  | { type: 'GET_STATE' }
  | { type: 'GET_ICE_SERVERS' }
  | { type: 'HOOK_CURRENT_TAB' }

export type ContentMessage =
  | { type: 'SYNC_PLAY';   time: number; serverTime?: number }
  | { type: 'SYNC_PAUSE';  time: number; serverTime?: number }
  | { type: 'SYNC_SEEK';   time: number; serverTime?: number }
  | { type: 'CHAT_MSG';    name: string; text: string; isReaction?: boolean }
  | { type: 'USER_JOINED'; user: User }
  | { type: 'USER_LEFT';   name: string }
  | { type: 'ROOM_USERS';  users: User[] }
  | { type: 'ROOM_CREATED'; roomId: string; videoUrl: string }
  | { type: 'STATE';        roomId: string | null; users: User[] }
