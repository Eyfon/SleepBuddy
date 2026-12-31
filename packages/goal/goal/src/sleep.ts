/** The same deterministic clock calculation is used at mutation and replay. */
import type { GoalSnapshot } from './types.ts'
import { GoalError } from './runtime.ts'

export function sleepBudget(minutes: number, spentMs = 0): NonNullable<GoalSnapshot['sleep']> {
  return { minutes, remainingMs: Math.max(0, minutes * 60_000 - spentMs) }
}

export function advanceBudget(current: GoalSnapshot, from: number, now: number, minutes?: number) {
  if (!current.sleep) {
    if (minutes !== undefined) throw new GoalError('普通目标没有大睡时间预算。', 'GOAL_INVALID_EDIT')
    return undefined
  }
  const elapsed = current.phase === 'active' ? Math.max(0, now - from) : 0
  const spent = current.sleep.minutes * 60_000 - Math.max(0, current.sleep.remainingMs - elapsed)
  const next = sleepBudget(minutes ?? current.sleep.minutes, spent)
  if (minutes !== undefined && next.remainingMs === 0) {
    throw new GoalError('总时长须大于已用时间。要提前结束，请点击结束。', 'GOAL_INVALID_EDIT')
  }
  return current.sleep.fixedRounds ? { ...next, fixedRounds: true as const } : next
}
