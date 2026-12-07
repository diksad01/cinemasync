export function parseSrtToVtt(raw: string): string {
  const cleaned = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim()

  if (cleaned.startsWith('WEBVTT')) {
    return cleaned
  }

  const lines = cleaned.split('\n')
  const converted = lines.map((line) => {
    // Convert SRT timestamp lines (00:01:02,500 --> 00:01:05,250) to VTT dot format
    if (/^\d{2}:\d{2}:\d{2},\d{3}\s*-->\s*\d{2}:\d{2}:\d{2},\d{3}/.test(line)) {
      return line.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
    }
    return line
  })

  return `WEBVTT\n\n${converted.join('\n')}`
}

function toMs(h: string, m: string, s: string, ms: string): number {
  return ((Number(h) * 3600 + Number(m) * 60 + Number(s)) * 1000) + Number(ms)
}

function formatMs(totalMs: number): string {
  const clamped = Math.max(0, Math.round(totalMs))
  const h = Math.floor(clamped / 3600000)
  const m = Math.floor((clamped % 3600000) / 60000)
  const s = Math.floor((clamped % 60000) / 1000)
  const ms = clamped % 1000
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`
}

export function shiftVttTimestamps(vtt: string, offsetSeconds: number): string {
  if (!offsetSeconds) return vtt
  const deltaMs = offsetSeconds * 1000
  return vtt.replace(
    /(\d{2}):(\d{2}):(\d{2})\.(\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})\.(\d{3})/g,
    (_, h1, m1, s1, ms1, h2, m2, s2, ms2) => {
      const start = formatMs(toMs(h1, m1, s1, ms1) + deltaMs)
      const end = formatMs(toMs(h2, m2, s2, ms2) + deltaMs)
      return `${start} --> ${end}`
    }
  )
}

export function createVttBlobUrl(vtt: string): string {
  const blob = new Blob([vtt], { type: 'text/vtt' })
  return URL.createObjectURL(blob)
}
