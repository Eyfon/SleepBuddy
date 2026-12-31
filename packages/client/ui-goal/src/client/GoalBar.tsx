/**
 * Shows active goals and timed outcomes from the Session projection. Wait for live activation state before enabling
 * pause. Creation belongs to the optional /goal command.
 * @see [Use this package](../../README.md#use-this-package)
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { GoalActivation, GoalSnapshot } from '@deepseek-ai/dsh-goal/client'
import {
  IconCheckOutlineRegular, IconCloseOutlineRegular, IconEditOutlineRegular, IconGoalOutlineRegular,
  IconPauseOutlineRegular, IconPlayOutlineRegular, IconTrashOutlineRegular, InlineEditor, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRenderFactories, PropsRenderSlots, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { GoalActionResult, GoalBarActions, GoalBarInjected } from './slots.ts'
import type { GoalKey } from './locales.ts'
import { SleepResult, type SleepReceipt } from './SleepResult.tsx'
import type { SleepHistory } from './slots.ts'
import type { SleepFile } from './sleep-summary.ts'
import { DeadlineActions, SleepProgress } from './SleepMode.tsx'
import css from './GoalBar.module.css'

export interface GoalBarProps extends GoalBarActions {
  /** Current goal snapshot; undefined = capability absent or loading, null = no goal set. */
  goal: GoalSnapshot | null | undefined
  createdAt?: number
  history?: SleepHistory | undefined
  summaryActions?: ReactNode
  renderFile?: (file: SleepFile) => ReactNode
  updatedAt?: number
  rounds?: number
  /** Process-local continuation activation; absent while the live read is pending. */
  activation?: GoalActivation
}

/** Active phases keep the editable controls. */
const PHASE_LABELS = {
  active: 'phase.active',
  paused: 'phase.paused',
  blocked: 'phase.blocked',
} as const satisfies Record<string, GoalKey>

/** Strip label for an active goal using its process-local activation. */
function activeLabel(activation: GoalActivation | undefined, t: TranslateNS<'goal'>): string {
  if (activation === 'disarmed') return t('phase.active.disarmed')
  return t(PHASE_LABELS.active)
}

export function GoalBar({ goal, activation, createdAt, history, summaryActions, renderFile, updatedAt, rounds, onResize, onEdit, onPause, onResume, onClear, t }: GoalBarProps & PropsLocale<'goal'>) {
  const [stopped, setStopped] = useState<SleepReceipt>()
  const [hidden, setHidden] = useState<string>()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [clearedGoalId, setClearedGoalId] = useState<GoalSnapshot['id'] | null>(null)
  const pendingRef = useRef(false)

  // A new goal identity (cleared/completed/replaced externally) invalidates the local edit
  // state: without the reset a surviving draft's Enter would write over the NEW goal.
  const goalId = goal?.id
  useEffect(() => {
    setEditing(false)
    setActionError(null)
    setClearedGoalId(null)
    if (goalId) setStopped(undefined)
  }, [goalId])

  // React state disables the controls on the next render; the ref closes the
  // same-render window so rapid clicks cannot submit the same CAS twice.
  const runAction = useCallback(async (action: () => Promise<GoalActionResult>): Promise<GoalActionResult | undefined> => {
    if (pendingRef.current) return undefined
    pendingRef.current = true
    setPending(true)
    setActionError(null)
    try {
      const result = await action()
      if (!result.ok) setActionError(`${result.error.message} (${result.error.code})`)
      return result
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error))
      return undefined
    } finally {
      pendingRef.current = false
      setPending(false)
    }
  }, [])

  const handleEdit = useCallback(async () => {
    const trimmed = draft.trim()
    if (trimmed === '') return
    const result = await runAction(() => onEdit(trimmed))
    if (result?.ok) setEditing(false)
  }, [draft, onEdit, runAction])

  const handleClear = useCallback(async (clearedId: GoalSnapshot['id']) => {
    const result = await runAction(onClear)
    if (!result?.ok) return
    setClearedGoalId(clearedId)
    if (goal?.sleep && goal.id === clearedId && updatedAt !== undefined && goal.blockedReason?.code !== 'sleep-deadline') {
      const ended = Date.now()
      const remaining = goal.sleep.remainingMs - (goal.phase === 'active' ? Math.max(0, ended - updatedAt) : 0)
      setStopped({ id: clearedId, objective: goal.objective, started: createdAt ?? updatedAt, ended, outcome: 'stopped',
        elapsed: goal.sleep.minutes * 60_000 - Math.max(0, remaining), rounds: rounds ?? 0 })
    }
  }, [onClear, runAction, goal, createdAt, updatedAt, rounds])

  const saveEdit = useCallback((): void => { void handleEdit() }, [handleEdit])
  const cancelEdit = useCallback((): void => { setEditing(false) }, [])

  const finished: SleepReceipt | undefined = goal?.phase === 'complete' && goal.sleep && updatedAt !== undefined
    ? { id: goal.id, outcome: 'complete', objective: goal.objective, started: createdAt ?? updatedAt, ended: updatedAt,
      elapsed: Math.max(0, goal.sleep.minutes * 60_000 - goal.sleep.remainingMs), rounds: rounds ?? 0 }
    : !goal || goal.id === clearedGoalId ? stopped : undefined
  const finishedId = finished?.id
  const dismissResult = useCallback(() => { setHidden(finishedId); setStopped(undefined) }, [finishedId])
  const resizeSleep = useCallback(async (minutes: number) =>
    onResize ? runAction(() => onResize(minutes)) : undefined, [onResize, runAction])
  const stopSleep = useCallback(() => { if (goalId) void handleClear(goalId) }, [goalId, handleClear])
  const editSleep = useCallback(() => {
    if (goal) { setDraft(goal.objective); setEditing(true) }
  }, [goal])
  const toggleSleep = useCallback(() => {
    void runAction(goal?.phase === 'active' && activation === 'armed' ? onPause : onResume)
  }, [goal?.phase, activation, onPause, onResume, runAction])
  if (finished && finished.id !== hidden) {
    return <SleepResult key={finished.id} receipt={finished} history={history} renderFile={renderFile} t={t}
      dismiss={dismissResult}>
      {finished.outcome === 'complete' && summaryActions}
    </SleepResult>
  }
  if (!goal || goal.phase === 'complete' || goal.id === clearedGoalId) return null

  if (goal.sleep && goal.phase === 'blocked' && goal.blockedReason?.code === 'sleep-deadline'
    && goal.sleep.remainingMs === 0 && updatedAt !== undefined && onResize) {
    return <SleepResult key={goal.id} receipt={{ id: goal.id, outcome: 'deadline', objective: goal.objective,
      started: createdAt ?? updatedAt, ended: updatedAt, elapsed: goal.sleep.minutes * 60_000, rounds: rounds ?? 0 }}
    history={history} renderFile={renderFile} t={t}>
      {summaryActions}
      <DeadlineActions t={t} goal={goal} budget={goal.sleep} rounds={rounds ?? 0} pending={pending} error={actionError}
        resize={resizeSleep} stop={stopSleep}/>
    </SleepResult>
  }

  if (editing) {
    return (
      <div className={css.dock} data-goal-bar>
        <div className={`${css.bar} ${css.editBar}`}>
          <InlineEditor
            value={draft}
            label={t('objective.aria')}
            onChange={setDraft}
            onSave={saveEdit}
            onCancel={cancelEdit}
          />
          {actionError !== null && <span className={css.error} role="alert">{actionError}</span>}
          <div className={css.actions}>
            <Tooltip portal label={t('action.save')} side="bottom" delayMs={500}>
              <button
                type="button"
                className={css.iconBtn}
                onClick={() => { void handleEdit() }}
                disabled={pending || draft.trim() === ''}
                aria-label={t('action.save')}
              >
                <IconCheckOutlineRegular size={14} />
              </button>
            </Tooltip>
            <Tooltip portal label={t('action.cancel')} side="bottom" delayMs={500}>
              <button
                type="button"
                className={css.iconBtn}
                onClick={() => { setEditing(false) }}
                disabled={pending}
                aria-label={t('action.cancel')}
              >
                <IconCloseOutlineRegular size={14} />
              </button>
            </Tooltip>
          </div>
        </div>
      </div>
    )
  }

  if (goal.sleep && updatedAt !== undefined && onResize) {
    return <div className={css.dock} data-goal-bar>
      <SleepProgress summaryActions={summaryActions} goal={goal} budget={goal.sleep} updatedAt={updatedAt} rounds={rounds ?? 0}
        activation={activation} pending={pending} error={actionError}
        resize={resizeSleep}
        edit={editSleep}
        toggle={toggleSleep}
        stop={stopSleep} t={t} />
    </div>
  }

  const title = goal.phase === 'blocked' ? goal.blockedReason?.message : undefined
  const label = goal.phase === 'active' ? activeLabel(activation, t) : t(PHASE_LABELS[goal.phase])
  const resume = goal.phase !== 'active' || activation === 'disarmed'
  const toggleLabel = t(resume ? 'action.resume' : 'action.pause')
  return (
    <div className={css.dock} data-goal-bar>
      <div className={css.bar} title={title}>
        <span className={css.goalGlyph}><IconGoalOutlineRegular size={14} /></span>
        <span className={css.label}>{label}</span>
        <span className={css.objective}>{goal.objective}</span>
        {actionError !== null && <span className={css.error} role="alert">{actionError}</span>}
        <div className={css.actions}>
          <Tooltip portal label={t('action.edit')} side="bottom" delayMs={500}>
            <button
              type="button"
              className={css.iconBtn}
              disabled={pending}
              onClick={() => { setDraft(goal.objective); setEditing(true) }}
              aria-label={t('action.edit')}
            >
              <IconEditOutlineRegular size={14} />
            </button>
          </Tooltip>
          <Tooltip portal label={t('action.clear')} side="bottom" delayMs={500}>
            <button type="button" className={css.iconBtn} disabled={pending} onClick={() => { void handleClear(goal.id) }} aria-label={t('action.clear')}>
              <IconTrashOutlineRegular size={14} />
            </button>
          </Tooltip>
          {/* Until activation arrives, an active goal keeps a disabled pause so edit and clear stay in place. */}
          <Tooltip portal label={toggleLabel} side="bottom" delayMs={500}>
            <button
              type="button"
              className={css.iconBtn}
              disabled={pending || (!resume && activation === undefined)}
              onClick={() => { void runAction(resume ? onResume : onPause) }}
              aria-label={toggleLabel}
            >
              {resume ? <IconPlayOutlineRegular size={14} /> : <IconPauseOutlineRegular size={14} />}
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  )
}

/** Full props of the dock entry: InputZone owner share + injected verbs/activation hook + the locale seat. */
export type GoalDockProps =
  import('@deepseek-ai/dsh-client-ui-slots/client').PropsRuntime<'conversation.input.dock'>
  & InjectFace<GoalBarInjected>
  & PropsRenderSlots<'conversation.input.summaryActions'>
  & PropsRenderFactories
  & PropsLocale<'goal'>

/** Dock adapter: overlays process-local activation on the durable goal projection. */
export function GoalDock({
  sessionId, history, renderSlot, renderFactorySlot, useProjection, useGoalActivation, onResize, onEdit, onPause, onResume, onClear, t,
}: GoalDockProps) {
  const renderFile = useCallback((file: SleepFile) => renderFactorySlot('conversation.chat.reply.file', { file }), [renderFactorySlot])
  const projection = useProjection('goal')
  const goal = projection === undefined || projection === null ? projection : projection.goal
  const goalId = goal?.id
  const revision = goal?.revision
  const activation = useGoalActivation(next => (
    next.id === goalId && next.revision === revision ? next.activation : undefined
  ))

  return (
    <GoalBar key={sessionId} history={history}
      renderFile={renderFile}
      summaryActions={goal?.sleep ? renderSlot('conversation.input.summaryActions', {}) : null}
      goal={goal}
      {...projection ? { createdAt: projection.createdAt, updatedAt: projection.updatedAt, rounds: projection.roundsStarted } : {}}
      {...onResize ? { onResize } : {}}
      {...activation === undefined ? {} : { activation }}
      onEdit={onEdit}
      onPause={onPause}
      onResume={onResume}
      onClear={onClear}
      t={t}
    />
  )
}
