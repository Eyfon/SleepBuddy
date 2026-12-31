import { useCallback, useEffect, useId, useRef, useState, type Dispatch, type KeyboardEvent, type ReactNode, type RefObject, type SetStateAction } from 'react'
import { createPortal } from 'react-dom'
import {
  MenuSurface, Tooltip, useDismissOnOutsidePointer, IconEditOutlineRegular, IconClockOutlineRegular,
  IconChevronLeftOutlineRegular, IconChevronRightOutlineRegular, IconCheckOutlineRegular, IconCloseOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { GoalSnapshot, GoalActivation } from '@deepseek-ai/dsh-goal/client'
import { effectiveRoundLimit, MAX_SLEEP_ROUNDS, wrappingByRound } from '@deepseek-ai/dsh-goal/rounds'
import type { GoalActionResult } from './slots.ts'
import css from './SleepMode.module.css'

/** Each retained composer owns its own one-shot time choice. */
export function createSleepChoice() {
  const listeners = new Set<() => void>()
  let minutes = 0
  return {
    getSnapshot: () => minutes,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set(next: number) {
      if (minutes === next) return
      minutes = next
      for (const listener of listeners) listener()
    },
  }
}

export interface SleepButtonInjected {
  hooks: { sleepChoice: HostObservable<number> }
  chooseSleep: (value: number) => void
}

function Moon() {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M19.7 14.6A8.7 8.7 0 0 1 9.4 4.3a8.9 8.9 0 1 0 10.3 10.3Z" />
    <path d="M16 2.5v5m-2.5-2.5h5M20 8v3m-1.5-1.5h3" />
  </svg>
}

type T = TranslateNS<'goal'>
const interval = 15
const maximum = 1440
const choices = [interval, 30, 60, 120, 240, 480, 720, maximum]
const names = ['sleep.nap', 'sleep.rest', 'sleep.noon', 'sleep.catchup', 'sleep.night', 'sleep.deep', 'sleep.long', 'sleep.winter'] as const

function duration(m: number, t: T) {
  const hours = Math.floor(m / 60)
  return (hours ? hours + t('sleep.h') : '') + (m % 60 ? (m % 60) + t('sleep.m') : '')
}

function clock(ms: number) {
  const sec = Math.max(0, Math.ceil(ms / 1000))
  const pad = (n: number) => String(n).padStart(2, '0')
  return [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].map(pad).join(':')
}

/** Wall time only paints the view. Work admission is enforced by the host. */
function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const id = setInterval(() => { setNow(Date.now()) }, 1000)
    return () => { clearInterval(id) }
  }, [])
  return now
}

interface PickerProps {
  t: T
  initial: number
  spent?: number
  busy?: boolean
  disabled?: boolean
  error?: string | null
  pick: (minutes: number) => boolean | Promise<boolean>
}

/** Small, progressively illuminated moons go from a sliver to a full night. */
function LunarPhase({ index }: { index: number }) {
  const radius = 4.5 - index * 1.5
  const light = 'M8 2 A6 6 0 1 1 8 14 A' + Math.abs(radius) + ' 6 0 0 ' + (radius > 0 ? 0 : 1) + ' 8 2Z'
  return <svg className={css.phaseIcon} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="6" fill="var(--sb-well)" />
    {index === 7 ? <circle cx="8" cy="8" r="6" fill="#ffda63" /> : <path d={light} fill="#ffda63" />}
    <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.1" />
  </svg>
}

function TimeControl({ t, initial, spent, disabled, busy, error, pick }: PickerProps) {
  const id = useId()
  const anchor = '--sb-sleep-' + id.replace(/[^\w-]/g, '')
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'open' | 'closing' | 'closed'>('closed')
  const open = phase === 'open'
  // A second click during exit opens a new list, never the previous custom editor.
  const [visit, setVisit] = useState(0)
  const show = () => { setVisit(previous => previous + 1); setPhase('open') }
  const adjust = spent !== undefined
  const label = adjust ? t('sleep.resize') : t('sleep.mode')
  const title = !adjust && initial ? label + ' · ' + duration(initial, t) : label
  const dismiss = useCallback(() => { setPhase(p => p === 'open' ? 'closing' : p) }, [])
  useDismissOnOutsidePointer(trigger, open, dismiss, panel)
  useEffect(() => {
    if (disabled) dismiss()
  }, [disabled, dismiss])
  // Keep the actual surface for the exit transition. An interrupted exit cannot hide a reopened menu.
  useEffect(() => {
    if (phase !== 'closing') return
    const animations = panel.current?.getAnimations?.() ?? []
    if (animations.length === 0) { setPhase('closed'); return }
    let cancelled = false
    void Promise.allSettled(animations.map(a => a.finished)).then(() => {
      if (!cancelled) setPhase('closed')
    })
    return () => { cancelled = true }
  }, [phase])
  const confirmChoice = useCallback(async (minutes: number) => {
    if (await pick(minutes)) {
      dismiss()
      if (adjust) trigger.current?.focus({ preventScroll: true })
    }
  }, [pick, dismiss, adjust])
  const button = <button ref={trigger} type="button" style={{ anchorName: anchor }}
    data-sleep-toggle={adjust ? undefined : ''} data-sleep-resize={adjust ? '' : undefined}
    aria-label={title} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
    aria-pressed={adjust ? undefined : !!initial} disabled={disabled || busy}
    className={adjust ? css.resize : css.launcher}
    onClick={() => { if (open) dismiss(); else show() }}
    onKeyDown={(event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        event.stopPropagation()
        show()
      }
    }}>
    {adjust ? label : <><Moon />{initial > 0 && <span>{duration(initial, t)}</span>}</>}
  </button>
  const owner = phase !== 'closed' ? trigger.current?.ownerDocument : undefined
  return <>
    {adjust ? button : <Tooltip portal side="top" disabled={phase !== 'closed'} delayMs={450}
      label={disabled ? t('sleep.wait') : title}>{button}</Tooltip>}
    {owner && phase !== 'closed' && createPortal(
      <Picker key={visit} t={t} id={id} initial={initial} anchor={anchor} panel={panel} trigger={trigger}
        open={open} dismiss={dismiss} spent={spent} busy={!!busy} error={error}
        pick={confirmChoice} />, owner.body)}
  </>
}

function stopPropagation(event: React.SyntheticEvent) {
  event.stopPropagation()
}

interface SurfaceProps {
  t: T
  id: string
  initial: number
  anchor: string
  panel: RefObject<HTMLDivElement | null>
  trigger: RefObject<HTMLButtonElement | null>
  open: boolean
  dismiss: () => void
  spent: number | undefined
  busy: boolean
  error: string | null | undefined
  pick: (minutes: number) => Promise<void>
}

/** Pointer capture keeps a held step paired with its release outside the button. */
function StepButton({ plus, label, disabled, step }: {
  plus?: boolean
  label: string
  disabled: boolean
  step: () => void
}) {
  const button = useRef<HTMLButtonElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const stop = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = undefined
  }, [])
  useEffect(() => {
    if (disabled) { stop(); return }
    const view = button.current?.ownerDocument.defaultView
    view?.addEventListener('blur', stop)
    return () => {
      stop()
      view?.removeEventListener('blur', stop)
    }
  }, [disabled, stop])

  const start = () => {
    if (timer.current !== undefined) return
    step()
    const repeat = () => {
      step()
      timer.current = setTimeout(repeat, 100)
    }
    timer.current = setTimeout(repeat, 400)
  }
  return <button ref={button} type="button" className={css.nudge} data-plus={plus || undefined}
    disabled={disabled} aria-label={label} title={label}
    onPointerDown={(event) => {
      if (!event.isPrimary || event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      start()
    }}
    onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onBlur={stop}
    onContextMenu={event => event.preventDefault()}
    onKeyDown={(event) => {
      if (event.key !== ' ' && event.key !== 'Enter') return
      event.preventDefault()
      if (!event.repeat) start()
    }}
    onKeyUp={(event) => {
      if (event.key !== ' ' && event.key !== 'Enter') return
      event.preventDefault()
      stop()
    }}
    onClick={(event) => { if (event.detail === 0) step() }} />
}

function DurationSlider({ t, minutes, minimum, busy, change }: {
  t: T
  minutes: number
  minimum: number
  busy: boolean
  change: Dispatch<SetStateAction<number>>
}) {
  const fraction = minimum === maximum ? 1 : (minutes - minimum) / (maximum - minimum)
  const nudge = useCallback((delta: number) => change(value =>
    Math.min(maximum, Math.max(minimum, Math.max(value, minimum) + delta))), [minimum, change])
  const decrease = useCallback(() => nudge(-interval), [nudge])
  const increase = useCallback(() => nudge(interval), [nudge])
  const hours = String(Math.floor(minutes / 60)).padStart(2, '0')
  const mins = String(minutes % 60).padStart(2, '0')
  return <div className={css.duration}>
    <div className={css.counter}>
      <StepButton label={t('sleep.decrease')} disabled={busy || minutes <= minimum} step={decrease} />
      <span className={css.reading} data-sleep-reading="" aria-hidden="true">
        <b>{hours}</b><span>{t('sleep.h')}</span>
        <b>{mins}</b><span>{t('sleep.m')}</span>
      </span>
      <StepButton plus label={t('sleep.increase')} disabled={busy || minutes >= maximum} step={increase} />
    </div>
    <input type="range" className={css.range} min={minimum} max={maximum} step={interval} value={minutes}
      disabled={busy || minimum === maximum} aria-label={t('sleep.duration')} aria-valuetext={duration(minutes, t)}
      style={{ backgroundSize: (fraction * 100) + '% 5px, 100% 5px' }}
      onChange={event => change(event.currentTarget.valueAsNumber)} />
    <div className={css.bounds} aria-hidden="true">
      <span>{duration(minimum, t)}</span><span>{duration(maximum, t)}</span>
    </div>
  </div>
}

function Picker({ t, id, initial, anchor, panel, trigger, open, dismiss, spent, busy, error, pick }: SurfaceProps) {
  const [custom, setCustom] = useState(false)
  const [selected, setSelected] = useState(() => Math.ceil((initial || interval) / interval) * interval)
  const [preview, setPreview] = useState(initial)
  const [returning, setReturning] = useState(false)
  const now = useNow()
  const adjust = spent !== undefined
  const minimum = Math.min(maximum, (Math.floor((spent ?? 0) / (interval * 60_000)) + 1) * interval)
  const total = custom ? Math.max(minimum, selected) : preview
  const left = total * 60_000 - (spent ?? 0)
  const end = new Date(now + left)
  const time = (end.toDateString() !== new Date(now).toDateString() ? t('sleep.tomorrow') : '')
    + end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  const hint = adjust ? t('sleep.left') + ' ' + clock(left) : t('sleep.until') + ' ' + time
  const summary = preview === 0 ? t('sleep.select') : left <= 0 ? t('sleep.tooShort') : hint
  const submit = useCallback(() => { if (left > 0 && !busy) void pick(total) }, [left, busy, pick, total])
  const back = useCallback(() => { setReturning(true); setCustom(false) }, [])
  useEffect(() => {
    if (!open) return
    const card = panel.current
    const focus = custom ? card?.querySelector<HTMLElement>('input:enabled') ?? card?.querySelector<HTMLElement>('button:enabled')
      : card?.querySelector<HTMLButtonElement>(returning ? '[data-custom]' : '[aria-checked="true"]:enabled')
        ?? card?.querySelector<HTMLButtonElement>('[data-sleep-minutes]:enabled, [data-custom]')
    focus?.focus({ preventScroll: true })
    if (!custom && !returning) setPreview(initial)
  }, [custom, open, panel, returning, initial])
  const onKey = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation()
    if (event.key === 'Escape' || (custom && event.key === 'ArrowLeft' && !(event.target instanceof HTMLInputElement))) {
      event.preventDefault()
      if (custom) { back(); return }
      dismiss()
      trigger.current?.focus({ preventScroll: true })
      return
    }
    if (custom) {
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing) {
        event.preventDefault()
        submit()
      }
      return
    }
    if (event.key === 'ArrowRight' && event.target instanceof HTMLElement && event.target.hasAttribute('data-custom')) {
      event.preventDefault()
      setCustom(true)
      return
    }
    if (!['Home', 'End', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
    const i = items.findIndex(b => b === event.target)
    let next = (i + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
    if (event.key === 'Home') next = 0
    if (event.key === 'End') next = items.length - 1
    items[next]?.focus()
  }, [custom, back, dismiss, trigger, submit])
  const onBlur = useCallback((event: React.FocusEvent<HTMLDivElement>) => {
    const target = event.relatedTarget
    if (target instanceof Node && !event.currentTarget.contains(target) && !trigger.current?.contains(target)) dismiss()
  }, [dismiss, trigger])
  const label = t(adjust ? 'sleep.resize' : 'sleep.mode')
  return <MenuSurface ref={panel} id={id} data-sleep-picker="" className={css.menu ?? ''}
    data-closing={!open || undefined} inert={!open} aria-hidden={!open} aria-label={label}
    role={custom ? 'group' : 'menu'} aria-busy={busy} style={{ positionAnchor: anchor }}
    onMouseDown={stopPropagation} onClick={stopPropagation}
    onKeyDown={onKey} onBlur={onBlur}>
    <div className={css.scroll}>
      {custom ? <div key="time" className={css.editor} data-sleep-custom="">
        <button className={css.back} type="button" onClick={back} aria-label={t('sleep.back')}>
          <IconChevronLeftOutlineRegular size={14} />{t('sleep.custom')}
        </button>
        <DurationSlider t={t} minutes={total} minimum={minimum} busy={busy || !open} change={setSelected} />
        <div className={css.preview}>{left <= 0 ? t('sleep.tooShort') : hint}</div>
        <button type="button" className={css.confirm} disabled={left <= 0 || busy} onClick={submit}>
          {t(adjust ? 'sleep.save' : 'sleep.start')}
        </button>
      </div> : <div key="options" className={css.list} data-returning={returning || undefined} onPointerLeave={() => setPreview(initial)}>
        <div className={css.caption} aria-hidden="true">
          <span>{label}</span><span>{summary}</span>
        </div>
        {choices.map((n, i) => <button type="button" key={n} role="menuitemradio" className={css.option}
          data-sleep-minutes={n} aria-checked={n === initial} disabled={busy || n < minimum}
          onPointerEnter={() => setPreview(n)} onFocus={() => setPreview(n)} onClick={() => { void pick(n) }}>
          <LunarPhase index={i} /><span>{t(names[i] ?? 'sleep.custom')}</span><span className={css.value}>{duration(n, t)}</span>
          {initial === n && <IconCheckOutlineRegular size={14} />}
        </button>)}
        <div className={css.rule} role="separator" />
        <button type="button" role="menuitem" className={css.option} onClick={() => setCustom(true)}
          disabled={busy} data-custom="" aria-label={t('sleep.custom')}>
          <IconClockOutlineRegular size={15} />{t('sleep.custom')}
          <span className={css.value}>{initial > 0 && !choices.includes(initial) ? duration(initial, t) : ''}</span>
          <IconChevronRightOutlineRegular size={14} />
        </button>
        {!adjust && initial > 0 && <button type="button" role="menuitem" className={css.option}
          onClick={() => { void pick(0) }}><IconCloseOutlineRegular size={15} />{t('sleep.off')}</button>}
      </div>}
      {error && <div className={css.failure} role="alert">{error}</div>}
    </div>
  </MenuSurface>
}

type ButtonProps = PropsRuntime<'conversation.input.left'> & InjectFace<SleepButtonInjected> & PropsLocale<'goal'>

export function SleepButton({ useSleepChoice, chooseSleep, useSession, useProjection, t }: ButtonProps) {
  const choose = useCallback((n: number) => { chooseSleep(n); return true }, [chooseSleep])
  const selected = useSleepChoice(n => n)
  const running = useSession(s => s.running)
  const goal = useProjection('goal')?.goal
  if (goal?.sleep && goal.phase !== 'complete') return null
  return <TimeControl t={t} initial={selected} disabled={!!running || (!!goal && goal.phase !== 'complete')}
    pick={choose} />
}

interface ProgressProps {
  summaryActions?: ReactNode
  goal: GoalSnapshot
  budget: NonNullable<GoalSnapshot['sleep']>
  activation: GoalActivation | undefined
  updatedAt: number
  rounds: number
  pending: boolean
  error: string | null
  resize: (minutes: number) => Promise<GoalActionResult | undefined>
  edit: () => void
  toggle: () => void
  stop: () => void
  t: T
}

export function SleepProgress({
  goal, budget, summaryActions, activation, updatedAt, rounds, pending, error, resize, edit, toggle, stop, t,
}: ProgressProps) {
  const pick = useCallback(async (minutes: number) => (await resize(minutes))?.ok === true, [resize])
  const now = useNow()
  const active = goal.phase === 'active'
  const running = active && activation === 'armed'
  const left = Math.max(0, budget.remainingMs - (active ? Math.max(0, now - updatedAt) : 0))
  const total = budget.minutes * 60_000
  const elapsed = total - left
  const limit = effectiveRoundLimit(goal)
  const exhausted = !running && rounds >= limit
  const legacyLimit = !budget.fixedRounds && limit < MAX_SLEEP_ROUNDS
  const roundBlocked = goal.blockedReason?.code === 'round-limit'
  const canResize = rounds < limit || (legacyLimit && rounds < MAX_SLEEP_ROUNDS)
  let phase = t('sleep.paused')
  if (goal.phase === 'blocked' && !roundBlocked) phase = t('sleep.blocked')
  if (exhausted) phase = t('sleep.roundLimit')
  if (running) phase = t(left / total <= 0.1 || wrappingByRound(limit, rounds) ? 'sleep.wrap' : 'sleep.running')
  if (!left) phase = t(running ? 'sleep.wrap' : 'sleep.ended')
  return <section className={css.progress} data-sleep-progress aria-label={t('sleep.mode')}>
    <div className={css.line}>
      <span className={css.phase}><Moon />{phase}</span>
      <span className={css.task} title={goal.objective}>{goal.objective}</span>
      <div className={css.actions}>
        {summaryActions}
        <button type="button" disabled={pending} title={t('action.edit')} aria-label={t('action.edit')} onClick={edit}><IconEditOutlineRegular size={14} /></button>
        {canResize && <TimeControl t={t} initial={budget.minutes} spent={elapsed} busy={pending} error={error}
          pick={pick} />}
        {!exhausted && <button type="button" disabled={pending || (active && activation === undefined) || (!running && !left)}
          onClick={toggle}>{t(running ? 'sleep.pause' : 'sleep.resume')}</button>}
        <button type="button" disabled={pending} onClick={stop}>{t('sleep.stop')}</button>
      </div>
    </div>
    <div className={css.track} role="progressbar" aria-label={t('sleep.used')} aria-valuenow={Math.round(elapsed / total * 100)}>
      <div style={{ width: (elapsed / total * 100) + '%' }} />
    </div>
    <div className={css.stats}>
      <span>{t('sleep.used')} {clock(Math.floor(elapsed / 1000) * 1000)}</span>
      <Tooltip portal openOnClick side="top" maxWidth={265} label={t('sleep.roundHint', { limit: String(limit) })}>
        <button type="button" className={css.rounds} data-sleep-rounds>{t('sleep.round', { count: String(rounds) })}</button>
      </Tooltip>
      <span>{t('sleep.left')} {clock(left)}</span>
    </div>
    {exhausted && canResize && <div className={css.hint}>{t('sleep.legacyLimit', { limit: String(MAX_SLEEP_ROUNDS) })}</div>}
    {!exhausted && !roundBlocked && goal.blockedReason && <div className={css.hint}>{goal.blockedReason.message}</div>}
    {error && <div role="alert">{error}</div>}
  </section>
}

/**
 * @param props - Frozen elapsed budget and the usual goal mutations.
 * @returns Expiry controls. Extending keeps the goal paused until the user resumes it.
 */
export function DeadlineActions({ t, goal, budget, rounds, pending, error, resize, stop }: Pick<ProgressProps, 't' | 'goal' | 'budget' | 'rounds' | 'pending' | 'error' | 'resize' | 'stop'>) {
  const { minutes } = budget
  const pick = useCallback(async (total: number) => (await resize(total))?.ok === true, [resize])
  const canExtend = rounds < (budget.fixedRounds ? effectiveRoundLimit(goal) : MAX_SLEEP_ROUNDS)
  return <div className={css.actions}>
    {minutes < maximum && canExtend && <TimeControl t={t} initial={Math.min(maximum, minutes + interval)} spent={minutes * 60_000}
      busy={pending} error={error} pick={pick}/>}
    <button type="button" disabled={pending} onClick={stop}>{t('sleep.stop')}</button>
    {error && <span role="alert">{error}</span>}
  </div>
}
