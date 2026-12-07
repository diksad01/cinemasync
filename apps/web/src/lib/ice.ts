import { apiUrl } from '@/lib/api'

const FALLBACK_ICE: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
]

let cachedConfig: { config: RTCConfiguration; expiresAt: number } | null = null

export async function getIceServers(): Promise<RTCConfiguration> {
  if (cachedConfig && Date.now() < cachedConfig.expiresAt) {
    return cachedConfig.config
  }
  try {
    const res = await fetch(apiUrl('/api/ice-servers'))
    if (res.ok) {
      const data = await res.json()
      if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
        const config: RTCConfiguration = {
          iceServers: data.iceServers,
          iceCandidatePoolSize: 4,
        }
        cachedConfig = { config, expiresAt: Date.now() + 15 * 60 * 1000 }
        return config
      }
    }
  } catch {
    // fallback to STUN
  }
  return { iceServers: FALLBACK_ICE }
}

/**
 * Enhances Opus audio SDP parameters for stereo high-bitrate movie streaming.
 */
export function enhanceOpusStereoSdp(sdp: string): string {
  if (!sdp) return sdp
  const lines = sdp.split('\r\n')
  let opusPayload: string | null = null

  for (const line of lines) {
    const m = line.match(/^a=rtpmap:(\d+)\s+opus\/48000\/2/i)
    if (m) {
      opusPayload = m[1]
      break
    }
  }
  if (!opusPayload) return sdp

  const extraParams = 'stereo=1;sprop-stereo=1;maxaveragebitrate=128000;cbr=0'
  let modified = false
  const out = lines.map((line) => {
    if (line.startsWith(`a=fmtp:${opusPayload} `)) {
      modified = true
      let updated = line
      if (!updated.includes('stereo=1')) updated += ';stereo=1'
      if (!updated.includes('sprop-stereo=1')) updated += ';sprop-stereo=1'
      if (!updated.includes('maxaveragebitrate=')) updated += ';maxaveragebitrate=128000'
      return updated
    }
    return line
  })

  if (!modified) {
    const idx = out.findIndex((l) => l.startsWith(`a=rtpmap:${opusPayload} `))
    if (idx !== -1) {
      out.splice(idx + 1, 0, `a=fmtp:${opusPayload} minptime=10;useinbandfec=1;${extraParams}`)
    }
  }
  return out.join('\r\n')
}
