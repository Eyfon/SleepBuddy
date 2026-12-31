/** Shared by the live goal service and the progress bar. Historical events stay intact. */
import type { GoalSnapshot } from './types.ts'

export const MAX_SLEEP_ROUNDS = 512

/** Preserve lower saved limits and apply today's ceiling when reopening older sessions. */
export function effectiveRoundLimit(goal: GoalSnapshot): number {
  return goal.sleep ? Math.min(goal.maxGoalRounds, MAX_SLEEP_ROUNDS) : goal.maxGoalRounds
}

/** Round numbers are one-based. Reserve the last three automatic passes for handoff. */
export function wrappingByRound(limit: number, round: number): boolean {
  return round > 0 && limit - round < 3
}
