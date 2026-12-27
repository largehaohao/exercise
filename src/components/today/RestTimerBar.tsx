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
    // Browsers allow only a handful of open contexts per page.
    osc.onended = () => void ctx.close()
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
  /** When the rest ends, or null while paused or finished. Counting towards a
   *  moment rather than counting ticks keeps the clock right when the browser
   *  slows timers down with the phone locked or the tab in the background. */
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [muted, setMuted] = useState<boolean>(readSavedMuted)
  const mutedRef = useRef(muted)
  mutedRef.current = muted
  const running = endsAt != null

  function start(seconds: number) {
    setRemaining(seconds)
    setEndsAt(Date.now() + seconds * 1000)
  }

  const durationRef = useRef(duration)
  durationRef.current = duration
  useEffect(() => {
    if (props.open) start(durationRef.current)
    else setEndsAt(null)
  }, [props.open, props.triggerKey])

  useEffect(() => {
    if (endsAt == null) return
    function tick() {
      const left = Math.max(0, Math.ceil((endsAt! - Date.now()) / 1000))
      setRemaining(left)
      if (left > 0) return
      window.clearInterval(id)
      setEndsAt(null)
      if (!mutedRef.current) playFinishTone()
      try {
        navigator.vibrate?.([120, 60, 120])
      } catch {
        // ignore
      }
    }
    const id = window.setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [endsAt])

  // Taken once per rest, so the page's own title is what comes back after it.
  useEffect(() => {
    if (!running) return
    const previous = document.title
    return () => {
      document.title = previous
    }
  }, [running])
  useEffect(() => {
    if (running) document.title = `休息 ${formatClock(remaining)} — 每日训练`
  }, [running, remaining])

  if (!props.open) return null

  const pct = duration > 0 ? Math.round(((duration - remaining) / duration) * 100) : 100
  const finished = remaining === 0

  return (
    <div
      className={`rest-timer-bar${finished ? ' is-finished' : ''}`}
      role="region"
      aria-label="组间休息计时器"
    >
      <span className="sr-only" role="status">
        {finished ? '休息结束，可以开始下一组' : ''}
      </span>
      <div className="rest-timer-progress" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className="rest-timer-inner">
        <div className="rest-timer-readout">
          <span className="rest-timer-tag">
            <Icon name="timer" size={14} />
            {finished ? '休息结束' : '休息'}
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
                start(sec)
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
              const next = Math.max(5, remaining - 15)
              if (running) start(next)
              else setRemaining(next)
            }}
          >
            -15s
          </button>
          <button
            type="button"
            onClick={() => {
              setDuration((d) => Math.max(d, remaining + 15))
              start(remaining + 15)
            }}
          >
            +15s
          </button>
          <button
            type="button"
            className="rest-timer-toggle"
            onClick={() => {
              if (finished) start(duration)
              else if (running) setEndsAt(null)
              else start(remaining)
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
              saveMuted(!muted)
              setMuted(!muted)
            }}
          >
            {muted ? '已静音' : '有声'}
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
