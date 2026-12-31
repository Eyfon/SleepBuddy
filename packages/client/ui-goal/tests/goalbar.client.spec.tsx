// @vitest-environment jsdom

import { act, cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GoalSnapshot } from '@deepseek-ai/dsh-goal/client'
import { makeTranslate, RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'
import { GoalBar } from '../src/client/GoalBar.tsx'
import type { GoalActionResult, GoalBarActions } from '../src/client/slots.ts'
import { zh } from '../src/client/locales.ts'

const t: Parameters<typeof GoalBar>[0]['t'] = makeTranslate(zh, commonZh)

afterEach(cleanup)

function makeGoal(over: Partial<GoalSnapshot> = {}): GoalSnapshot {
  return {
    id: 'g1' as GoalSnapshot['id'],
    revision: 1,
    objective: 'Ship the redesign',
    phase: 'active',
    maxGoalRounds: 4,
    ...over,
  }
}

function makeActions() {
  return {
    onEdit: vi.fn<GoalBarActions['onEdit']>(() => Promise.resolve({ ok: true, value: undefined })),
    onPause: vi.fn<GoalBarActions['onPause']>(() => Promise.resolve({ ok: true, value: undefined })),
    onResume: vi.fn<GoalBarActions['onResume']>(() => Promise.resolve({ ok: true, value: undefined })),
    onClear: vi.fn<GoalBarActions['onClear']>(() => Promise.resolve({ ok: true, value: undefined })),
  } satisfies GoalBarActions
}

describe('GoalBar', () => {
  it('renders nothing while loading, absent, or when the goal is complete', () => {
    const actions = makeActions()
    const loading = render(<GoalBar goal={undefined} {...actions} t={t} />)
    expect(loading.container.firstChild).toBeNull()
    cleanup()

    const absent = render(<GoalBar goal={null} {...actions} t={t} />)
    expect(absent.container.firstChild).toBeNull()
    cleanup()

    const complete = render(<GoalBar goal={makeGoal({ phase: 'complete' })} {...actions} t={t} />)
    expect(complete.container.firstChild).toBeNull()
  })

  it('active goal: goal glyph, "进行中的目标", truncated objective, edit and clear actions', () => {
    const actions = makeActions()
    render(<GoalBar goal={makeGoal()} {...actions} t={t} />)
    expect(screen.getByText('进行中的目标')).toBeTruthy()
    expect(screen.getByText('Ship the redesign')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '清除目标' }))
    expect(actions.onClear).toHaveBeenCalledTimes(1)
  })

  it('single-flights rapid clear clicks and hides the committed goal before its projection catches up', async () => {
    const actions = makeActions()
    let resolveClear!: (result: GoalActionResult) => void
    actions.onClear.mockImplementation(() => new Promise((resolve) => { resolveClear = resolve }))
    const { container, rerender } = render(<GoalBar goal={makeGoal()} {...actions} t={t} />)
    const clear = screen.getByRole<HTMLButtonElement>('button', { name: '清除目标' })

    act(() => {
      clear.click()
      clear.click()
    })
    expect(actions.onClear).toHaveBeenCalledTimes(1)
    expect(clear.disabled).toBe(true)

    await act(async () => { resolveClear({ ok: true, value: undefined }) })
    expect(container.firstChild).toBeNull()

    rerender(<GoalBar goal={makeGoal({ id: 'g2' as GoalSnapshot['id'], objective: 'Next goal' })} {...actions} t={t} />)
    expect(screen.getByText('Next goal')).toBeTruthy()
  })

  it('edit swaps the strip for a prefilled form; Enter saves, empty stays disabled', async () => {
    const actions = makeActions()
    render(<GoalBar goal={makeGoal()} {...actions} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: '编辑目标' }))
    const box = screen.getByRole('textbox', { name: '目标内容' })
    expect(box).toHaveProperty('value', 'Ship the redesign')

    fireEvent.change(box, { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: '保存目标' })).toHaveProperty('disabled', true)

    fireEvent.change(box, { target: { value: 'Ship v2' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(actions.onEdit).toHaveBeenCalledWith('Ship v2')
    await waitFor(() => { expect(screen.getByText('进行中的目标')).toBeTruthy() })
  })

  it('edits a multi-line objective: Shift+Enter and IME confirmation do not save', () => {
    const actions = makeActions()
    render(<GoalBar goal={makeGoal({ objective: 'Line one\nLine two' })} {...actions} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: '编辑目标' }))
    const box = screen.getByRole('textbox', { name: '目标内容' })
    expect(box).toHaveProperty('value', 'Line one\nLine two')

    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(box, { key: 'Enter', keyCode: 229 })
    expect(actions.onEdit).not.toHaveBeenCalled()

    fireEvent.change(box, { target: { value: 'Line one\nLine three' } })
    const enter = createEvent.keyDown(box, { key: 'Enter' })
    fireEvent(box, enter)
    expect(enter.defaultPrevented).toBe(true)
    expect(actions.onEdit).toHaveBeenCalledWith('Line one\nLine three')
  })

  it('Esc cancels the edit without calling onEdit', () => {
    const actions = makeActions()
    render(<GoalBar goal={makeGoal()} {...actions} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: '编辑目标' }))
    fireEvent.keyDown(screen.getByRole('textbox', { name: '目标内容' }), { key: 'Escape' })
    expect(actions.onEdit).not.toHaveBeenCalled()
    expect(screen.getByText('进行中的目标')).toBeTruthy()
  })

  it('the cancel button exits the form and drops the draft (re-edit starts from the objective)', () => {
    const actions = makeActions()
    render(<GoalBar goal={makeGoal()} {...actions} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: '编辑目标' }))
    fireEvent.change(screen.getByRole('textbox', { name: '目标内容' }), { target: { value: 'abandoned draft' } })
    fireEvent.click(screen.getByRole('button', { name: '取消编辑' }))
    expect(actions.onEdit).not.toHaveBeenCalled()
    expect(screen.getByText('进行中的目标')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '编辑目标' }))
    expect(screen.getByRole('textbox', { name: '目标内容' })).toHaveProperty('value', 'Ship the redesign')
  })

  it('Enter with a blank draft neither saves nor closes the form', () => {
    const actions = makeActions()
    render(<GoalBar goal={makeGoal()} {...actions} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: '编辑目标' }))
    const box = screen.getByRole('textbox', { name: '目标内容' })
    fireEvent.change(box, { target: { value: '   ' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(actions.onEdit).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: '目标内容' })).toBeTruthy()
  })

  it('active goal: the pause action follows edit and clear, and pauses', () => {
    const actions = makeActions()
    render(<GoalBar goal={makeGoal()} activation="armed" {...actions} t={t} />)
    expect(screen.getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['编辑目标', '清除目标', '暂停目标'])
    fireEvent.click(screen.getByRole('button', { name: '暂停目标' }))
    expect(actions.onPause).toHaveBeenCalledTimes(1)
  })

  it('active goal with unknown activation: keeps a disabled pause after edit and clear', () => {
    const actions = makeActions()
    render(<GoalBar goal={makeGoal()} {...actions} t={t} />)
    expect(screen.getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['编辑目标', '清除目标', '暂停目标'])
    expect(screen.getByRole('button', { name: '暂停目标' }).hasAttribute('disabled')).toBe(true)
  })

  it('active disarmed goal: "待继续的目标" with a resume action instead of pause', () => {
    const actions = makeActions()
    render(<GoalBar goal={makeGoal()} activation="disarmed" {...actions} t={t} />)
    expect(screen.getByText('待继续的目标')).toBeTruthy()
    expect(screen.queryByText('已暂停的目标')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '恢复目标' }))
    expect(actions.onResume).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: '暂停目标' })).toBeNull()
  })

  it('paused goal: "已暂停的目标" with a resume action after edit and clear', () => {
    const actions = makeActions()
    render(<GoalBar goal={makeGoal({ phase: 'paused' })} {...actions} t={t} />)
    expect(screen.getByText('已暂停的目标')).toBeTruthy()
    expect(screen.getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['编辑目标', '清除目标', '恢复目标'])
    fireEvent.click(screen.getByRole('button', { name: '恢复目标' }))
    expect(actions.onResume).toHaveBeenCalledTimes(1)
  })

  it('portals an action tooltip out of the strip, where the input card cannot cover it', () => {
    vi.useFakeTimers()
    try {
      render(<GoalBar goal={makeGoal()} activation="armed" {...makeActions()} t={t} />)
      fireEvent.pointerEnter(screen.getByRole('button', { name: '暂停目标' }))
      act(() => { vi.advanceTimersByTime(500) })
      const tooltip = screen.getByRole('tooltip')
      expect(tooltip.textContent).toBe('暂停目标')
      expect(tooltip.parentElement).toBe(document.body)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a new goal identity drops the edit form (no stale draft over the new goal)', () => {
    const actions = makeActions()
    const { rerender } = render(<GoalBar goal={makeGoal()} {...actions} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: '编辑目标' }))
    fireEvent.change(screen.getByRole('textbox', { name: '目标内容' }), { target: { value: 'stale draft' } })

    rerender(<GoalBar goal={makeGoal({ id: 'g2' as GoalSnapshot['id'], objective: 'New goal' })} {...actions} t={t} />)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByText('进行中的目标')).toBeTruthy()
    expect(screen.getByText('New goal')).toBeTruthy()

    rerender(<GoalBar goal={null} {...actions} t={t} />)
    expect(screen.queryByText('进行中的目标')).toBeNull()
  })

  it('blocked goal: "受阻的目标" with the block reason as the strip tooltip', () => {
    const actions = makeActions()
    const goal = makeGoal({ phase: 'blocked', blockedReason: { code: 'stalled', message: 'No progress in 3 rounds' } })
    render(<GoalBar goal={goal} {...actions} t={t} />)
    expect(screen.getByText('受阻的目标')).toBeTruthy()
    expect(screen.getByText('受阻的目标').closest('[title]')?.getAttribute('title')).toBe('No progress in 3 rounds')
  })

  it('blocked goal: offers resume and no pause', () => {
    const actions = makeActions()
    render(<GoalBar goal={makeGoal({ phase: 'blocked' })} {...actions} t={t} />)
    expect(screen.queryByRole('button', { name: '暂停目标' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '恢复目标' }))
    expect(actions.onResume).toHaveBeenCalledTimes(1)
  })

  it('blocked goal without a reason carries no tooltip', () => {
    const actions = makeActions()
    render(<GoalBar goal={makeGoal({ phase: 'blocked' })} {...actions} t={t} />)
    expect(screen.getByText('受阻的目标')).toBeTruthy()
    expect(screen.getByText('受阻的目标').closest('[title]')).toBeNull()
  })

  it('keeps the edit draft open and reports a failed save', async () => {
    const actions = makeActions()
    actions.onEdit.mockResolvedValue({
      ok: false, error: new RemoteError('session/agent-busy', 'stale revision', { reason: 'stale revision' }),
    })
    render(<GoalBar goal={makeGoal()} {...actions} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: '编辑目标' }))
    const box = screen.getByRole('textbox', { name: '目标内容' })
    fireEvent.change(box, { target: { value: 'retry this draft' } })
    fireEvent.click(screen.getByRole('button', { name: '保存目标' }))

    expect((await screen.findByRole('alert')).textContent).toBe('stale revision (session/agent-busy)')
    expect(screen.getByRole('textbox', { name: '目标内容' })).toHaveProperty('value', 'retry this draft')
  })

  it('reports resume and clear failures without hiding the goal', async () => {
    const actions = makeActions()
    actions.onResume.mockResolvedValue({ ok: false, error: new RemoteError('gateway/internal', 'resume failed', {}) })
    const { rerender } = render(<GoalBar goal={makeGoal({ phase: 'paused' })} {...actions} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: '恢复目标' }))
    expect((await screen.findByRole('alert')).textContent).toBe('resume failed (gateway/internal)')

    actions.onClear.mockResolvedValue({
      ok: false, error: new RemoteError('session/agent-busy', 'clear failed', { reason: 'clear failed' }),
    })
    rerender(<GoalBar goal={makeGoal()} {...actions} t={t} />)
    fireEvent.click(screen.getByRole('button', { name: '清除目标' }))
    expect((await screen.findByRole('alert')).textContent).toBe('clear failed (session/agent-busy)')
    expect(screen.getByText('Ship the redesign')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '清除目标' }))
    await waitFor(() => { expect(actions.onClear).toHaveBeenCalledTimes(2) })
  })
})

describe('Sleep mode', () => {
  it('keeps a single timer and the checklist action when running, paused or blocked', () => {
    const props = { ...makeActions(), updatedAt: Date.now(), onResize: vi.fn(), rounds: 1, t,
      summaryActions: <button type="button">任务清单</button>, activation: 'armed' as const }
    const goal = makeGoal({ maxGoalRounds: 512, sleep: { minutes: 30, remainingMs: 1800_000 } })
    const view = render(<GoalBar goal={goal} {...props} />)
    for (const phase of ['active', 'paused', 'blocked'] as const) {
      view.rerender(<GoalBar goal={{ ...goal, phase }} {...props} />)
      expect(screen.getAllByRole('progressbar')).toHaveLength(1)
      expect(screen.getByRole('button', { name: '任务清单' })).toBeTruthy()
    }
    view.rerender(<GoalBar goal={{ ...goal, phase: 'blocked', blockedReason: { code: 'sleep-deadline', message: 'expired' },
      sleep: { minutes: 30, remainingMs: 0 } }} {...props} />)
    expect(screen.getByRole('button', { name: '任务清单' })).toBeTruthy()
    expect(screen.queryByRole('progressbar')).toBeNull()
    view.rerender(<GoalBar goal={makeGoal()} {...props} />)
    expect(screen.queryByRole('button', { name: '任务清单' })).toBeNull()
  })

  it('wraps up at 510 and never offers to refill a short task after 512 rounds', () => {
    const actions = makeActions()
    const timing = { updatedAt: Date.now(), onResize: vi.fn(), activation: 'armed' as const }
    const goal = makeGoal({ maxGoalRounds: 512, sleep: { minutes: 15, remainingMs: 800_000 } })
    const view = render(<GoalBar goal={goal} rounds={509} {...timing} {...actions} t={t} />)
    expect(screen.queryByText('正在收尾')).toBeNull()
    view.rerender(<GoalBar goal={goal} rounds={510} {...timing} {...actions} t={t} />)
    expect(screen.getByText('正在收尾')).toBeTruthy()
    const blocked = { ...goal, phase: 'blocked' as const, blockedReason: { code: 'round-limit', message: 'old limit' } }
    view.rerender(<GoalBar goal={blocked} rounds={512} {...timing} {...actions} t={t} />)
    expect(screen.getByText('已达轮次上限')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '继续' })).toBeNull()
    expect(screen.queryByRole('button', { name: '调整时长' })).toBeNull()
    expect(screen.getByRole('button', { name: '结束' })).toBeTruthy()
    const legacy = { ...blocked, maxGoalRounds: 6144, sleep: { minutes: 1440, remainingMs: 500_000 } }
    view.rerender(<GoalBar goal={legacy} rounds={512} {...timing} {...actions} t={t} />)
    expect(screen.getByText('已达轮次上限')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '调整时长' })).toBeNull()
  })

  it('lets a legacy task reselect 15 minutes at 128 rounds and retain its progress', () => {
    const props = { ...makeActions(), updatedAt: Date.now(), onResize: vi.fn(), rounds: 128, t }
    const goal = makeGoal({ phase: 'blocked', maxGoalRounds: 128, sleep: { minutes: 15, remainingMs: 800_000 },
      blockedReason: { code: 'round-limit', message: 'old limit' } })
    const view = render(<GoalBar goal={goal} {...props} />)
    expect(screen.getByText(/旧任务的上限更新为 512 轮/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '调整时长' }))
    expect(screen.getByRole('menuitemradio', { name: /打个盹/ }).hasAttribute('disabled')).toBe(false)
    fireEvent.click(screen.getByRole('menuitem', { name: '自定义' }))
    expect(screen.getByRole('slider').getAttribute('min')).toBe('15')
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'Escape' })
    view.rerender(<GoalBar goal={{ ...goal, maxGoalRounds: 512 }} {...props} />)
    expect(screen.getByRole('button', { name: '继续' })).toBeTruthy()
    expect(screen.getByText('自动执行 128 轮')).toBeTruthy()
    expect(screen.queryByText('old limit')).toBeNull()
  })

  it('immediately applies a preset and closes on Escape or an outside pointer', async () => {
    const onResize = vi.fn(async () => ({ ok: true as const, value: undefined }))
    const goal = makeGoal({ phase: 'paused', sleep: { minutes: 60, remainingMs: 3600_000 } })
    render(<GoalBar goal={goal} updatedAt={1} rounds={3} onResize={onResize} {...makeActions()} t={t} />)
    const trigger = screen.getByRole('button', { name: '调整时长' })
    expect(screen.getByText('自动执行 3 轮')).toBeTruthy()
    fireEvent.click(trigger)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger)
    fireEvent.click(trigger)
    fireEvent.pointerDown(document.body)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(onResize).not.toHaveBeenCalled()
    fireEvent.click(trigger)
    for (const [name, minutes] of [['睡个好觉', 240], ['深度睡眠', 480], ['昏睡', 720], ['冬眠', 1440]] as const) {
      expect(screen.getByRole('menuitemradio', { name: new RegExp(name) }).getAttribute('data-sleep-minutes')).toBe(String(minutes))
    }
    fireEvent.click(screen.getByRole('menuitemradio', { name: /深度睡眠/ }))
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    expect(onResize).toHaveBeenCalledWith(480)
  })

  it('repeats by quarter hours while held and stops on release, window blur or a limit', () => {
    vi.useFakeTimers()
    try {
      const goal = makeGoal({ phase: 'paused', sleep: { minutes: 60, remainingMs: 3600_000 } })
      const onResize = async () => ({ ok: true as const, value: undefined })
      render(<GoalBar goal={goal} updatedAt={1} rounds={1} onResize={onResize} {...makeActions()} t={t} />)
      fireEvent.click(screen.getByRole('button', { name: '调整时长' }))
      fireEvent.click(screen.getByRole('menuitem', { name: '自定义' }))
      const plus = screen.getByRole('button', { name: '增加 15 分钟' })
      const minus = screen.getByRole('button', { name: '减少 15 分钟' })
      const slider = screen.getByRole('slider') as HTMLInputElement
      const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
      expect(slider.min).toBe('15')
      fireEvent.keyDown(plus, { key: ' ' })
      wait(399)
      expect(slider.value).toBe('75')
      wait(201)
      expect(slider.value).toBe('120')
      fireEvent.keyUp(plus, { key: ' ' })
      wait(750)
      expect(slider.value).toBe('120')
      fireEvent.keyDown(minus, { key: 'Enter' })
      wait(500)
      expect(slider.value).toBe('75')
      fireEvent.blur(window)
      wait(500)
      expect(slider.value).toBe('75')
      fireEvent.keyDown(minus, { key: 'Enter' })
      wait(1500)
      expect(slider.value).toBe('15')
      expect(minus.hasAttribute('disabled')).toBe(true)
      expect(document.querySelector('[data-sleep-reading]')?.textContent).toBe('00小时15分钟')
      fireEvent.click(plus)
      wait(500)
      expect(slider.value).toBe('30')
      fireEvent.keyDown(plus, { key: ' ' })
      fireEvent.keyDown(plus, { key: 'Escape' })
      wait(800)
      fireEvent.click(screen.getByRole('menuitem', { name: '自定义' }))
      expect((screen.getByRole('slider') as HTMLInputElement).value).toBe('45')
    } finally { cleanup(); vi.useRealTimers() }
  })

  it('uses a frozen time budget and rejects resizing below the elapsed time', async () => {
    const actions = makeActions()
    const onResize = vi.fn(async () => ({ ok: true as const, value: undefined }))
    const goal = makeGoal({ phase: 'paused', sleep: { minutes: 60, remainingMs: 15 * 60_000 } })
    render(<GoalBar goal={goal} updatedAt={1} rounds={3} onResize={onResize} {...actions} t={t} />)
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('75')
    expect(screen.getByText('剩余 00:15:00')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '调整时长' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(8)
    expect(screen.getByRole('menuitemradio', { name: /打个盹/ }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('menuitemradio', { name: /午睡/ }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('menuitem', { name: '自定义' }))
    const save = screen.getByRole('button', { name: '保存' })
    const slider = screen.getByRole('slider', { name: '总工作时长' })
    expect(slider.getAttribute('min')).toBe('60')
    expect(slider.getAttribute('step')).toBe('15')
    expect(slider.getAttribute('max')).toBe('1440')
    expect(slider.getAttribute('aria-valuetext')).toBe('1小时')
    const plus = screen.getByRole('button', { name: '增加 15 分钟' })
    const minus = screen.getByRole('button', { name: '减少 15 分钟' })
    expect(minus.hasAttribute('disabled')).toBe(true)
    expect(document.querySelector('[data-sleep-reading]')?.textContent).toBe('01小时00分钟')
    fireEvent.change(slider, { target: { value: '1440' } })
    expect(plus.hasAttribute('disabled')).toBe(true)
    expect(document.querySelector('[data-sleep-reading]')?.textContent).toBe('24小时00分钟')
    fireEvent.click(minus)
    expect(slider.getAttribute('aria-valuetext')).toBe('23小时45分钟')
    fireEvent.change(slider, { target: { value: '60' } })
    fireEvent.click(plus)
    expect(slider.getAttribute('aria-valuetext')).toBe('1小时15分钟')
    expect(save.hasAttribute('disabled')).toBe(false)
    fireEvent.click(save)
    await waitFor(() => expect(screen.queryByRole('group', { name: '调整时长' })).toBeNull())
    expect(onResize).toHaveBeenCalledWith(75)
    fireEvent.click(screen.getByRole('button', { name: '继续' }))
    await waitFor(() => expect(actions.onResume).toHaveBeenCalledOnce())
  })
})

describe('timed sleep outcomes', () => {
  const timing = { createdAt: 100, updatedAt: 120_100, rounds: 3, onResize: vi.fn(async () => ({ ok: true as const, value: undefined })) }
  it('shows elapsed time and the actual reply, and dismisses without clearing a completed goal', () => {
    const actions = makeActions()
    const goal = makeGoal({ phase: 'complete', sleep: { minutes: 15, remainingMs: 13 * 60_000 } })
    const history = { preview: () => '调研摘要和三组数据已整理完成。', subscribe: () => () => {} }
    const shown = render(<GoalBar goal={goal} t={t} {...actions} {...timing} history={history}/>)
    expect(screen.getByText('睡醒啦，任务完成了')).toBeTruthy()
    expect(screen.getByText('用时 2分钟')).toBeTruthy()
    expect(screen.getByText('自动执行 3 轮')).toBeTruthy()
    expect(screen.queryByRole('progressbar')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '查看成果' }))
    expect(screen.getByText('调研摘要和三组数据已整理完成。')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '关闭本次小结' }))
    expect(shown.container.firstChild).toBeNull()
    expect(actions.onClear).not.toHaveBeenCalled()
  })
  it.each([1, 2, 3, 4, 5, 11])('keeps %i task and file rows accessible without a show-more button', (count) => {
    const goal = makeGoal({ phase: 'complete', sleep: { minutes: 15, remainingMs: 0 } })
    const tasks = Array.from({ length: count }, (_, i) => ({
      id: String(i), title: '任务 ' + i, status: 'done', updatedAt: 120, parent: null,
    }))
    const snapshot = { activeTreeId: 'plan', trees: [{ id: 'plan', tasks }] }
    const subscribe = () => () => {}
    const preview = () => '尚未发布。\n\n' + tasks.map(task => '[报告](./report-' + task.id + '.pdf)').join('\n')
    const history = { preview, subscribe, timeline: { subscribe, getSnapshot: () => snapshot } }
    render(<GoalBar goal={goal} t={t} {...makeActions()} {...timing} history={history}/>)
    fireEvent.click(screen.getByRole('button', { name: '查看成果' }))
    const work = screen.getByRole('list', { name: '完成了 ' + count + ' 项任务' })
    const files = screen.getByRole('list', { name: /交付文件/ })
    for (const list of [work, files]) {
      expect(list.children).toHaveLength(count)
      expect(list.hasAttribute('tabindex')).toBe(count > 3)
    }
    expect(work.lastElementChild?.textContent).toBe('任务 ' + (count - 1))
    expect(files.lastElementChild?.textContent).toBe('report-' + (count - 1) + '.pdf')
    expect(work.contains(screen.getByText('尚未发布。'))).toBe(false)
    expect(screen.queryByRole('button', { name: /再看|收起文件/ })).toBeNull()
  })
  it('removes the whole receipt when a newer user request supersedes it', () => {
    const goal = makeGoal({ phase: 'complete', sleep: { minutes: 15, remainingMs: 0 } })
    const history = { preview: () => null, subscribe: () => () => {} }
    const view = render(<GoalBar goal={goal} t={t} {...makeActions()} {...timing} history={history}/>)
    expect(view.container.firstChild).toBeNull()
  })
  it('keeps extension and stop actions when the budget expires without claiming success', () => {
    const actions = makeActions()
    const goal = makeGoal({ phase: 'blocked', blockedReason: { code: 'sleep-deadline', message: 'expired' },
      sleep: { minutes: 15, remainingMs: 0 } })
    render(<GoalBar goal={goal} t={t} {...actions} {...timing}/>)
    expect(screen.getByText('时间到了，任务还没完成')).toBeTruthy()
    expect(screen.getByRole('button', { name: '调整时长' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '结束' })).toBeTruthy()
    expect(screen.queryByText('睡醒啦，任务完成了')).toBeNull()
  })
  it('does not offer an unusable extension when both limits are exhausted', () => {
    const goal = makeGoal({ phase: 'blocked', blockedReason: { code: 'sleep-deadline', message: 'expired' },
      sleep: { minutes: 720, remainingMs: 0 }, maxGoalRounds: 512 })
    render(<GoalBar goal={goal} t={t} {...makeActions()} {...timing} rounds={512}/>)
    expect(screen.getByText('时间到了，任务还没完成')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '调整时长' })).toBeNull()
    expect(screen.getByRole('button', { name: '结束' })).toBeTruthy()
  })
  it('reports manual stop only after the Host confirms it', async () => {
    const actions = makeActions()
    const goal = makeGoal({ phase: 'paused', sleep: { minutes: 15, remainingMs: 13 * 60_000 } })
    const view = render(<GoalBar goal={goal} t={t} {...actions} {...timing}/>)
    fireEvent.click(screen.getByRole('button', { name: '结束' }))
    await screen.findByText('已手动结束大睡模式')
    view.rerender(<GoalBar goal={null} t={t} {...actions} />)
    expect(screen.getByText('已手动结束大睡模式')).toBeTruthy()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })
})
