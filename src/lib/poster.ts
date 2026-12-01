import type { SessionItem } from '../db/types'
import type { ThemeMode } from './theme'

/**
 * Renders a 1080x1920 editorial athletic summary poster on an offscreen canvas
 * and downloads it as a PNG. Zero external dependencies.
 */
export function exportWorkoutPoster(opts: {
  date: string
  items: SessionItem[]
  theme: ThemeMode
}): void {
  const W = 1080
  const H = 1920
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const isLight = opts.theme === 'light'
  const bg = isLight ? '#F5F4F0' : '#0A0A0A'
  const surface = isLight ? '#FFFFFF' : '#121212'
  const ink = isLight ? '#111110' : '#F5F5F3'
  const muted = isLight ? '#5C5B56' : '#8E8E8A'
  const rule = isLight ? '#DFDDD5' : '#262624'
  const accent = isLight ? '#E8431B' : '#D4FF00'

  // Flat editorial canvas
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // Top hairline & brand masthead
  const pad = 88
  ctx.fillStyle = ink
  ctx.fillRect(pad, 96, W - pad * 2, 4)

  ctx.font = '600 26px "SFMono-Regular", Menlo, monospace'
  ctx.fillStyle = muted
  ctx.fillText('DAILY TRAINING LOG', pad, 148)
  ctx.textAlign = 'right'
  const categories = [...new Set(opts.items.map((i) => i.categoryName).filter(Boolean))]
  const mastheadRight =
    categories.length > 0
      ? `${opts.date.replace(/-/g, ' / ')} · ${categories.slice(0, 2).join(' + ')}`
      : opts.date.replace(/-/g, ' / ')
  ctx.fillText(mastheadRight, W - pad, 148)
  ctx.textAlign = 'left'

  // Hero 100% editorial scoreboard
  ctx.font = '700 220px "DIN Condensed", "Barlow Condensed", "Arial Narrow", sans-serif'
  ctx.fillStyle = accent
  ctx.fillText('100%', pad, 390)

  ctx.font = '700 54px "Plus Jakarta Sans", "Noto Sans SC", sans-serif'
  ctx.fillStyle = ink
  ctx.fillText('今日训练完成', pad, 468)

  const total = opts.items.length
  const completed = opts.items.filter((i) => i.completed).length
  ctx.font = '500 30px "SFMono-Regular", Menlo, monospace'
  ctx.fillStyle = muted
  ctx.fillText(`COMPLETED ${completed} / ${total} EXERCISES`, pad, 524)

  // Architectural sheet card for exercise list
  const cardY = 588
  const cardH = H - cardY - 170
  ctx.fillStyle = surface
  ctx.fillRect(pad, cardY, W - pad * 2, cardH)
  ctx.strokeStyle = rule
  ctx.lineWidth = 2
  ctx.strokeRect(pad, cardY, W - pad * 2, cardH)
  ctx.fillStyle = ink
  ctx.fillRect(pad, cardY, W - pad * 2, 6)

  const maxRows = 13
  const shown = opts.items.slice(0, maxRows)
  let y = cardY + 76
  for (let i = 0; i < shown.length; i++) {
    const item = shown[i]
    const idx = String(i + 1).padStart(2, '0')
    ctx.font = '600 24px "SFMono-Regular", Menlo, monospace'
    ctx.fillStyle = accent
    ctx.fillText(idx, pad + 44, y)

    ctx.font = '600 34px "Plus Jakarta Sans", "Noto Sans SC", sans-serif'
    ctx.fillStyle = ink
    const name = item.name.length > 18 ? `${item.name.slice(0, 18)}…` : item.name
    ctx.fillText(name, pad + 112, y)

    if (item.note) {
      ctx.font = '500 26px "SFMono-Regular", Menlo, monospace'
      ctx.fillStyle = muted
      ctx.textAlign = 'right'
      const note = item.note.length > 16 ? `${item.note.slice(0, 16)}…` : item.note
      ctx.fillText(note, W - pad - 44, y)
      ctx.textAlign = 'left'
    }

    if (i < shown.length - 1) {
      ctx.fillStyle = rule
      ctx.fillRect(pad + 44, y + 26, W - pad * 2 - 88, 1)
    }
    y += 80
  }

  if (opts.items.length > maxRows) {
    ctx.font = '500 26px "SFMono-Regular", Menlo, monospace'
    ctx.fillStyle = muted
    ctx.fillText(`+ ${opts.items.length - maxRows} MORE EXERCISES`, pad + 44, y + 12)
  }

  // Footer colophon
  ctx.fillStyle = rule
  ctx.fillRect(pad, H - 122, W - pad * 2, 2)
  ctx.font = '600 24px "SFMono-Regular", Menlo, monospace'
  ctx.fillStyle = muted
  ctx.fillText('每日训练 · SESSION VERIFIED', pad, H - 72)
  ctx.textAlign = 'right'
  ctx.fillStyle = ink
  ctx.fillText('LOCAL-FIRST ATHLETIC LOG', W - pad, H - 72)

  const link = document.createElement('a')
  link.download = `training-${opts.date}.png`
  link.href = canvas.toDataURL('image/png')
  link.click()
}
