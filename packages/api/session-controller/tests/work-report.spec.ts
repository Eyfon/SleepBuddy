/** Keyless history replay for the report's delivery, budget, and access rules. */
import { expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { workAccumulator, readWorkReport } from '../src/work-report.ts'

it('counts one reply, ignores copied prompts and aborted or failed work', () => {
  const fold = workAccumulator('main', 10)
  const run = (seq: number, kind: string, surfaceOp: string = 'append') => {
    fold.add({ type: 'turn/start', seq, time: seq, data: {} })
    fold.add({ type: 'user/message', seq: seq + 1, time: seq + 1, surfaceOp, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '修复登录组件' }] } })
    fold.add({ type: 'assistant/message', seq: seq + 2, time: seq + 2, data: {} })
    fold.add({ type: 'assistant/message', seq: seq + 3, time: seq + 3, data: { message: { content: [{ type: 'text', text: '已修复登录组件并通过测试。' }] } } })
    fold.add({ type: 'turn/end', seq: seq + 4, time: seq + 4, data: { reason: { kind } } })
  }
  run(0, 'completed')
  run(10, 'aborted')
  run(20, 'error')
  run(30, 'completed', 'replace')
  run(40, 'completed')
  expect(fold.result()).toEqual({
    id: 'main', messages: [11, 21, 41], starts: [], intervals: [],
    tasks: [{ seq: 44, time: 44, estimatedMinutes: 5, category: 'code' }],
  })
})

it('keeps one timed delivery through automatic rounds and excludes pause time', () => {
  const fold = workAccumulator('goal', 0)
  const goal = { id: 'g', objective: '调研同类产品', sleep: { minutes: 15 } }
  let seq = 0
  const append = (type: string, time: number, data: unknown = {}) => fold.add({ type, time, seq: seq++, data, surfaceOp: 'append' })
  append('goal/change', 1, { operation: 'create', goal })
  for (const start of [10, 200]) {
    if (start === 200) append('goal/change', start - 1, { operation: 'resume', goal })
    append('turn/start', start)
    append('user/message', start + 1, { source: { kind: 'goal', goalId: 'g' }, content: [] })
    append('assistant/message', start + 10)
    append('goal/change', start + 12, { operation: start === 10 ? 'pause' : 'complete', goal })
    append('turn/end', start + 14, { reason: { kind: 'completed' } })
  }
  append('goal/change', 220, { operation: 'complete', goal })
  expect(fold.result()).toMatchInlineSnapshot(`
    {
      "id": "goal",
      "intervals": [
        {
          "end": 22,
          "start": 11,
        },
        {
          "end": 212,
          "start": 201,
        },
      ],
      "messages": [
        1,
      ],
      "starts": [
        1,
      ],
      "tasks": [
        {
          "category": "research",
          "estimatedMinutes": 5,
          "seq": 10,
          "time": 212,
        },
      ],
    }
  `)
})

it('drops child, concealed and inherited work before reading and isolates inaccessible histories', async () => {
  const list = ['hidden', 'child', 'side', 'old', 'failed', 'visible']
  const readEvents = vi.fn(async () => [])
  const observeSession = vi.fn(async (id: string) => {
    if (id === 'failed') throw Error('missing')
    return { inheritedEventCount: 20, cursor: 28, data: { readEvents }, [Symbol.dispose]() {} }
  })
  const ctx = {
    sessionQuery: {
      listSessions: () => list.map(id => ({ header: { id, cwd: '/', origin: id === 'child' ? 'subagent' : id === 'side' ? 'side' : undefined }, formatStatus: id === 'old' ? 'migration-required' : 'current' })),
      observeSession,
    },
    remoteAccess: { allows: ({ id }: { id: string }) => id !== 'hidden' },
  } as unknown as Context
  expect(await readWorkReport(ctx, new AbortController().signal)).toEqual({ sessions: [], skipped: 2 })
  expect(observeSession.mock.calls.map(call => call[0])).toEqual(['failed', 'visible'])
  expect(readEvents).toHaveBeenCalledWith(20, 29)
  const controller = new AbortController()
  controller.abort()
  await expect(readWorkReport(ctx, controller.signal)).rejects.toThrow()
})

it('classifies tool-backed results automatically without counting questions, failures or greetings', () => {
  const fold = workAccumulator('inbox', 0)
  let seq = 1
  const append = (type: string, data: unknown) => fold.add({ type, time: seq, seq: seq++, data, surfaceOp: 'append' })
  const run = (prompt: string, answer: string, tool?: string, isError = false) => {
    append('turn/start', {})
    append('user/message', { source: { kind: 'user' }, content: [{ type: 'text', text: prompt }] })
    if (tool) {
      append('tool/call', { callId: 'r', name: tool })
      append('tool/result', { message: { toolCallId: 'r', isError } })
    }
    append('assistant/message', { message: { content: [{ type: 'text', text: answer }] } })
    append('turn/end', { reason: { kind: 'completed' } })
  }
  run('你好', '你好！')
  run('写一份文案', '请提供具体需求。')
  run('整理资料', '抱歉，我无法访问文件。')
  run('处理一下', '操作失败', 'shell', true)
  run('调研工具', '好的，我来查一下。')
  run('部署一下', '部署失败，请稍后重试。', 'shell')
  run('写一份报告', '任务还没完成，缺少数据。')
  run('整理下', '我先列几个步骤。', 'timeline_tasks')
  run('继续', '已导出汇总结果。', 'spreadsheet')
  run('修复这个函数', '已修复并验证。', 'apply_patch')
  run('写一篇周报', '工作内容和进展。'.repeat(100))
  expect(fold.result().messages).toHaveLength(11)
  const tasks = fold.result().tasks
  expect(tasks.map(task => task.category)).toEqual(['data', 'code', 'writing'])
  expect(tasks.every(task => task.estimatedMinutes > 0 && task.estimatedMinutes < 100)).toBe(true)
  expect(JSON.stringify(tasks)).not.toContain('工作内容')
})
