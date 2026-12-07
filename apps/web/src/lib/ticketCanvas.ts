import { getApiBase } from '@/lib/api'

export interface TicketConfig {
  roomId: string
  cinemaName: string
  movieTitle: string
  showtime: string
  welcomeNote: string
  shareUrl: string
  movieNightNumber: number
  style: 'ivory' | 'midnight'
  guestName?: string
}

export function buildTicketShareUrl(
  roomId: string,
  opts: { movie?: string; time?: string; note?: string }
): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://watch.somniread.com'
  const url = new URL(`/join/${encodeURIComponent(roomId.toUpperCase())}`, origin)
  if (opts.movie?.trim()) url.searchParams.set('movie', opts.movie.trim().slice(0, 80))
  if (opts.time?.trim()) url.searchParams.set('time', opts.time.trim().slice(0, 50))
  if (opts.note?.trim()) url.searchParams.set('note', opts.note.trim().slice(0, 140))
  const apiBase = getApiBase()
  if (apiBase && typeof window !== 'undefined' && apiBase !== window.location.origin) {
    url.searchParams.set('backend', apiBase)
  }
  return url.toString()
}

export function buildTicketInviteMessage(cfg: TicketConfig): string {
  const lines = [
    `🎟️ *VIP Cinema Ticket — Admit Two*`,
    `*${cfg.cinemaName || "Saddiq & Addaulat's Cinema"}*`,
  ]
  if (cfg.movieTitle.trim()) lines.push(`🎬 Tonight's Feature: *${cfg.movieTitle.trim()}*`)
  if (cfg.showtime.trim()) lines.push(`🕒 Showtime: ${cfg.showtime.trim()}`)
  if (cfg.welcomeNote.trim()) lines.push(`💌 "${cfg.welcomeNote.trim()}"`)
  lines.push(``)
  lines.push(`Take your seat here 👇`)
  lines.push(cfg.shareUrl)
  return lines.join('\n')
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const words = text.trim().split(/\s+/)
  const lines: string[] = []
  let current = ''
  for (const w of words) {
    const test = current ? `${current} ${w}` : w
    if (ctx.measureText(test).width <= maxWidth) {
      current = test
    } else {
      if (current) lines.push(current)
      current = w
      if (lines.length >= maxLines) break
    }
  }
  if (current && lines.length < maxLines) lines.push(current)
  return lines
}

export async function renderTicketPngBlob(cfg: TicketConfig): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready
    } catch {}
  }

  const W = 1080
  const H = 580
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!

  // Outer Midnight-to-Plum Velvet Frame
  const outerGrad = ctx.createLinearGradient(0, 0, W, H)
  outerGrad.addColorStop(0, '#172536')
  outerGrad.addColorStop(0.55, '#1e2d44')
  outerGrad.addColorStop(1, '#3a1f32')
  ctx.fillStyle = outerGrad
  ctx.fillRect(0, 0, W, H)

  // Subtle constellation stars in frame corners
  const stars = [
    [42, 42, 2.5, '#c6a56b'],
    [96, 26, 2, '#d9a6a8'],
    [1020, 48, 2.5, '#c6a56b'],
    [980, 28, 2, '#d9a6a8'],
    [48, 540, 2, '#d9a6a8'],
    [1035, 534, 2.5, '#c6a56b'],
  ] as const
  stars.forEach(([sx, sy, sr, color]) => {
    ctx.beginPath()
    ctx.arc(sx, sy, sr, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.globalAlpha = 0.65
    ctx.fill()
  })
  ctx.globalAlpha = 1

  const isIvory = cfg.style === 'ivory'
  const cardBg = isIvory ? '#fffdfc' : '#1e3046'
  const cardInk = isIvory ? '#28282c' : '#f7f1e8'
  const cardMuted = isIvory ? '#68656b' : '#b7c0cc'
  const accent = isIvory ? '#762f46' : '#c6a56b'
  const roseAccent = isIvory ? '#762f46' : '#d9a6a8'
  const insetBg = isIvory ? '#f7f1e8' : '#172536'

  const tx = 56
  const ty = 48
  const tw = W - 112
  const th = H - 96
  const stubX = tx + tw - 240

  // Ticket Shadow + Body
  ctx.save()
  ctx.shadowColor = 'rgba(7, 13, 21, 0.55)'
  ctx.shadowBlur = 32
  ctx.shadowOffsetY = 14
  drawRoundedRect(ctx, tx, ty, tw, th, 26)
  ctx.fillStyle = cardBg
  ctx.fill()
  ctx.restore()

  // Champagne hairline border
  drawRoundedRect(ctx, tx, ty, tw, th, 26)
  ctx.strokeStyle = 'rgba(198, 165, 107, 0.55)'
  ctx.lineWidth = 2
  ctx.stroke()

  // Semicircular punch-out notches on left, right, and stub seam
  const drawNotch = (nx: number, ny: number, nr: number) => {
    ctx.beginPath()
    ctx.arc(nx, ny, nr, 0, Math.PI * 2)
    ctx.fillStyle = '#1d2b40'
    ctx.fill()
  }
  drawNotch(tx, ty + th / 2, 18)
  drawNotch(tx + tw, ty + th / 2, 18)
  drawNotch(stubX, ty, 14)
  drawNotch(stubX, ty + th, 14)

  // Dashed vertical perforation line
  ctx.save()
  ctx.setLineDash([7, 7])
  ctx.strokeStyle = isIvory ? 'rgba(40, 40, 44, 0.2)' : 'rgba(198, 165, 107, 0.32)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(stubX, ty + 20)
  ctx.lineTo(stubX, ty + th - 20)
  ctx.stroke()
  ctx.restore()

  // ── Left Main Screening Area ──
  const lx = tx + 44
  const maxW = stubX - lx - 34

  // Eyebrow
  ctx.fillStyle = accent
  ctx.font = '600 15px Inter, sans-serif'
  ctx.fillText(`ADMIT TWO  ·  MOVIE NIGHT #${cfg.movieNightNumber || 1}`, lx, ty + 54)

  // Cinema Name
  ctx.fillStyle = cardInk
  ctx.font = '600 38px "Playfair Display", Georgia, serif'
  const titleLines = wrapLines(ctx, cfg.cinemaName || "Saddiq & Addaulat's Cinema", maxW, 2)
  let curY = ty + 104
  for (const line of titleLines) {
    ctx.fillText(line, lx, curY)
    curY += 44
  }

  // Tonight's Movie & Showtime
  curY += 8
  if (cfg.movieTitle.trim()) {
    ctx.fillStyle = accent
    ctx.font = '600 22px Inter, sans-serif'
    const mLines = wrapLines(ctx, `🎬  Tonight: ${cfg.movieTitle.trim()}`, maxW, 1)
    ctx.fillText(mLines[0] || '', lx, curY)
    curY += 32
  }
  if (cfg.showtime.trim()) {
    ctx.fillStyle = cardMuted
    ctx.font = '500 17px Inter, sans-serif'
    ctx.fillText(`🕒  ${cfg.showtime.trim()}`, lx, curY)
    curY += 28
  }

  // Handwritten Note Inset Box
  const boxY = Math.max(curY + 10, ty + 236)
  const boxH = 122
  drawRoundedRect(ctx, lx, boxY, maxW, boxH, 16)
  ctx.fillStyle = insetBg
  ctx.fill()
  ctx.strokeStyle = 'rgba(198, 165, 107, 0.35)'
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.fillStyle = roseAccent
  ctx.font = '600 30px Caveat, cursive'
  const noteLines = wrapLines(ctx, `“${cfg.welcomeNote || 'Grab a blanket — your seat is ready tonight.'}”`, maxW - 36, 2)
  let ny = boxY + 48
  for (const nl of noteLines) {
    ctx.fillText(nl, lx + 20, ny)
    ny += 36
  }

  // Join Link Footer
  ctx.fillStyle = cardMuted
  ctx.font = '500 14px "DM Mono", monospace'
  const urlDisplay = cfg.shareUrl.length > 58 ? cfg.shareUrl.slice(0, 57) + '…' : cfg.shareUrl
  ctx.fillText(urlDisplay, lx, ty + th - 36)

  // ── Right Ticket Stub ──
  const rx = stubX + 120
  ctx.textAlign = 'center'

  ctx.fillStyle = accent
  ctx.font = '600 13px Inter, sans-serif'
  ctx.fillText('VIP PASS', rx, ty + 62)

  ctx.fillStyle = cardInk
  ctx.font = '600 26px "Playfair Display", Georgia, serif'
  ctx.fillText('S & A', rx, ty + 104)

  ctx.fillStyle = cardMuted
  ctx.font = '500 14px Inter, sans-serif'
  ctx.fillText('ROW A · SEATS 1 & 2', rx, ty + 148)
  ctx.fillText(cfg.guestName ? `FOR ${cfg.guestName.toUpperCase()}` : 'FOR ADDAULAT', rx, ty + 174)

  // Room Code Pill on Stub
  drawRoundedRect(ctx, stubX + 34, ty + 215, 172, 46, 23)
  ctx.fillStyle = isIvory ? '#762f46' : '#c6a56b'
  ctx.fill()
  ctx.fillStyle = isIvory ? '#fffdfc' : '#172536'
  ctx.font = '700 17px "DM Mono", monospace'
  ctx.fillText(cfg.roomId.toUpperCase(), rx, ty + 244)

  // Decorative ticket barcode lines
  const barStartY = ty + 310
  for (let i = 0; i < 24; i++) {
    const bw = i % 3 === 0 ? 4 : 2
    const bx = stubX + 46 + i * 6.2
    ctx.fillStyle = isIvory ? 'rgba(40,40,44,0.38)' : 'rgba(247,241,232,0.38)'
    ctx.fillRect(bx, barStartY, bw, i % 4 === 0 ? 52 : 40)
  }

  ctx.fillStyle = cardMuted
  ctx.font = '500 12px Inter, sans-serif'
  ctx.fillText('TAP LINK TO JOIN', rx, ty + th - 38)
  ctx.textAlign = 'left'

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Could not generate ticket image'))
    }, 'image/png')
  })
}
