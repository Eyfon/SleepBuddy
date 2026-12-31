/** Local, extractive receipt. No extra model call or persisted summary. */
import { extractMarkdownPlainText } from '@deepseek-ai/dsh-client-ui-primitives/client'

export interface SleepFile { path: string; line?: number }
interface Candidate extends SleepFile { label: string; section: string; image: boolean }
interface Task { id: string; title: string; parent: string | null; status: string; updatedAt: number }

const delivery = /交付|成果|产出|附件|下载|成品|输出文件|deliverables?|outputs?|attachments?|downloads?/iu
const reference = /参考|来源|引用|输入文件|示例|相关代码|sources?|references?|inputs?|examples?/iu
const preview = /预览|缩略图|截图示意|preview|thumbnail/iu
const caution = /未能|未完成|尚未|暂未|还未|无法|未通过|未验证|仍需|有待|待确认|待审批|受阻|失败(?!率)/iu
const cautionEnglish = /\b(?:blocked|pending|could not|unable to|not yet|failed|unverified)\b/iu
const planned = /^(?:我(?:将|会|准备|打算)|接下来|下一步|如需|如果|建议你|请|待办|计划|稍后|I(?:'ll| will| plan)|next steps?|please|if you)/iu
const finding = /完成|编制|整理|实现|修复|解决|生成|输出|撰写|新增|更新|优化|分析|调研|比对|对比|覆盖|验证|检查|核对|通过|导出|交付|统计|测试|共\s*\d|已[\p{Script=Han}]/iu
const findingEnglish = /\b(?:built|completed|created|delivered|fixed|implemented|added|updated)\b/iu
const otherFindings = /\b(?:verified|passed|tested|analyzed|wrote|generated|compared|reviewed)\b/iu

/** Keep only current-run, finished leaf tasks. The timeline plugin is optional. */
export function finishedTasks(snapshot: unknown, start: number, end: number): string[] {
  if (!snapshot || typeof snapshot !== 'object' || !('trees' in snapshot) || !Array.isArray(snapshot.trees)
    || !('activeTreeId' in snapshot)) return []
  const tree = snapshot.trees.find(item => item?.id === snapshot.activeTreeId)
  if (!Array.isArray(tree?.tasks)) return []
  const tasks: Task[] = tree.tasks.filter((task: Partial<Task> | null) =>
    task && typeof task.title === 'string' && typeof task.id === 'string' && task.status !== 'retired')
  const parents = new Set(tasks.map(task => task.parent))
  return tasks.filter(task => task.status === 'done' && !parents.has(task.id)
    && task.updatedAt >= start && task.updatedAt <= end).map(task => task.title.trim()).filter(Boolean)
}

function attachments(candidates: Candidate[]): SleepFile[] {
  const results = new Map<string, SleepFile>()
  const valid = candidates.filter((file) => {
    if (reference.test(file.section) && !delivery.test(file.section)) return false
    if (file.line !== undefined && !delivery.test(file.section)) return false
    return !/^(?:参考|来源|引用|source|reference)\s*\d*$/iu.test(file.label)
  })
  const specific = valid.some(file => delivery.test(file.section) && !file.image)
  for (const file of valid) {
    if (specific && !delivery.test(file.section)) continue
    if (file.image && preview.test(file.label + ' ' + file.path.split(/[\\/]/u).at(-1)) && valid.length > 1) continue
    const path = file.path.replace(/\\/gu, '/').replace(/^(?:\.\/)+/u, '')
    const key = /^[a-z]:\//iu.test(path) ? path.toLowerCase() : path
    if (!results.has(key)) results.set(key, file.line === undefined ? { path: file.path } : { path: file.path, line: file.line })
  }
  return [...results.values()]
}

/** Prefer a whole clause over cutting off a long sentence in the middle of a word or number. */
function concise(value: string): string {
  const text = value.replace(/^(?:好的[，,。!！ ]*|(?:工作小结|工作摘要|完成情况|本次成果|总结|结论|summary|results?)\s*[:：]\s*)/iu, '')
    .replace(/^已完成(?:了)?\s*(?=《)/u, '').replace(/\s+/gu, ' ').trim()
  const short = text.split(/(?:，(?:包括|包含|涵盖|具体包括|主要包括)|[,;] (?:including|consisting of))|[。！？](?=.)/iu)[0] ?? ''
  const limit = /\p{Script=Han}/u.test(short) ? 54 : 104
  if (short.length <= limit) return short
  const prefix = Array.from(short).slice(0, limit).join('')
  const boundary = Math.max(prefix.lastIndexOf('，'), prefix.lastIndexOf('；'), prefix.lastIndexOf(', '))
  return boundary >= limit / 2 ? prefix.slice(0, boundary) : prefix.trimEnd() + '…'
}

function limitation(line: string): boolean {
  // "Fixed a failed upload" and "0 failed" describe a result, not outstanding work.
  const unresolved = line.replace(/(?:0\s*(?:项|个|次)?失败|无失败|0 failed|(?:修复|解决)(?:了)?[^。；，,]{0,24}失败|\bfixed (?:a |the )?failed\b)/giu, '')
  return caution.test(unresolved) || cautionEnglish.test(unresolved)
}

function facts(prose: string, tasks: string[]) {
  const lines = prose.split(/\n+|(?<=[。！？；])|(?<=[.!?;])\s+/u)
    .map(line => line.replace(/^\s*(?:\d+[.)、]\s*|[✅✔✓•·]\s*)/u, '').trim())
    .filter(line => line.length > 2 && !planned.test(line) && !/[:：]$/u.test(line)
      && !/^(?:https?:\/\/|[a-z]:[\\/]|[./\\]{1,3}[\w.-]+[\\/]|[!\[]|(?:交付文件|附件|文件清单|下载|deliverables?)\s*[:：])/iu.test(line))
  const limitationLine = lines.find(limitation)
  const warning = limitationLine ? concise(limitationLine) : ''
  // One row per recorded task, including distinct tasks with identical titles.
  // Only free-form reply highlights have a length budget.
  if (tasks.length) return { items: tasks, warning, taskCount: tasks.length }
  const main = lines.filter(line => !limitation(line)
    && !/^(?:已完成|任务完成了?|完成了?|搞定了?|done|completed|交付文件|参考资料|工作小结|deliverables|references)[。.!！]?$/iu.test(line))
  const outcomes = main.filter(line => finding.test(line) || findingEnglish.test(line) || otherFindings.test(line))
  const items = outcomes.length ? outcomes : main.slice(0, 1)
  const unique = new Map<string, string>()
  for (const value of items) {
    const line = concise(value)
    const key = line.replace(/[\s。.!！]/gu, '').replace(/^(?:我)?已/u, '')
    if (key && !unique.has(key)) unique.set(key, line)
    if (unique.size >= (warning ? 2 : 3)) break
  }
  return { items: [...unique.values()], warning, taskCount: 0 }
}

export function summarizeSleep(reply: string, tasks: string[]) {
  const candidates: Candidate[] = []
  const prose = extractMarkdownPlainText(reply, { mode: 'prose', onLocalFile: file => candidates.push(file) })
  return { ...facts(prose, tasks), files: attachments(candidates) }
}
