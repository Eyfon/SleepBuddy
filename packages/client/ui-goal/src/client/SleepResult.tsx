/** Terminal sleep summary stays readable until dismissed or the conversation moves on. */
import { useId, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { IconCheckOutlineRegular, IconInfoOutlineRegular, IconChevronDownOutlineRegular, IconCloseOutlineRegular, SleepPillow } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SleepHistory } from './slots.ts'
import { finishedTasks, summarizeSleep, type SleepFile } from './sleep-summary.ts'
import css from './SleepResult.module.css'
import frame from './GoalBar.module.css'

type T = TranslateNS<'goal'>
type Outcome = 'complete' | 'deadline' | 'stopped'

/** Snapshot captured at the moment a timed goal ends. */
export interface SleepReceipt {
  id: string
  outcome: Outcome
  objective: string
  started: number
  ended: number
  elapsed: number
  rounds: number
}

function elapsedText(ms: number, t: T) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60
  if (seconds < 1) return t('sleep.instant')
  return [h ? h + t('sleep.h') : '', m ? m + t('sleep.m') : '', !h && seconds % 60 ? (seconds % 60) + t('sleep.seconds') : ''].filter(Boolean).join(' ')
}

function Morning({ outcome }: { outcome: Outcome }) {
  return <div className={css.art} aria-hidden="true">
    <svg viewBox="0 0 122 86" className={css.sky} preserveAspectRatio="xMidYMid slice">
      <circle cx="54" cy="53" r="39" fill="var(--dawn)" />
      <circle cx="54" cy="53" r="45" fill="none" stroke="currentColor" strokeDasharray="1 5" opacity=".44" />
      <path d="M-2 57Q19 48 43 60T104 58Q120 54 135 66V90H-2Z" fill="var(--hill)" />
      <path d="M0 72Q38 56 74 75T126 70V88H-2Z" fill="var(--edge)" />
      <path d="M2 36Q4 32 10 32Q17 20 29 30Q39 30 40 36ZM75 49Q80 41 86 43Q94 33 100 42Q109 42 112 49Z" fill="var(--cloud)" />
      <g className={css.stars} fill="currentColor">
        <path d="M89 7Q89 15 96 15Q89 16 89 24Q88 16 82 15Q88 14 89 7M101 23Q101 28 106 28Q101 28 101 33Q100 28 96 28Q100 28 101 23M14 8Q14 14 19 14Q14 14 14 20Q13 14 8 14Q13 14 14 8" />
      </g>
      <ellipse cx="54" cy="70" rx="26" ry="3" fill="#754415" opacity=".18"/>
    </svg>
    <span className={css.pillow}><SleepPillow size={56} face={outcome === 'complete' ? 'done' : 'idle'} /></span>
  </div>
}

function subscribeNone() { return () => {} }

/**
 * @param props - Frozen accounting, read-only visible reply source and optional deadline actions.
 * @returns A dismissible receipt or an actionable time limit, never a success for a stopped run.
 */
export function SleepResult({ receipt, history, renderFile, dismiss, children, t }: {
  renderFile?: ((file: SleepFile) => ReactNode) | undefined
  receipt: SleepReceipt
  history?: SleepHistory | undefined
  dismiss?: () => void
  children?: ReactNode
  t: T
}) {
  const [expanded, setExpanded] = useState(false)
  const workHeading = useId()
  const filesHeading = useId()
  const { outcome, objective, elapsed, rounds, started, ended } = receipt
  const deadline = outcome === 'deadline'
  const reply = useSyncExternalStore(history?.subscribe ?? subscribeNone, () => history ? history.preview(started, ended) : '')
  const timeline = useSyncExternalStore(history?.timeline?.subscribe ?? subscribeNone, () => history?.timeline?.getSnapshot())
  const tasks = useMemo(() => finishedTasks(timeline, started, ended), [timeline, started, ended])
  const hasDetails = reply !== null && (reply !== '' || tasks.length > 0)
  const summary = useMemo(() => expanded && hasDetails ? summarizeSleep(reply, tasks) : null, [expanded, hasDetails, reply, tasks])
  if (!deadline && reply === null) return null
  const label = t(outcome === 'complete' ? 'sleep.finished' : deadline ? 'sleep.timeUp' : 'sleep.stopped')
  return <div className={frame.dock} data-sleep-receipt="">
    <section className={css.result} data-sleep-result={outcome} aria-label={label}>
      <div className={css.row}>
        <Morning outcome={outcome}/>
        <div className={css.copy}>
          <div className={css.heading} role="status">
            <strong>{label}</strong>
            <span className={css.timestamp}>{new Date(ended).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}</span>
          </div>
          <div className={css.objective} title={objective}>{objective}</div>
          <div className={css.meta}>
            <span>{t('sleep.spent', { time: elapsedText(elapsed, t) })}</span>
            <span>{t('sleep.round', { count: String(rounds) })}</span>
          </div>
        </div>
        <div className={css.actions}>
          {outcome === 'complete' && children}
          {hasDetails && <button className={css.details} type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {t(expanded ? 'sleep.fold' : outcome === 'complete' ? 'sleep.viewResult' : 'sleep.viewProgress')}<IconChevronDownOutlineRegular size={14}/>
          </button>}
          {outcome !== 'complete' && children}
        </div>
        {dismiss && <button type="button" className={css.dismiss} onClick={dismiss} aria-label={t('sleep.dismiss')}><IconCloseOutlineRegular size={15}/></button>}
      </div>
      {summary && <div className={css.reply} data-sleep-reply="">
        {(summary.items.length > 0 || summary.warning) && <div className={css.work}>
          <h3 id={workHeading}>{summary.taskCount ? t('sleep.doneTasks', { count: String(summary.taskCount) }) : t('sleep.work')}</h3>
          {summary.items.length > 0 && <ul aria-labelledby={workHeading} className={summary.taskCount ? css.tasks : undefined}
            tabIndex={summary.taskCount > 3 ? 0 : undefined}>
            {summary.items.map((item, index) => <li key={index + ':' + item} data-sleep-item="">
              {summary.taskCount ? <IconCheckOutlineRegular size={14}/> : <span className={css.dot}/>}
              <span title={summary.taskCount ? item : undefined}>{item}</span>
            </li>)}
          </ul>}
          {summary.warning && <div className={css.warning} data-sleep-warning="">
            <IconInfoOutlineRegular size={14}/><span>{summary.warning}</span>
          </div>}
        </div>}
        {summary.files.length > 0 && <div className={css.files} data-sleep-files="">
          <h3 id={filesHeading}>{t(outcome === 'complete' ? 'sleep.files' : 'sleep.progressFiles')}<span>{summary.files.length}</span></h3>
          <ul aria-labelledby={filesHeading} tabIndex={summary.files.length > 3 ? 0 : undefined}>
            {summary.files.map(file =>
              <li key={file.path}>{renderFile ? renderFile(file) : file.path.split(/[\\/]/u).at(-1)}</li>)}
          </ul>
        </div>}
        {!summary.items.length && !summary.warning && !summary.files.length && <span>{t('sleep.readAbove')}</span>}
      </div>}
    </section>
  </div>
}
