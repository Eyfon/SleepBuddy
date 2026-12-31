/** SleepBuddy's work clock. The deadline spans model calls, tools and human steering. */
import type { GoalView } from '@deepseek-ai/dsh-goal'
import { wrappingByRound } from '@deepseek-ai/dsh-goal/rounds'
import type { ContextFormed } from '@deepseek-ai/dsh-llm'

declare module '@deepseek-ai/dsh-llm/types' {
  interface MessageSourceMap {
    'sleep-clock': { kind: 'sleep-clock' } & ContextFormed
  }
}

export function deadline(goal: GoalView): number | undefined {
  return goal.sleep === undefined ? undefined : goal.updatedAt + goal.sleep.remainingMs
}

/** Emit a fresh checkpoint at phase boundaries and at most every five minutes within a phase. */
export function sleepClock(goal: GoalView, now: number, round = goal.roundsStarted) {
  const end = deadline(goal)
  if (!goal.sleep || end === undefined) return undefined
  const total = goal.sleep.minutes * 60_000
  const left = Math.max(0, Math.min(total, end - now))
  const ratio = left / total
  let phase = 'Build and test the core deliverable against the user’s requirements.'
  if (round >= goal.maxGoalRounds) {
    phase = 'Final automatic round. Wrap up now. Save and report results, verification and unresolved issues in this round. No further automatic pass is available. Mark complete only if verified.'
  } else if (wrappingByRound(goal.maxGoalRounds, round)) {
    phase = 'Wrap up now. Automatic rounds left after this one: ' + (goal.maxGoalRounds - round)
      + '. Stop adding features, verify the result, and prepare handoff before either limit.'
  } else if (ratio <= 0.1) phase = 'Wrap up now. Start no new features. Save results and report verified work, gaps and next steps before the cutoff.'
  else if (ratio <= 0.2) phase = 'Verify the deliverable, focus on remaining defects and prepare handoff.'
  else if (ratio <= 0.5) phase = 'Prioritize missing requirements, validate, and fix regressions before polishing.'
  const text = 'SleepBuddy work budget: ' + goal.sleep.minutes + ' min total, '
    + Math.ceil(left / 1000) + ' s left. Deadline: ' + new Date(end).toISOString() + '. ' + phase
  return { text, key: [goal.revision, phase, Math.ceil(left / 300_000)].join('/') }
}

export function sleepInstructions(goal: GoalView, round: number): string {
  const clock = sleepClock(goal, Date.now(), round)
  if (!clock) return ''
  if (wrappingByRound(goal.maxGoalRounds, round)) return clock.text + '\n'
  const focus = round === 1
    ? 'Define concrete acceptance checks, plan your time, then do the work now. If time permits, leave the goal active for a fresh review round after your first solution.'
    : 'Re-evaluate the latest result critically against every requirement. Try to find a concrete defect or missing case before accepting it.'
  return clock.text + '\n' + focus + '\n'
    + 'Use available time for meaningful in-scope improvements. Test the real result and re-check after fixes. '
    + 'Compare with the previous attempt. Change strategy if stuck. Never idle, repeat busywork, expand scope, or bypass approvals to fill time. '
    + 'If acceptance checks pass and another pass has no material benefit, finish early. Report evidence, limitations and any work awaiting approval.\n'
}
