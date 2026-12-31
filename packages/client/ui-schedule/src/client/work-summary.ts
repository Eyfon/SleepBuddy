/** Calendar summaries of work classified by the local Host. */
import type { WorkDelivery, WorkReportValue } from '@deepseek-ai/dsh-api-session-controller/client'

/** The Host classifies each finished task exactly once. */
export type Category = WorkDelivery['category']
const categories: Category[] = ['code', 'research', 'writing', 'data', 'other']
/** Local reporting window including today. */
export type Period = 1 | 7 | 30

function combineIntervals(ranges: { start: number; end: number }[]): number {
  let end = 0, total = 0
  for (const interval of ranges.sort((a, b) => a.start - b.start)) {
    total += Math.max(0, interval.end - Math.max(interval.start, end))
    end = Math.max(end, interval.end)
  }
  return total
}

/**
 * Group by local midnight, including across daylight-saving changes. Never multiply
 * conversation counts by the number of days or count automatic rounds separately.
 * @param input - Host report including authorized conversations only.
 * @param period - Number of calendar days including today.
 * @param now - Client clock, captured once per report.
 * @returns The page totals, dated groups and estimated savings.
 */
export function summarize(input: WorkReportValue, period: Period, now: number) {
  const today = new Date(now)
  const atDay = (offset: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset).getTime()
  const from = atDay(1 - period)
  const included = (time: number) => time >= from && time <= now
  let conversations = 0, messages = 0, starts = 0
  const ranges: { start: number; end: number }[] = []
  const tasks = input.sessions.flatMap((session) => {
    const count = session.messages.filter(included).length
    if (count > 0) conversations++
    messages += count
    starts += session.starts.filter(included).length
    for (const { start, end } of session.intervals) {
      if (end > from && start < now) ranges.push({ start: Math.max(start, from), end: Math.min(end, now) })
    }
    return session.tasks.filter(task => included(task.time)).map(task => ({
      ...task, saved: Math.max(0, task.estimatedMinutes ?? 0),
    }))
  })
  const groupCount = period === 1 ? 4 : period === 7 ? 7 : 6
  const days = period === 30 ? 5 : 1
  const boundary = (index: number) => period === 1
    ? new Date(today.getFullYear(), today.getMonth(), today.getDate(), 6 * index).getTime()
    : atDay(1 - period + days * index)
  const groups = Array.from({ length: groupCount }, (_, i) => {
    const start = boundary(i), end = boundary(i + 1)
    const rows = tasks.filter(task => task.time >= start && task.time < end)
    return { start, end, count: rows.length, saved: rows.reduce((n, task) => n + task.saved, 0) }
  })
  const daily = new Map<number, number>()
  const breakdown = categories.map((category) => {
    const rows = tasks.filter(task => task.category === category)
    return { category, count: rows.length, saved: rows.reduce((n, task) => n + task.saved, 0) }
  }).filter(row => row.count || row.category !== 'other').sort((a, b) => b.count - a.count)
  let saved = 0
  for (const task of tasks) {
    const day = new Date(task.time).setHours(0, 0, 0, 0)
    daily.set(day, (daily.get(day) ?? 0) + 1)
    saved += task.saved
  }
  return {
    from, now, tasks, groups, breakdown, conversations, messages, starts, saved,
    peak: Math.max(0, ...daily.values()), work: Math.floor(combineIntervals(ranges) / 60_000),
  }
}
