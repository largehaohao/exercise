import { useEffect, useRef, useState } from 'react'
import { Icon } from '../Icon'

const PRESETS = [30, 60, 90, 120] as const
const REST_STORAGE_KEY = 'daily-training-rest-sec'
const REST_MUTE_KEY = 'daily-training-rest-mute'

function readSavedDuration(): number {
  try {
    const raw = window.localStorage.getItem(REST_STORAGE_KEY)
    const parsed = Number(raw)
    if (parsed === 30 || parsed === 60 || parsed === 90 || parsed === 120) return parsed
  } catch {
    // ignore storage restrictions
  }
  return 90
}

function saveDuration(sec: number): void {
  try {
    window.localStorage.setItem(REST_STORAGE_KEY, String(sec))
  } catch {
    // ignore storage restrictions
  }
}

function readSavedMuted(): boolean {
  try {
    return window.localStorage.getItem(REST_MUTE_KEY) === '1'
  } catch {
    return false
  }
}

function saveMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(REST_MUTE_KEY, muted ? '1' : '0')
  } catch {
    // ignore storage restrictions
  }
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function playFinishTone() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(880, ctx.currentTime)
    gain.gain.setValueAtTime(0.08, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.35)
  } catch {
    // ignore audio autoplay restrictions
  }
}

export function RestTimerBar(props: {
  open: boolean
  triggerKey: number
  onClose: () => void
}) {
  const [duration, setDuration] = useState<number>(readSavedDuration)
  const [remaining, setRemaining] = useState<number>(duration)
  const [running, setRunning] = useState<boolean>(false)
  const [muted, setMuted] = useState<boolean>(readSavedMuted)
  const doneRef = useRef(false)
  const mutedRef = useRef(muted)
  mutedRef.current = muted

  useEffect(() => {
    if (!props.open) return
    setRemaining(duration)
    setRunning(true)
    doneRef.current = false
  }, [props.open, props.triggerKey, duration])

  useEffect(() => {
    if (!props.open || !running) return
    const id = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setRunning(false)
          if (!doneRef.current) {
            doneRef.current = true
            if (!mutedRef.current) playFinishTone()
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              try {
                navigator.vibrate([120, 60, 120])
              } catch {
                // ignore
              }
            }
          }
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [props.open, running])

  useEffect(() => {
    if (!props.open || !running || typeof document === 'undefined') return
    const prevTitle = document.title
    document.title = `⏱ ${formatClock(remaining)} REST — 每日训练`
    return () => {
      document.title = prevTitle
    }
  }, [props.open, running, remaining])

  if (!props.open) return null

  const pct = duration > 0 ? Math.round(((duration - remaining) / duration) * 100) : 100
  const finished = remaining === 0

  return (
    <div
      className={`rest-timer-bar${finished ? ' is-finished' : ''}`}
      role="region"
      aria-label="组间休息计时器"
    >
      <div className="rest-timer-progress" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className="rest-timer-inner">
        <div className="rest-timer-readout">
          <span className="rest-timer-tag">
            <Icon name="timer" size={14} />
            {finished ? 'REST DONE' : 'REST'}
          </span>
          <strong className="rest-timer-clock">{formatClock(remaining)}</strong>
        </div>

        <div className="rest-timer-presets" role="group" aria-label="预设时长">
          {PRESETS.map((sec) => (
            <button
              key={sec}
              type="button"
              className={duration === sec ? 'is-active' : ''}
              onClick={() => {
                saveDuration(sec)
                setDuration(sec)
                setRemaining(sec)
                setRunning(true)
                doneRef.current = false
              }}
            >
              {sec}s
            </button>
          ))}
        </div>

        <div className="rest-timer-controls">
          <button
            type="button"
            disabled={remaining <= 5}
            onClick={() => {
              setRemaining((r) => Math.max(5, r - 15))
              doneRef.current = false
            }}
          >
            -15s
          </button>
          <button
            type="button"
            onClick={() => {
              setRemaining((r) => r + 15)
              setDuration((d) => Math.max(d, remaining + 15))
              setRunning(true)
              doneRef.current = false
            }}
          >
            +15s
          </button>
          <button
            type="button"
            className="rest-timer-toggle"
            onClick={() => {
              if (finished) {
                setRemaining(duration)
                setRunning(true)
                doneRef.current = false
              } else {
                setRunning((v) => !v)
              }
            }}
          >
            {finished ? '重计' : running ? '暂停' : '继续'}
          </button>
          <button
            type="button"
            className={muted ? 'is-muted' : ''}
            aria-pressed={muted}
            aria-label={muted ? '开启提示音' : '静音提示音'}
            title={muted ? '已静音（点击开启提示音）' : '点击静音'}
            onClick={() => {
              setMuted((prev) => {
                const next = !prev
                saveMuted(next)
                return next
              })
            }}
          >
            {muted ? '静音' : '有声'}
          </button>
          <button
            type="button"
            className="rest-timer-close"
            aria-label="关闭休息计时器"
            onClick={props.onClose}
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}
