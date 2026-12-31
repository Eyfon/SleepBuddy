/** On-demand SleepBuddy report. Reads never attach an Agent or mutate a Session. */
import { scheduler } from 'node:timers/promises'
import type { Context } from '@deepseek-ai/cordis'
import { SessionLogOffset, type SessionId } from '@deepseek-ai/dsh-session'
import { z } from 'zod'
import type { WorkDelivery, WorkReportValue, WorkSession } from './types.ts'

const goalEvent = z.object({
  operation: z.string(),
  goal: z.object({ id: z.string(), objective: z.string(), sleep: z.object({ minutes: z.number() }).optional() }).optional(),
})
const source = z.object({ kind: z.string(), goalId: z.string().optional() })
const messageEvent = z.object({ source, content: z.array(z.unknown()) })
const textBlock = z.object({ type: z.literal('text'), text: z.string() })
const endEvent = z.object({ reason: z.object({ kind: z.string() }) })
const reportWindow = 32 * 86_400_000

interface ReportEvent {
  readonly seq: number
  readonly time: number
  readonly type: string
  readonly surfaceOp?: unknown
  readonly data: unknown
}

const replyEvent = z.object({
  interrupted: z.boolean().optional(),
  message: z.object({ content: z.array(z.unknown()) }),
})
const callEvent = z.object({ callId: z.string(), name: z.string() })
const resultEvent = z.object({ message: z.object({ toolCallId: z.string(), isError: z.boolean().optional() }) })

function textOf(content: readonly unknown[]): string {
  return content.flatMap((block) => {
    const part = textBlock.safeParse(block)
    return part.success ? [part.data.text] : []
  }).join(' ').trim()
}

function activity() {
  return { reply: '', tools: 0, lastFailed: false, hints: new Set<string>() }
}

type Activity = ReturnType<typeof activity>

/** Use the request first and observable results second. Never count a model step as a task. */
function category(request: string, work: Activity): WorkDelivery['category'] {
  const classify = (text: string): WorkDelivery['category'] => {
    if (/调研|检索|搜集|搜[索寻]|查找|竞品|对比|研究|文献|research|compare|search\b/iu.test(text)) return 'research'
    if (/清洗|图表|表格|报表|数据分析|数据处理|excel|csv\b|sql\b|spreadsheet|dataset/iu.test(text)) return 'data'
    if (/代码|编程|修复|开发|重构|调试|实现|部署|编译|插件|界面|前端|后端|函数|接口|测试|脚本|bug\b|code\b|debug|fix\b|refactor|implement|python|javascript|typescript/iu.test(text)) return 'code'
    if (/撰写|整理|翻译|润色|文档|总结|周报|报告|文案|写|邮件|纪要|摘要|方案|文章|论文|draft|write|translate|summari[sz]e|document/iu.test(text)) return 'writing'
    if (/数据|统计|分析|analytics/iu.test(text)) return 'data'
    return 'other'
  }
  const task = classify(request.slice(0, 512))
  if (task !== 'other') return task
  const hints = [...work.hints].join(' ')
  if (/spreadsheet|excel|csv|sql/iu.test(hints)) return 'data'
  if (/web.search|web.fetch|browse|research/iu.test(hints)) return 'research'
  if (/patch|edit.file|file.edit|shell|terminal|run.command/iu.test(hints)) return 'code'
  if (/document|word|markdown/iu.test(hints)) return 'writing'
  return classify(work.reply.slice(0, 512))
}

const unsuccessful = new RegExp(
  String.raw`^(?:很抱歉|抱歉|对不起)?[，,。！!\s]*(?:我|任务|这[个项]任务|本次任务|当前任务|操作|执行|处理|生成|导出|部署|上传|下载)?`
  + String.raw`(?:仍然|暂时|目前|现在)?(?:未完成|没有完成|还没(?:有)?完成|尚未完成|只完成了部分|失败|被中断|已中断|已取消|未成功)`, 'iu',
)
const unsuccessfulEn = /^(?:task |operation )?(?:failed|incomplete|cancelled|not completed)\b/iu
const waiting = new RegExp(
  String.raw`^(?:(?:好的?|收到|可以)[，,。！! ]*)?`
  + String.raw`(?:我(?:会先|将先|这就|马上|来|先)|正在|稍等|请稍等|请稍候|我需要先|i(?:'ll| will| am going to) )`, 'iu',
)
const unable = new RegExp(
  String.raw`^(?:抱歉[，,。！! ]*|很遗憾[，, ]*)?(?:我)?(?:暂时|目前|现在|仍然)?(?:无法|不能|没能|还没能|未能)`
  + String.raw`(?:完成|访问|执行|继续|读取|提供|处理|打开|连接|帮|获取|创建|生成|操作)`, 'iu',
)
const unableEn = /^(?:sorry[, ]+)?i (?:cannot|can't|couldn't|am unable to)\b/iu
const needsInput = new RegExp(
  String.raw`(?:请(?:你)?(?:先)?(?:提供|确认|补充|上传|选择|授权|告诉我)|需要你(?:先)?(?:确认|提供|补充|上传|授权)`
  + String.raw`|是否继续[？?]|请问|could you (?:provide|confirm)|please (?:provide|upload|confirm))`, 'iu',
)

function isDelivered(work: Activity, prompt: string): boolean {
  if (!work.tools && /^(?:你好|哈[喽啰]|早上好|谢谢你?|辛苦了|好的?|收到|再见|在吗|hi|hello|thanks?)[。！!，,?？~～\s]*$/iu.test(prompt.trim())) return false
  const reply = work.reply
  if (!reply) return false
  const lead = reply.replace(/^[#>*\s]+/u, '')
  if (unsuccessful.test(lead) || unsuccessfulEn.test(lead)) return false
  if (!work.tools && lead.length < 120 && waiting.test(lead)
    && !/已完成|做好了|已[经将把]|如下|结果[：:]|[：:]\s*\n/u.test(lead)) return false
  if (unable.test(reply) || unableEn.test(reply)) return false
  if (reply.length < 200 && needsInput.test(reply)) return false
  if (work.lastFailed && !work.tools && /失败|报错|未完成|无法|error|failed/iu.test(reply)) return false
  return true
}

/** Minute estimates use bounded evidence from delivered output, never elapsed or scheduled sleep time. */
function delivery(seq: number, time: number, prompt: string, work: Activity): WorkDelivery {
  const kind = category(prompt, work)
  const reference = { code: 45, research: 35, writing: 25, data: 20, other: 8 }[kind]
  const size = Math.min(work.reply.length, 6000)
  const effort = Math.min(1.6, 0.16 + size / 2400 + Math.min(10, work.tools) * 0.1)
  const checking = Math.ceil(size / 900) + 1
  const casual = !work.tools && kind === 'other' && size < 80
  const estimatedMinutes = casual ? 0 : Math.max(1, Math.round(reference * effort) - checking)
  return { seq, time, category: kind, estimatedMinutes }
}

/**
 * One sequential fold per conversation, retaining only the requested window.
 * @param id - Conversation id used to count distinct active sessions.
 * @param since - Oldest time included in the rolling Host window.
 * @returns An accumulator for ordered, non-inherited event batches.
 */
export function workAccumulator(id: string, since: number) {
  const messages: number[] = [], starts: number[] = [], tasks: WorkDelivery[] = []
  const intervals: { start: number; end: number }[] = []
  let prompt: string | undefined
  let turn = activity()
  let ongoing = activity()
  const calls = new Map<string, string>()
  let goalId: string | undefined
  let sleepId: string | undefined
  let activeSince: number | undefined
  let inGoal = false
  let inTurn = false
  function closeInterval(time: number): void {
    if (activeSince !== undefined && time > activeSince && time >= since) intervals.push({ start: Math.max(since, activeSince), end: time })
    activeSince = undefined
  }
  function add(event: ReportEvent): void {
    const { seq, time, data } = event
    switch (event.type) {
      case 'turn/start':
        prompt = undefined
        turn = activity()
        calls.clear()
        inTurn = true
        inGoal = false
        activeSince = undefined
        break
      case 'user/message': {
        if (event.surfaceOp !== 'append') break
        const parsed = messageEvent.safeParse(data)
        if (!parsed.success) break
        const { source: origin, content } = parsed.data
        if (origin.kind === 'goal') {
          inGoal = true
          if (sleepId && origin.goalId === sleepId) activeSince ??= time
        } else if (origin.kind === 'user') {
          if (time >= since) messages.push(time)
          prompt ??= textOf(content)
        }
        break
      }
      case 'tool/call': {
        const call = callEvent.safeParse(data).data
        if (call) calls.set(call.callId, call.name)
        break
      }
      case 'tool/result': {
        const result = resultEvent.safeParse(data).data?.message
        if (!result) break
        const name = calls.get(result.toolCallId)
        calls.delete(result.toolCallId)
        if (!name || /^(?:update_goal|update_plan|todo_write|ask_user|timeline_tree|timeline_tasks)$/u.test(name)) break
        const work = inGoal ? ongoing : turn
        work.lastFailed = result.isError === true
        if (!work.lastFailed) { work.tools++; work.hints.add(name) }
        break
      }
      case 'assistant/message': {
        const reply = replyEvent.safeParse(data).data
        if (!inTurn || !reply || reply.interrupted) break
        const text = textOf(reply.message.content)
        const work = inGoal ? ongoing : turn
        if (text || !inGoal) work.reply = text
        break
      }
      case 'turn/end':
        closeInterval(time)
        if (!inGoal && prompt !== undefined && isDelivered(turn, prompt) && time >= since && endEvent.safeParse(data).data?.reason.kind === 'completed') {
          tasks.push(delivery(seq, time, prompt, turn))
        }
        inTurn = false
        prompt = undefined
        break
      case 'goal/change': {
        // Optional goal plug-in events have no dependency on this API package.
        const change = goalEvent.safeParse(data).data
        if (!change) break
        const { goal, operation } = change
        if (operation === 'create' && goal) {
          if (inTurn) inGoal = true
          ongoing = activity()
          goalId = goal.id
          sleepId = goal.sleep ? goal.id : undefined
          if (time >= since && !inTurn) messages.push(time)
          if (time >= since && goal.sleep) starts.push(time)
        }
        if (operation === 'pause' || operation === 'block' || operation === 'complete' || operation === 'clear') closeInterval(time)
        if (operation === 'complete' && goal && goal.id === goalId && time >= since) tasks.push(delivery(seq, time, goal.objective, ongoing))
        if (operation === 'complete' || operation === 'clear') { goalId = undefined; sleepId = undefined }
        break
      }
    }
  }
  const result = (): WorkSession => ({ id, messages, starts, tasks, intervals })
  return { add, result }
}

interface WorkCacheEntry {
  readonly at: number
  readonly revision: string | undefined
  readonly persistence: symbol | undefined
  readonly cursor: number
  readonly live: WeakRef<object> | undefined
  readonly value: WorkSession
}

/** The controller owns these bounded, revision-checked summaries until disposal. */
export type WorkReportCache = Map<SessionId, WorkCacheEntry>

/**
 * Limit reads to authorized root conversations and process long logs in cancellable batches.
 * @param ctx - Session controller context, including the calling peer's access policy.
 * @param signal - Remote cancellation.
 * @param cache - Optional per-controller summary cache.
 * @returns Recent activity together with the number of unreadable conversations.
 */
export async function readWorkReport(ctx: Context, signal: AbortSignal, cache?: WorkReportCache): Promise<WorkReportValue> {
  const since = Date.now() - reportWindow
  const records = await ctx.sessionQuery.listSessions(signal)
  const sessions: WorkSession[] = []
  let skipped = 0
  const allowed = (id: SessionId) => ctx.remoteAccess.allows({ kind: 'session', id })
  let yieldAt = performance.now() + 16
  for (const { header, formatStatus } of records) {
    signal.throwIfAborted()
    const { id, origin } = header
    if (origin === 'subagent' || origin === 'side' || header.cwd === undefined || !allowed(id)) continue
    if (formatStatus === 'migration-required') { skipped++; continue }
    try {
      const previous = cache?.get(id)
      const persistence = cache ? ctx.get('sessionPersistence') : undefined
      const fresh = previous && since >= previous.at && since - previous.at < 86_400_000
      if (fresh && previous.revision !== undefined && persistence
        && persistence.identity === previous.persistence && !ctx.sessions.get(id)) {
        const record = await persistence.stat(id, { signal })
        if (record?.revision === previous.revision && !ctx.sessions.get(id) && allowed(id)) {
          const { messages, tasks, starts, intervals } = previous.value
          if (messages.length || tasks.length || starts.length || intervals.length) sessions.push(previous.value)
          continue
        }
      }
      using view = await ctx.sessionQuery.observeSession(id, { projectionMode: 'none', signal })
      const live = view.source === 'live' ? ctx.sessions.get(id) : undefined
      if (fresh && live && previous.live?.deref() === live && previous.cursor === view.cursor && allowed(id)) {
        const { messages, tasks, starts, intervals } = previous.value
        if (messages.length || tasks.length || starts.length || intervals.length) sessions.push(previous.value)
        continue
      }
      const accum = workAccumulator(id, since)
      for (let offset: number = view.inheritedEventCount; offset <= view.cursor; offset += 256) {
        signal.throwIfAborted()
        const events = await view.data.readEvents(SessionLogOffset(offset), SessionLogOffset(Math.min(view.cursor + 1, offset + 256)))
        for (const event of events) accum.add(event)
        if (performance.now() >= yieldAt) { await scheduler.yield(); yieldAt = performance.now() + 16 }
      }
      const item = accum.result()
      if (cache && allowed(id)) {
        if (cache.size >= 2048) {
          const oldest = cache.keys().next()
          if (!oldest.done) cache.delete(oldest.value)
        }
        cache.set(id, { at: since, value: item, cursor: view.cursor, revision: view.revision,
          persistence: persistence?.identity, live: live ? new WeakRef(live) : undefined })
      }
      if ((item.messages.length || item.tasks.length || item.starts.length || item.intervals.length) && allowed(id)) sessions.push(item)
    } catch {
      signal.throwIfAborted()
      skipped++
    }
  }
  signal.throwIfAborted()
  return { sessions: sessions.filter(row => allowed(row.id as SessionId)), skipped }
}
