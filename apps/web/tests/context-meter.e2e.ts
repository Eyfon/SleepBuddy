/** Context details stay inside the viewport with and without Chat's statistics contribution. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright'
import { describe, expect, it } from 'vitest'
import { fixtureUserPrompts, launchWebScaffold, selectedSessionFixture, watchConsole, webSnapshotMode } from './scaffold.ts'
import { connectFreshWorkspaceZh, newEnglishPage } from './support.ts'

const FIXTURE = fileURLToPath(new URL('../../../snapshots/web/fresh-round-trip/session.v3.jsonl', import.meta.url))
const NO_CHAT = fileURLToPath(new URL('./fixtures/context-meter-no-chat.patch.yml', import.meta.url))

describe.skipIf(webSnapshotMode() === 'record').each([
  { name: 'Chromium', engine: chromium },
  { name: 'WebKit', engine: webkit },
])('web e2e: context details placement ($name)', ({ engine }) => {
  it.each([true, false])('keeps details visible while resizing the window (Chat statistics: %s)', async (withStats) => {
    const fixture = await selectedSessionFixture(FIXTURE, false)
    const scaffold = await launchWebScaffold({
      replayFixture: fixture,
      compareReplaySession: false,
      paceMs: 5,
      ...withStats ? {} : { extraOverlayPath: NO_CHAT },
    })
    try {
      const browser = await engine.launch(engine === chromium && process.env.SB_CHROME ? { executablePath: process.env.SB_CHROME } : {})
      try {
        const page = await newEnglishPage(browser)
        page.setDefaultTimeout(15_000)
        const capture = async (label: string) => {
          if (withStats && process.env.SB_ARTIFACTS) await page.screenshot({ path: process.env.SB_ARTIFACTS + '/ring-' + label + '.png' })
        }
        const tripwire = watchConsole(page)
        await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
        await connectFreshWorkspaceZh(page, scaffold.workspaceCwd)
        const card = page.locator('[data-composer-card]')
        expect(await card.locator('[data-context-meter]').count()).toBe(0)
        const prompts = fixtureUserPrompts(await readFile(fixture, 'utf8'))
        expect(prompts).toHaveLength(1)
        const settled = scaffold.whenTurnSettled()
        const input = page.locator('[data-composer-input]').first()
        await input.fill(prompts[0]!)
        await input.press('Enter')
        await settled
        const trigger = page.locator('[data-context-meter]')
        await trigger.waitFor()
        expect(await trigger.textContent()).toBe('')
        expect(await trigger.getAttribute('aria-label')).toMatch(/上下文已用 \d+%/)
        expect(await card.locator('[data-context-meter]').count()).toBe(1)
        expect(await page.locator('[data-composer-stat]').count()).toBe(0)
        expect(await page.locator('[data-composer-dock]').isVisible()).toBe(false)
        await capture('closed')
        await trigger.hover()
        const panel = page.getByRole('dialog', { name: '上下文已用', exact: true })
        await panel.waitFor()
        await expect.poll(() => panel.locator('[data-composer-stat="usage"]').count()).toBe(withStats ? 1 : 0)
        expect(await panel.getByRole('dialog').count()).toBe(0)
        if (withStats) {
          expect(await panel.locator('[data-composer-stat="usage"]').textContent()).toMatch(/缓存命中.*%/u)
          expect(await panel.locator('[data-composer-stat="activity"]').textContent()).toContain('tok/s')
        }
        expect(await page.getByRole('tooltip').count()).toBe(0)
        await trigger.click()
        expect(await panel.isVisible()).toBe(true)
        await panel.hover()
        await page.mouse.move(20, 300)
        await panel.waitFor({ state: 'hidden' })
        await trigger.press('Enter')
        await panel.waitFor()
        for (const width of [390, 800, 1280]) {
          await page.setViewportSize({ width, height: 900 })
          await page.locator('[data-sidebar-collapsed="true"]').waitFor({
            state: width <= 800 ? 'attached' : 'detached',
          })
          await page.evaluate(async () => {
            await Promise.all(document.getAnimations()
              // Time-driven animations settle; scroll-driven ones only follow the scroll position.
              .filter(animation => animation.timeline instanceof DocumentTimeline
                && animation.effect?.getComputedTiming().iterations !== Infinity)
              .map(animation => animation.finished.catch(() => undefined)))
          })
          await expect.poll(async () => {
            const rect = await panel.boundingBox()
            return rect !== null && rect.x >= 12 && rect.x + rect.width <= width - 12
              && rect.y >= 12 && rect.y + rect.height <= 888
          }).toBe(true)
          const composer = await card.boundingBox()
          expect(900 - composer!.y - composer!.height).toBeGreaterThanOrEqual(width <= 600 ? 14 : 20)
          await capture(String(width))
          if (width === 1280 && withStats && process.env.SB_ARTIFACTS) {
            await page.screenshot({ path: process.env.SB_ARTIFACTS + '/ring-preview.png', clip: { x: 400, y: 610, width: 760, height: 290 } })
          }
        }
        await page.emulateMedia({ colorScheme: 'dark' })
        await capture('dark')
        await panel.getByText('系统提示词', { exact: true }).click()
        expect(await panel.isVisible()).toBe(true)
        await page.keyboard.press('Escape')
        await panel.waitFor({ state: 'hidden' })
        await trigger.click()
        await panel.waitFor()
        await page.mouse.click(1260, 400)
        await panel.waitFor({ state: 'hidden' })
        await trigger.press('Enter')
        await panel.waitFor()
        for (const width of [1280, 800, 390]) {
          await page.setViewportSize({ width, height: 900 })
          await expect.poll(async () => {
            const rect = await panel.boundingBox()
            const anchor = await trigger.boundingBox()
            return rect !== null && anchor !== null
              && rect.x >= 11 && rect.x + rect.width <= width - 11
              && rect.y >= 11 && rect.y + rect.height <= 889
              && rect.x < anchor.x && rect.x + rect.width > anchor.x + anchor.width
              && Math.abs(anchor.y - rect.y - rect.height - 8) <= 1
          }).toBe(true)
        }
        await page.keyboard.press('Escape')
        await panel.waitFor({ state: 'hidden' })
        if (withStats && process.env.SB_ARTIFACTS) {
          await page.setViewportSize({ width: 1280, height: 900 })
          await page.emulateMedia({ colorScheme: 'light' })
          await page.getByRole('button', { name: '账号菜单' }).click()
          await page.getByRole('menuitem', { name: '登录', exact: true }).click()
          const dialog = page.getByRole('dialog', { name: '登录 DeepSeek 账号' })
          await dialog.waitFor()
          expect(page.context().pages()).toHaveLength(1)
          await capture('login')
          await dialog.screenshot({ path: process.env.SB_ARTIFACTS + '/ring-login-preview.png' })
          await dialog.getByRole('button', { name: '取消' }).click()
          await dialog.waitFor({ state: 'hidden' })
          expect(page.context().pages()).toHaveLength(1)
        }
        expect(tripwire.pageErrors).toEqual([])
        expect(tripwire.warnings).toEqual([])
      } finally {
        await browser.close()
      }
    } finally {
      await scaffold.close()
    }
  })
})
