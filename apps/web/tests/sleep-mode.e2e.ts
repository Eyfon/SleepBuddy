/** Real browser, Host and round driver. Only model output is scripted. */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { it, expect } from 'vitest'
import type {} from '@deepseek-ai/dsh-goal'
import { launchWebScaffold, watchConsole, webSnapshotMode } from './scaffold.ts'
import { connectFreshWorkspaceZh, newEnglishPage } from './support.ts'

it.skipIf(webSnapshotMode() === 'record')('runs SleepBuddy from the plain composer and controls the timed goal', async () => {
  const scaffold = await launchWebScaffold({ profile: { packages: [], bundles: ['@deepseek-ai/dsh-timeline'] } })
  const calls: string[] = []
  let finishRound: (() => void) | undefined
  let finalize = false
  const finalReply = [
    '已完成广州发展规划研究，并整理了**验收结果**。',
    '![封面预览](./cover.png)',
    '### 交付文件',
    '- [Word 版（可编辑）](</E:/项目/调研 报告.docx>)\n- [PDF 版](<//E:/项目/报告.pdf>)',
    // Keep a complete link beyond the old 640-character summary limit.
    '调研记录。'.repeat(132),
    '[交付说明](</E:/项目/交付说明.md>)',
    '[数据表](</E:/项目/规划指标.xlsx>)',
    '[附图](</E:/项目/发展规划图.png>)',
  ].join('\n\n')
  scaffold.ctx.on('llm/stream', async function* (options, next) {
    const request = options.messages.flatMap(m => m.content)
      .filter(part => part.type === 'text').map(part => part.text).join('\n')
    if (!request.includes('SleepBuddy work budget:')) {
      yield* next()
      return
    }
    calls.push(request)
    if (calls.length === 1 || finalize) {
      const text = finalize ? finalReply : '已列出调研范围，下一轮将核对来源。'
      finalize = false
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'finish', reason: { kind: 'stop' } }
      return
    }
    const signal = options.signal
    if (!signal) throw new Error('The timed task must be cancellable')
    await new Promise<void>((resolve) => {
      finishRound = resolve
      if (signal.aborted) resolve()
      else signal.addEventListener('abort', () => resolve(), { once: true })
    })
    if (!signal.aborted) yield { type: 'finish', reason: { kind: 'stop' } }
  })
  try {
    const browser = await chromium.launch({
      ...(process.env.SB_CHROME ? { executablePath: process.env.SB_CHROME } : {}),
      ignoreDefaultArgs: ['--hide-scrollbars'],
    })
    try {
      const page = await newEnglishPage(browser)
      const watched = watchConsole(page)
      page.setDefaultTimeout(10_000)
      const capture = async (name: string) => {
        if (process.env.SB_ARTIFACTS) await page.screenshot({ animations: 'disabled', path: process.env.SB_ARTIFACTS + '/sleep-' + name + '.png' })
      }
      try {
        await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load', timeout: 45_000 })
        await connectFreshWorkspaceZh(page, scaffold.workspaceCwd)
        await writeFile(join(scaffold.workspaceCwd, 'workspace', 'cover.png'), Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
          'base64',
        ))
        await page.setViewportSize({ width: 1280, height: 860 })
        const input = page.locator('[data-composer-input]').first()
        const trigger = page.locator('[data-sleep-toggle]')
        const menu = page.getByRole('menu', { name: '大睡模式' })
        const dialog = page.getByRole('group', { name: '大睡模式' })
        const card = page.locator('[data-sleep-picker]')
        const checkPlacement = async (source: typeof trigger) => {
          await expect.poll(async () => {
            const a = await source.boundingBox()
            const p = await card.boundingBox()
            const v = page.viewportSize()!
            return !!a && !!p && p.x >= 10 && p.x + p.width <= v.width - 10
              && p.y >= 8 && p.y + p.height < v.height
              && Math.abs(a.y - p.y - p.height - 8) < 1.5
              && p.x <= a.x + a.width / 2 && p.x + p.width > a.x + a.width / 2
          }).toBe(true)
        }
        expect(await input.getAttribute('data-placeholder')).toBe('把任务交给我，你去睡大觉吧')
        await capture('entry')
        await trigger.click()
        await menu.waitFor()
        await checkPlacement(trigger)
        expect(await menu.getByRole('menuitemradio').count()).toBe(8)
        expect(await page.getByRole('dialog').count()).toBe(0)
        for (const [minutes, name] of [[240, '睡个好觉'], [480, '深度睡眠'], [720, '昏睡'], [1440, '冬眠']] as const) {
          expect(await menu.locator('[data-sleep-minutes="' + minutes + '"]').textContent()).toContain(name)
        }
        await menu.locator('[data-sleep-minutes="480"]').hover()
        await capture('menu-open')
        if (process.env.SB_ARTIFACTS) {
          const anchor = (await trigger.boundingBox())!
          await page.screenshot({ path: process.env.SB_ARTIFACTS + '/sleep-menu-preview.png',
            clip: { x: Math.floor(anchor.x) - 165, y: Math.floor(anchor.y) - 390, width: 370, height: 450 } })
        }
        await page.keyboard.press('Escape')
        await card.waitFor({ state: 'detached' })
        await trigger.click()
        await page.mouse.click(1100, 225)
        await card.waitFor({ state: 'detached' })
        await trigger.click()
        await menu.getByRole('menuitem', { name: '自定义' }).click()
        await dialog.waitFor()
        const slider = dialog.getByRole('slider', { name: '总工作时长' })
        const plus = dialog.getByRole('button', { name: '增加 15 分钟' })
        const minus = dialog.getByRole('button', { name: '减少 15 分钟' })
        await checkPlacement(trigger)
        expect(await slider.inputValue()).toBe('15')
        await slider.press('End')
        expect(await slider.inputValue()).toBe('1440')
        expect(await plus.isDisabled()).toBe(true)
        await slider.press('Home')
        expect(await slider.inputValue()).toBe('15')
        expect(await minus.isDisabled()).toBe(true)
        await plus.click()
        expect(await slider.inputValue()).toBe('30')
        await plus.hover()
        await page.mouse.down()
        try {
          await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThanOrEqual(75)
          await page.mouse.move(950, 150)
        } finally { await page.mouse.up() }
        const released = await slider.inputValue()
        await minus.hover()
        expect(await slider.inputValue()).toBe(released)
        await page.mouse.down()
        try {
          await expect.poll(() => slider.inputValue()).toBe('15')
        } finally { await page.mouse.up() }
        expect(await minus.isDisabled()).toBe(true)
        await plus.click()
        expect(await slider.inputValue()).toBe('30')
        const bounds = (await slider.boundingBox())!
        await page.mouse.move(bounds.x + 9, bounds.y + bounds.height / 2)
        await page.mouse.down()
        await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, { steps: 6 })
        await page.mouse.up()
        expect(Number(await slider.inputValue())).toBeGreaterThanOrEqual(705)
        expect(Number(await slider.inputValue())).toBeLessThanOrEqual(735)
        expect(Number(await slider.inputValue()) % 15).toBe(0)
        const dragged = Number(await slider.inputValue())
        await slider.press('ArrowLeft')
        expect(Number(await slider.inputValue())).toBe(dragged - 15)
        const reading = dialog.locator('[data-sleep-reading]')
        const positions = () => reading.locator(':scope > *').evaluateAll(parts => parts.map((part) => {
          const rect = part.getBoundingClientRect()
          return [rect.x, rect.y, rect.width, rect.height]
        }))
        await slider.fill('585')
        await page.mouse.move(100, 110)
        expect(await reading.textContent()).toBe('09小时45分钟')
        const before = await positions()
        expect(before).toHaveLength(4)
        if (process.env.SB_ARTIFACTS) await dialog.screenshot({ path: process.env.SB_ARTIFACTS + '/sleep-before-hour.png' })
        await plus.click()
        expect(await reading.textContent()).toBe('10小时00分钟')
        expect(await positions()).toEqual(before)
        await page.mouse.move(100, 110)
        if (process.env.SB_ARTIFACTS) await dialog.screenshot({ path: process.env.SB_ARTIFACTS + '/sleep-whole-hour.png' })
        await plus.click()
        expect(await reading.textContent()).toBe('10小时15分钟')
        expect(await positions()).toEqual(before)
        expect(await slider.getAttribute('aria-valuetext')).toBe('10小时15分钟')
        await page.mouse.move(100, 110)
        await capture('picker')
        if (process.env.SB_ARTIFACTS) await dialog.screenshot({ path: process.env.SB_ARTIFACTS + '/sleep-picker-card.png' })
        await dialog.getByRole('button', { name: '开启大睡模式' }).click()
        expect(await trigger.textContent()).toContain('10小时15分钟')
        await trigger.click()
        await menu.getByRole('menuitem', { name: '关闭模式' }).click()
        expect(await trigger.getAttribute('aria-pressed')).toBe('false')
        const task = '帮我做一个 AI 产品调研'
        await input.fill(task)
        await trigger.click()
        await menu.getByRole('menuitem', { name: '自定义' }).click()
        expect(await slider.inputValue()).toBe('15')
        if (process.env.SB_ARTIFACTS) await dialog.screenshot({ path: process.env.SB_ARTIFACTS + '/sleep-default.png' })
        await dialog.getByRole('button', { name: '开启大睡模式' }).click()
        await card.waitFor({ state: 'detached' })
        expect(await trigger.getAttribute('aria-pressed')).toBe('true')
        await input.press('Enter')
        const progress = page.locator('[data-sleep-progress]')
        await progress.waitFor()
        const agent = scaffold.ctx.agents.list().find(a => scaffold.ctx.goals.get(a)?.objective === task)!
        const goal = () => scaffold.ctx.goals.get(agent)
        expect(goal()?.sleep?.minutes).toBe(15)
        expect(goal()?.maxGoalRounds).toBe(512)
        expect(await progress.textContent()).toContain(task)
        expect(await progress.textContent()).not.toContain('--sleep=')
        expect(await page.locator('[data-command-input]').first().textContent()).toBe(task)
        expect(await input.textContent()).not.toContain(task)
        await expect.poll(() => calls.length, { timeout: 10_000 }).toBe(2)
        expect(calls[0]).toContain('15 min total')
        expect(calls[0]).not.toContain('--sleep=15')
        if (process.env.SB_ARTIFACTS) await progress.screenshot({ path: process.env.SB_ARTIFACTS + '/sleep-15min.png' })
        expect(calls[1]).toContain('Re-evaluate')
        await progress.getByRole('button', { name: '暂停' }).click()
        await progress.getByRole('button', { name: '继续' }).waitFor()
        expect(goal()?.phase).toBe('paused')
        await progress.getByRole('button', { name: '调整时长' }).click()
        const adjustMenu = page.getByRole('menu', { name: '调整时长' })
        const adjust = page.getByRole('group', { name: '调整时长' })
        await checkPlacement(progress.locator('[data-sleep-resize]'))
        await adjustMenu.getByRole('menuitem', { name: '自定义' }).click()
        const adjustSlider = adjust.getByRole('slider', { name: '总工作时长' })
        expect(await adjustSlider.inputValue()).toBe('15')
        await adjustSlider.fill('120')
        await adjustSlider.press('ArrowRight')
        expect(await adjustSlider.getAttribute('aria-valuetext')).toBe('2小时15分钟')
        await adjust.getByRole('button', { name: '保存' }).click()
        await adjust.waitFor({ state: 'hidden' })
        expect(goal()?.sleep?.minutes).toBe(135)
        expect(goal()?.maxGoalRounds).toBe(512)
        await progress.getByRole('button', { name: '继续' }).click()
        await progress.getByRole('button', { name: '暂停' }).waitFor()
        expect(goal()?.phase).toBe('active')
        await expect.poll(() => calls.length, { timeout: 10_000 }).toBe(3)
        expect(calls[2]).toContain('135 min total')
        await page.mouse.move(200, 100)
        await capture('active')
        await progress.locator('[data-sleep-rounds]').hover()
        const tip = page.getByRole('tooltip').filter({ hasText: '最多 512 轮' })
        await tip.waitFor()
        await capture('round-tip')
        await page.mouse.move(200, 100)
        await tip.waitFor({ state: 'hidden' })
        if (process.env.SB_ARTIFACTS) {
          await page.screenshot({ path: process.env.SB_ARTIFACTS + '/sleep-bar.png', clip: { x: 390, y: 600, width: 770, height: 260 } })
        }
        await page.emulateMedia({ colorScheme: 'dark' })
        await page.setViewportSize({ width: 390, height: 760 })
        await page.locator('[data-sidebar-collapsed="true"]').waitFor()
        await capture('narrow')
        await progress.getByRole('button', { name: '调整时长' }).click()
        await adjustMenu.waitFor()
        await checkPlacement(progress.locator('[data-sleep-resize]'))
        await capture('narrow-menu')
        await adjustMenu.getByRole('menuitem', { name: '自定义' }).click()
        await adjust.waitFor()
        await checkPlacement(progress.locator('[data-sleep-resize]'))
        expect(await adjustSlider.inputValue()).toBe('135')
        await capture('narrow-dialog')
        if (process.env.SB_ARTIFACTS) await adjust.screenshot({ path: process.env.SB_ARTIFACTS + '/sleep-slider-dark.png' })
        await page.keyboard.press('Escape')
        await adjustMenu.waitFor()
        await page.keyboard.press('Escape')
        await card.waitFor({ state: 'detached' })
        await progress.getByRole('button', { name: '结束' }).click()
        await progress.waitFor({ state: 'hidden' })
        expect(goal()).toBeUndefined()
        const stopped = page.locator('[data-sleep-result="stopped"]')
        await stopped.waitFor()
        await capture('stopped')
        await stopped.getByRole('button', { name: '关闭本次小结' }).click()
        await expect.poll(() => agent.status).toBe('idle')
        expect(await trigger.getAttribute('aria-pressed')).toBe('false')
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await trigger.click()
        await menu.waitFor()
        await checkPlacement(trigger)
        expect(await card.evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0)
        await trigger.click()
        await card.waitFor({ state: 'detached' })
        await page.setViewportSize({ width: 1280, height: 860 })
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' })
        const previous = calls.length
        finalize = true
        await input.fill('帮我做一份广州发展规划')
        await trigger.click()
        await menu.getByRole('menuitemradio', { name: /打个盹/ }).click()
        await card.waitFor({ state: 'detached' })
        await input.press('Enter')
        await expect.poll(() => calls.length, { timeout: 12_000 }).toBeGreaterThanOrEqual(previous + 2)
        let checklistCall = 0
        const checklist = async (name: string, args: object) => {
          const batch = await scaffold.ctx.tools.execute({
            agent, signal: new AbortController().signal,
            calls: [{ type: 'tool-call', id: ToolCallId('test-' + name + '-' + ++checklistCall), name, arguments: JSON.stringify(args) }],
          })
          expect(batch.results[0]?.result.isError).not.toBe(true)
        }
        const titles = [
          '明确交付定位与验收标准', '收集并核验广州发展基线数据', '撰写规划正文与行动清单',
          '设计数据图表与版式', '生成 Word 与 PDF 成品', '验收成品并修订',
        ] as const
        const steps = titles.map((title, i) => ({ id: 'step-' + i, title }))
        await checklist('timeline_tree', { action: 'start', title: '广州发展规划编制' })
        await checklist('timeline_tasks', { tasks: steps.map((step, i) => i ? step : { ...step, status: 'active' }) })
        const seat = page.locator('[data-composer-seat]').filter({ has: progress })
        const liveAction = progress.getByRole('button', { name: '任务清单' })
        const liveDetail = page.getByText(titles[0], { exact: true }).first()
        await liveAction.waitFor()
        await seat.locator('.timeline-dock-bar').waitFor({ state: 'attached' })
        const checkOneBar = async () => {
          expect(await seat.getByRole('progressbar').count()).toBe(1)
          expect(await seat.locator('.timeline-dock:visible').count()).toBe(0)
          expect(await liveAction.isVisible()).toBe(true)
          expect(await progress.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        }
        await checkOneBar()
        await capture('single-active')
        if (await liveDetail.isVisible()) await liveAction.click()
        await liveDetail.waitFor({ state: 'hidden' })
        await liveAction.click()
        await liveDetail.waitFor()
        await checkOneBar()
        await liveAction.click()
        await liveDetail.waitFor({ state: 'hidden' })
        await expect.poll(async () => (await progress.boundingBox())!.width).toBeGreaterThan(600)
        await page.mouse.move(170, 120)
        await checkOneBar()
        if (process.env.SB_ARTIFACTS) {
          await page.screenshot({
            path: process.env.SB_ARTIFACTS + '/single-timer.png', animations: 'disabled',
            clip: { x: 390, y: 600, width: 770, height: 260 },
          })
        }
        await page.setViewportSize({ width: 390, height: 760 })
        await page.locator('[data-sidebar-collapsed="true"]').waitFor()
        await checkOneBar()
        for (const name of ['任务清单', '调整时长', '暂停', '结束']) {
          const rect = await progress.getByRole('button', { name }).boundingBox()
          expect(rect && rect.x >= 0 && rect.x + rect.width <= 390).toBe(true)
        }
        await capture('single-narrow')
        await page.setViewportSize({ width: 1280, height: 860 })
        await progress.getByRole('button', { name: '暂停' }).click()
        await progress.getByRole('button', { name: '继续' }).waitFor()
        await checkOneBar()
        await progress.getByRole('button', { name: '继续' }).click()
        await expect.poll(() => calls.length, { timeout: 12_000 }).toBeGreaterThanOrEqual(previous + 3)
        await checkOneBar()
        await checklist('timeline_tasks', { tasks: steps.map(step => ({ ...step, status: 'done', note: step.title + '，已复核。' })) })
        const checklistRow = page.locator('.timeline-dock-bar[data-status="done"]')
        await checklistRow.waitFor({ state: 'attached' })
        await checkOneBar()
        scaffold.ctx.goals.complete(agent, goal()!)
        finishRound?.()
        await expect.poll(() => agent.status).toBe('idle')
        const result = page.locator('[data-sleep-result="complete"]')
        const show = result.getByRole('button', { name: '查看成果' })
        await show.waitFor()
        const checklistAction = result.getByRole('button', { name: '任务清单' })
        await checklistAction.waitFor()
        await checklistRow.waitFor({ state: 'hidden' })
        expect(await page.locator('[data-composer-seat]').getByText('已完成', { exact: true }).isVisible()).toBe(false)
        await capture('with-checklist')
        const taskDetail = page.getByText(titles[0], { exact: true }).first()
        const arrow = checklistAction.locator('svg')
        const direction = () => arrow.evaluate((el) => {
          const transform = getComputedStyle(el).transform
          return transform === 'none' ? 1 : new DOMMatrixReadOnly(transform).a
        })
        const checkOpen = async () => {
          await taskDetail.waitFor()
          await expect.poll(direction).toBe(-1)
        }
        const checkClosed = async () => {
          await taskDetail.waitFor({ state: 'hidden' })
          await expect.poll(direction).toBe(1)
        }
        if (await taskDetail.isVisible()) await checklistAction.click()
        await checkClosed()
        expect(await arrow.evaluate(el => parseFloat(getComputedStyle(el).transitionDuration))).toBeGreaterThan(0)
        await checklistAction.click()
        await checkOpen()
        if (process.env.SB_ARTIFACTS) await checklistAction.screenshot({ path: process.env.SB_ARTIFACTS + '/checklist-open.png' })
        await checklistAction.click()
        await checkClosed()
        if (process.env.SB_ARTIFACTS) await checklistAction.screenshot({ path: process.env.SB_ARTIFACTS + '/checklist-closed.png' })
        await page.emulateMedia({ reducedMotion: 'reduce' })
        expect(await arrow.evaluate(el => parseFloat(getComputedStyle(el).transitionDuration))).toBe(0)
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        await expect.poll(async () => (await result.boundingBox())!.width).toBeGreaterThan(600)
        await page.mouse.move(180, 120)
        await capture('finished')
        if (process.env.SB_ARTIFACTS) await page.screenshot({
          animations: 'disabled', path: process.env.SB_ARTIFACTS + '/sleep-recap.png',
          clip: { x: 390, y: 622, width: 770, height: 238 },
        })
        if (process.env.SB_ARTIFACTS) await result.screenshot({ animations: 'disabled', path: process.env.SB_ARTIFACTS + '/sleep-result.png' })
        await show.click()
        const reply = result.locator('[data-sleep-reply]')
        await reply.getByRole('heading', { name: '完成了 6 项任务' }).waitFor()
        const completed = reply.locator('[data-sleep-item]')
        expect(await completed.allTextContents()).toEqual(titles)
        expect(await reply.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true)
        expect(await reply.locator('[data-sleep-files] li').count()).toBe(5)
        expect(await reply.locator('img').count()).toBe(0)
        expect(await reply.innerText()).not.toMatch(/调研记录|已完成广州|封面预览|!\[|\]\(|\*\*|###|\/E:\//)
        for (const [name, path] of [
          ['调研 报告.docx', 'E:/项目/调研 报告.docx'],
          ['报告.pdf', 'E:/项目/报告.pdf'],
          ['交付说明.md', 'E:/项目/交付说明.md'],
        ] as const) {
          expect(await reply.getByRole('button', { name }).getAttribute('title')).toBe(path)
        }
        const taskList = reply.getByRole('list', { name: '完成了 6 项任务' })
        const fileList = reply.getByRole('list', { name: /交付文件/ })
        const visibleRows = (list: typeof taskList) => list.evaluate((el) => {
          const box = el.getBoundingClientRect()
          return Array.from(el.children).flatMap((child, index) => {
            const row = child.getBoundingClientRect()
            if (row.bottom <= box.top + 0.5 || row.top >= box.bottom - 0.5) return []
            return row.top >= box.top - 0.5 && row.bottom <= box.bottom + 0.5 ? [index] : [-1]
          })
        })
        const checkLists = async (size: string) => {
          const first = [0, 1, 2]
          const thumb = (list: typeof taskList) => list.evaluate((el) => {
            const bar = getComputedStyle(el, '::-webkit-scrollbar')
            const grip = getComputedStyle(el, '::-webkit-scrollbar-thumb')
            return {
              color: grip.backgroundColor,
              thickness: parseFloat(bar.width) - parseFloat(grip.borderLeftWidth) - parseFloat(grip.borderRightWidth),
              width: el.clientWidth,
            }
          })
          const shot = async (name: string) => {
            if (process.env.SB_ARTIFACTS) await result.screenshot({
              animations: 'disabled', path: process.env.SB_ARTIFACTS + '/' + name + '-' + size + '.png',
            })
          }
          await page.mouse.move(5, 10)
          expect(await visibleRows(taskList)).toEqual(first)
          expect(await visibleRows(fileList)).toEqual(first)
          expect(await reply.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true)
          // The expanding card can move a file under the pointer. Wait for its fade-out.
          for (const list of [taskList, fileList]) {
            await expect.poll(async () => (await thumb(list)).color).toBe('rgba(0, 0, 0, 0)')
          }
          const tasksIdle = await thumb(taskList)
          const filesIdle = await thumb(fileList)
          expect(tasksIdle.thickness).toBe(3)
          expect(filesIdle.thickness).toBe(3)
          await shot('idle')
          await taskList.hover()
          await expect.poll(async () => (await thumb(taskList)).color).not.toBe(tasksIdle.color)
          expect((await thumb(taskList)).width).toBe(tasksIdle.width)
          expect(await thumb(fileList)).toEqual(filesIdle)
          await shot('hover-tasks')
          await page.mouse.wheel(0, 400)
          await expect.poll(() => visibleRows(taskList)).toEqual([3, 4, 5])
          expect(await visibleRows(fileList)).toEqual(first)
          await fileList.hover()
          await expect.poll(() => thumb(taskList)).toEqual(tasksIdle)
          expect((await thumb(fileList)).color).not.toBe(filesIdle.color)
          expect((await thumb(fileList)).width).toBe(filesIdle.width)
          await shot('hover-files')
          await page.mouse.wheel(0, 400)
          await expect.poll(() => visibleRows(fileList)).toEqual([2, 3, 4])
          expect(await visibleRows(taskList)).toEqual([3, 4, 5])
          expect(await reply.evaluate(el => el.scrollTop)).toBe(0)
          await page.mouse.move(5, 10)
          await expect.poll(() => thumb(fileList)).toEqual(filesIdle)
          await shot('scrolled')
          for (const list of [taskList, fileList]) {
            await list.focus()
            await page.keyboard.press('Home')
            await expect.poll(() => visibleRows(list)).toEqual(first)
          }
          await reply.locator('h3').first().click()
          await expect.poll(() => thumb(fileList)).toEqual(filesIdle)
        }
        await checkLists('desktop')
        await page.mouse.move(5, 10)
        if (process.env.SB_ARTIFACTS) await result.screenshot({ animations: 'disabled', path: process.env.SB_ARTIFACTS + '/tasks-files.png' })
        await capture('expanded')
        await page.emulateMedia({ colorScheme: 'dark' })
        await page.setViewportSize({ width: 390, height: 760 })
        await page.locator('[data-sidebar-collapsed="true"]').waitFor()
        await expect.poll(() => result.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        expect(await reply.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        expect(await completed.allTextContents()).toEqual(titles)
        await checkLists('narrow')
        await capture('finished-narrow')
        await result.getByRole('button', { name: '关闭本次小结' }).click()
        await result.waitFor({ state: 'hidden' })
        await page.setViewportSize({ width: 1280, height: 860 })
        await checklistRow.locator('.timeline-dock-percent').waitFor()
        await page.getByRole('button', { name: '工作统计', exact: true }).first().click()
        const panel = page.getByTestId('sleepbuddy-work-report')
        await panel.getByText('每天完成的任务').waitFor()
        expect(await panel.locator('[data-work-metrics] b').allTextContents()).toEqual(['1', '2', '1', '2'])
        await capture('work-report')
        expect(watched.pageErrors).toEqual([])
        expect(watched.warnings).toEqual([])
      } catch (error) {
        try { await capture('error') } catch (captureError) { console.warn('Could not capture the failing page', captureError) }
        throw error
      }
    } finally { await browser.close() }
  } finally { await scaffold.close() }
}, 180_000)
