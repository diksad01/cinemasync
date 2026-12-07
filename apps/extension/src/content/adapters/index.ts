import type { PlayerAdapter } from './types'
import { netflixAdapter } from './netflix'
import { amazonAdapter } from './amazon'
import { youtubeAdapter } from './youtube'
import { tubiAdapter } from './tubi'
import { universalAdapter } from './universal'

const ADAPTERS: PlayerAdapter[] = [
  netflixAdapter,
  amazonAdapter,
  youtubeAdapter,
  tubiAdapter,
  universalAdapter,
]

export function getAdapter(host = location.hostname, path = location.pathname): PlayerAdapter {
  return ADAPTERS.find((a) => a.matches(host, path)) || universalAdapter
}

export type { PlayerAdapter }
