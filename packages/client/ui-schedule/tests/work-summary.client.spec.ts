/** Device-local calendar boundaries and automatic savings. */
import { expect, it } from 'vitest'
import type { WorkReportValue } from '@deepseek-ai/dsh-api-session-controller/client'
import { summarize } from '../src/client/work-summary.ts'

it('uses local calendar dates and sums automatically estimated work across calendar boundaries', () => {
  const now = new Date(2026, 10, 7, 18, 30).getTime()
  const start = new Date(2026, 10, 1).getTime()
  const report: WorkReportValue = { skipped: 0, sessions: [
    {
      id: 'a', messages: [start - 1, start, now - 1], starts: [start],
      intervals: [{ start: start - 1000, end: start + 90_000 }],
      tasks: [
        { seq: 1, time: start - 1, estimatedMinutes: 1, category: 'code' },
        { seq: 2, time: start, estimatedMinutes: 15, category: 'writing' },
        { seq: 3, time: now, estimatedMinutes: 12, category: 'research' },
        { seq: 4, time: now, estimatedMinutes: 13, category: 'data' },
      ],
    },
    { id: 'b', messages: [now], starts: [], tasks: [], intervals: [{ start: start + 30_000, end: start + 120_000 }] },
  ] }
  const week = summarize(report, 7, now)
  expect(week).toMatchObject({ conversations: 2, messages: 3, starts: 1, work: 2, peak: 2, saved: 40 })
  expect(week.tasks).toHaveLength(3)
  expect(week.groups.map(g => g.count)).toEqual([1, 0, 0, 0, 0, 0, 2])
  expect(week.breakdown.find(b => b.category === 'data')).toMatchObject({ count: 1, saved: 13 })
  expect(summarize(report, 1, now).groups.map(g => g.count)).toEqual([0, 0, 0, 2])
  expect(summarize(report, 30, now).groups.reduce((a, b) => a + b.count, 0)).toBe(4)
  expect(summarize(report, 30, now).saved).toBe(41)
  expect(summarize(report, 1, now).saved).toBe(25)
  expect(summarize({ sessions: [], skipped: 0 }, 7, now).saved).toBe(0)
})
