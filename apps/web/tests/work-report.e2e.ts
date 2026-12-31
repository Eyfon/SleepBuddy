/** Browser regression for the work report using a real Host and a scripted response. */
import { chromium } from 'playwright'
import { it, expect } from 'vitest'
import { launchWebScaffold, watchConsole, webSnapshotMode } from './scaffold.ts'
import { connectFreshWorkspaceZh, newEnglishPage } from './support.ts'

it.skipIf(webSnapshotMode() === 'record')('counts work once and estimates savings automatically', async () => {
  const scaffold = await launchWebScaffold({})
  const prompt = '调研三款效率工具'
  const text = '已整理三款工具的功能对比。'
  scaffold.ctx.on('llm/stream', async function* (options, next) {
    if (!options.messages.some(m => m.content.some(part => part.type === 'text' && part.text.includes(prompt)))) {
      yield* next()
      return
    }
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text }
    yield { type: 'block-end', index: 0, block: { type: 'text', text } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  })
  try {
    const browser = await chromium.launch(process.env.SB_CHROME ? { executablePath: process.env.SB_CHROME } : {})
    try {
      const page = await newEnglishPage(browser)
      const watched = watchConsole(page)
      page.setDefaultTimeout(12_000)
      const capture = async (name: string) => {
        if (process.env.SB_ARTIFACTS) await page.screenshot({ animations: 'disabled', path: process.env.SB_ARTIFACTS + '/report-' + name + '.png' })
      }
      try {
        await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load', timeout: 45_000 })
        await connectFreshWorkspaceZh(page, scaffold.workspaceCwd)
        await page.setViewportSize({ width: 1280, height: 860 })
        const open = page.getByRole('button', { name: '工作统计', exact: true }).first()
        const schedules = page.getByRole('button', { name: '自动化任务', exact: true }).first()
        const panel = page.getByTestId('sleepbuddy-work-report')
        const button = (name: string) => panel.getByRole('button', { name, exact: true })
        await open.waitFor()
        expect((await open.boundingBox())!.y).toBeGreaterThan((await schedules.boundingBox())!.y)
        const input = page.locator('[data-composer-input]').first()
        await input.fill(prompt)
        await input.press('Enter')
        await page.getByText(text, { exact: false }).first().waitFor()
        await expect.poll(() => scaffold.ctx.agents.list().every(a => a.status !== 'running')).toBe(true)
        await open.click()
        await panel.waitFor()
        await panel.getByText('每天完成的任务').waitFor()
        await panel.getByRole('heading', { name: '预计省下的时间' }).waitFor()
        expect(await panel.getByLabel('成果亮点').count()).toBe(0)
        const counters = () => panel.locator('[data-work-metrics] b').allTextContents()
        expect(await counters()).toEqual(['1', '1', '1', '0'])
        expect(await panel.locator('[data-work-metrics] button').count()).toBe(0)
        expect(await panel.getByText(/这段时间的成果|稳步推进|天有进展|主力方向|项高峰/).count()).toBe(0)
        expect(await panel.getByText(/验收|怎么算的/).count()).toBe(0)
        const amount = panel.locator('[aria-live="polite"] strong').first()
        expect(Number(await amount.innerText())).toBeGreaterThan(0)
        await capture('new')
        await button('刷新统计').click()
        await expect.poll(() => button('刷新统计').isEnabled()).toBe(true)
        expect(await counters()).toEqual(['1', '1', '1', '0'])
        await panel.getByRole('button', { name: /调研分析/ }).click()
        await panel.getByText(/调研分析 · 预计省下/).waitFor()
        await button('今天').click()
        await panel.getByText('今日完成的任务').waitFor()
        await button('近 30 天').click()
        await panel.getByText('每 5 天完成的任务').waitFor()
        await schedules.click()
        await page.getByTestId('task-manager-page').waitFor()
        await open.click()
        await panel.getByText('每天完成的任务').waitFor()
        expect(await counters()).toEqual(['1', '1', '1', '0'])
        await capture('desktop')
        for (const width of [960, 680, 390, 320]) {
          await page.setViewportSize({ width, height: 880 })
          await expect.poll(() => panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
          await capture(String(width))
        }
        await page.emulateMedia({ colorScheme: 'dark' })
        await page.setViewportSize({ width: 1280, height: 860 })
        await capture('dark')
        expect(watched.pageErrors).toEqual([])
        expect(watched.warnings).toEqual([])
      } catch (error) {
        await capture('error')
        console.warn(watched.pageErrors, watched.warnings.slice(-3))
        throw error
      }
    } finally { await browser.close() }
  } finally { await scaffold.close() }
}, 120_000)
