import { describe, expect, it } from 'vitest'
import { finishedTasks, summarizeSleep } from '../src/client/sleep-summary.ts'

describe('SleepBuddy work digest', () => {
  it('uses only done leaves of this run, never an old, pending, parent or retired task', () => {
    const base = { status: 'done', parent: null, title: 'old', updatedAt: 50 }
    const tasks = [
      { ...base, id: 'a' },
      { ...base, id: 'b', title: 'group', updatedAt: 110 },
      { ...base, id: 'c', title: '核对 29 项指标', updatedAt: 110, parent: 'b' },
      { ...base, id: 'd', title: '后续发布', updatedAt: 130, status: 'active' },
      { ...base, id: 'e', updatedAt: 220 },
      { ...base, id: 'f', updatedAt: 180, status: 'retired' },
    ]
    expect(finishedTasks({ activeTreeId: 'plan', trees: [{ id: 'plan', tasks }] }, 100, 200)).toEqual(['核对 29 项指标'])
    expect(finishedTasks(undefined, 100, 200)).toEqual([])
    expect(finishedTasks({ trees: [] }, 100, 200)).toEqual([])
  })

  it('summarizes a long answer without mixing in examples, future steps, the cover or citations', () => {
    const text = [
      '已完成 **《广州规划》**，共 45 页、约 3.5 万字，包括执行摘要和 8 章正文。',
      '![封面预览](</E:/项目/cover_preview.png>)',
      '已核对 29 项指标。下一步请提交审批。',
      '### 交付文件',
      '- [文档](</E:/项目/规划 报告.docx>)\n- [PDF](<//E:/项目/规划.pdf>)',
      '- [PDF 副本](<e:/项目/规划.pdf>)',
      '补充说明。'.repeat(150),
      '[交付说明][guide]',
      '[guide]: </E:/项目/交付说明.md>',
      '### 参考资料',
      '[报告](./source.pdf) [网站](https://example.org/source.docx)',
      '~~~md\n[假文件](./example.pdf)\n~~~',
    ].join('\n\n')
    const summary = summarizeSleep(text, [])
    expect(summary.items).toEqual(['《广州规划》，共 45 页、约 3.5 万字', '已核对 29 项指标。'])
    expect(summary.files.map(file => file.path)).toEqual(['E:/项目/规划 报告.docx', 'E:/项目/规划.pdf', 'E:/项目/交付说明.md'])
  })

  it('respects the checklist, excludes speculative work and retains an unresolved limitation', () => {
    const reply = '已完成整理。尚未验证 Windows 版。接下来我会发布。'
    const summary = summarizeSleep(reply, ['编制报告', '导出 PDF', '生成封面', '核对目录'])
    expect(summary.items).toEqual(['编制报告', '导出 PDF', '生成封面', '核对目录'])
    expect(summary.taskCount).toBe(4)
    expect(summary.warning).toBe('尚未验证 Windows 版。')
    expect(summary.files).toEqual([])
  })

  it('keeps every completed task in order even with repeated titles and a long checklist', () => {
    const tasks = Array.from({ length: 25 }, (_, i) => i % 2 ? '核对数据' : '完成第 ' + i + ' 章的排版')
    const report = summarizeSleep('已完成全部工作。', tasks)
    expect(report.items).toEqual(tasks)
    expect(report.taskCount).toBe(report.items.length)
  })

  it('supports a standalone image and ignores quoted, cancelled and unchecked links', () => {
    const source = '![成品](./海报.png)\n\n> [参考](./input.pdf)\n\n- [ ] [未完成](./later.pdf)\n- ~~[旧版](./old.png)~~'
    expect(summarizeSleep(source, []).files).toEqual([{ path: './海报.png' }])
  })

  it('caps and deduplicates facts, keeps decimals and omits source line links and web pages', () => {
    const result = summarizeSleep('Fixed 3.5 seconds of delay. Fixed 3.5 seconds of delay. Added tests. Verified output. Built the app.\n\n[code](./app.ts#L5) [link](https://example.org)', [])
    expect(result.items).toEqual(['Fixed 3.5 seconds of delay.', 'Added tests.', 'Verified output.'])
    expect(result.files).toEqual([])
  })

  it('keeps plain Windows output paths and excludes references under bold section labels', () => {
    const source = '**交付文件**\n\n- E:\\交付\\工作报告.pdf\n- ./报告.docx\n\n**参考资料**\n\n[来源文档](./raw.md)'
    expect(summarizeSleep(source, []).files).toEqual([{ path: 'E:\\交付\\工作报告.pdf' }, { path: './报告.docx' }])
  })

  it('does not turn a resolved failure into a warning or count another pending step as work', () => {
    const report = summarizeSleep('修复了上传失败的问题。测试通过，0 项失败。尚未发布。未完成交接。', [])
    expect(report.items).toEqual(['修复了上传失败的问题。', '测试通过，0 项失败。'])
    expect(report.warning).toBe('尚未发布。')
  })

  it('works for files only, without inventing completion claims', () => {
    expect(summarizeSleep('[文档](./one.pdf) [同一个](one.pdf)', [])).toEqual({
      items: [], warning: '', taskCount: 0, files: [{ path: './one.pdf' }],
    })
  })
})
