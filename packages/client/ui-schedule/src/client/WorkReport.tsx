/** SleepBuddy main panel for automatic, local work estimates. */
import { useEffect, useMemo, useState } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { WorkReportValue } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { summarize } from './work-summary.ts'
import type { Category, Period } from './work-summary.ts'
import css from './WorkReport.module.css'

/** Aborting a report closes its outstanding history read. */
export interface WorkReportInjected {
  readonly loadReport: (signal: AbortSignal) => Promise<WorkReportValue>
  readonly watchReport: (listener: () => void) => () => void
}
type Props = PropsRuntime<'main'> & InjectFace<WorkReportInjected> & PropsLocale<'sleepbuddy.report'>
type Translate = PropsLocale<'sleepbuddy.report'>['t']
const empty: WorkReportValue = { sessions: [], skipped: 0 }
const periods = [[1, 'today'], [7, 'week'], [30, 'month']] as const
const icons = { code: 'code', research: 'search', writing: 'file', data: 'grid', other: 'chats' }
const times = ['dawn', 'morning', 'afternoon', 'evening'] as const
const metrics = [
  ['chats', 'chats', 'chatUnit'], ['send', 'sends', 'sendUnit'], ['done', 'done', 'taskUnit'], ['moon', 'sleep', 'sleepUnit'],
] as const

/**
 * @param props - Requested decorative glyph size.
 * @returns Sidebar statistics glyph.
 */
export function WorkReportIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 3.5v15A2 2 0 0 0 5.5 20.5h15M8 16v-5m5 5V5m5 11V8"/></svg>
}

function Glyph({ name }: { name: string }) {
  return <svg className={css.ico} aria-hidden="true"><use href={'#sb-report-' + name}/></svg>
}

function duration(t: Translate, minutes: number) {
  const h = Math.floor(minutes / 60), m = minutes % 60
  return !h ? t('minutes', { m }) : !m ? t('hours', { h }) : t('time', { h, m })
}

function sleepLine(t: Translate, saved: number) {
  if (saved < 15) return t(saved ? 'short' : 'zero')
  const unit = saved >= 480 ? 480 : saved >= 60 ? 60 : 15
  const count = Math.floor(saved / unit), rest = saved % unit
  const sleep = unit === 480 ? (count === 1 ? t('whole') : t('nights', { count }))
    : unit === 60 ? (count === 1 ? t('lunch') : t('lunches', { count }))
      : count === 1 ? t('nap') : t('naps', { count })
  return rest ? t(rest <= 90 ? 'snooze' : 'extra', { sleep, time: duration(t, rest) }) : sleep
}

function stamp(ms: number) {
  const date = new Date(ms)
  return (date.getMonth() + 1) + '/' + date.getDate()
}

/**
 * @param props - Main-panel translator and the authorized Session report reader.
 * @returns The selected period, automatic estimates, and activity breakdown.
 */
export function WorkReport({ t, loadReport, watchReport }: Props) {
  const [period, setPeriod] = useState<Period>(7)
  const [snapshot, setSnapshot] = useState<{ report: WorkReportValue; now: number }>()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [focus, setFocus] = useState<number>()
  const [hover, setHover] = useState<number>()
  const [kind, setKind] = useState<Category>()
  useEffect(() => {
    const ctrl = new AbortController()
    setBusy(true)
    void loadReport(ctrl.signal).then((report) => {
      if (!ctrl.signal.aborted) { setSnapshot({ report, now: Date.now() }); setError(false) }
    }).catch(() => { if (!ctrl.signal.aborted) setError(true) })
      .finally(() => { if (!ctrl.signal.aborted) setBusy(false) })
    return () => ctrl.abort()
  }, [loadReport, refresh])
  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | undefined
    const reload = () => {
      clearTimeout(pending)
      pending = setTimeout(() => setRefresh(i => i + 1), 800)
    }
    const stop = watchReport(reload)
    const next = new Date()
    next.setHours(24, 0, 1, 0)
    const midnight = setTimeout(reload, Math.max(1, next.getTime() - Date.now()))
    return () => { stop(); clearTimeout(pending); clearTimeout(midnight) }
  }, [watchReport, refresh])
  const report = snapshot?.report ?? empty
  const summary = useMemo(() => summarize(report, period, snapshot?.now ?? Date.now()), [report, period, snapshot])
  const { conversations, messages, tasks, starts, saved, groups, breakdown } = summary
  const stats = [conversations, messages, tasks.length, starts]
  const highest = Math.max(1, ...groups.map(g => g.count))
  const selected = hover ?? focus
  function label(index: number, full: boolean) {
    const group = groups[index]
    if (!group) return ''
    if (period === 1) return t(times[index] ?? 'evening')
    if (period === 30 && full) return stamp(group.start) + ' – ' + stamp(group.end - 1)
    return period === 7 && index === 6 && !full ? t('today') : stamp(group.start)
  }
  const groupInfo = (i: number) => {
    const group = groups[i]
    return group ? t('dayInfo', { date: label(i, true), count: group.count, time: duration(t, group.saved) }) : ''
  }
  const selectedType = breakdown.find(b => b.category === kind)
  const hasRows = snapshot && (conversations || starts || tasks.length)
  const periodChange = (days: Period) => {
    setPeriod(days); setFocus(undefined); setHover(undefined); setKind(undefined)
  }
  return <section className={css.page} aria-label={t('title')} data-testid="sleepbuddy-work-report">
    <div className={css.root}>
      <Definitions/>
      <header className={css.head}>
        <div className={css.id}><Brand/><b>{t('brandName')}</b><i/><h2>{t('title')}</h2></div>
        <div className={css.controls}>
          <button type="button" className={css.refresh} aria-label={t('refresh')} disabled={busy} onClick={() => setRefresh(i => i + 1)}>
            <svg className={css.ico} aria-hidden="true" viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-1.8 6M20 4v7h-7"/></svg>
          </button>
          <div className={css.dates} role="group" aria-label={t('range')}>{periods.map(([days, key]) =>
            <button type="button" key={days} onClick={() => periodChange(days)} aria-pressed={days === period}>{t(key)}</button>)}</div>
        </div>
      </header>
      <div className={css.main} aria-busy={busy}>
        {error && <div className={css.notice} role="alert">{t('failed')}<button type="button" onClick={() => setRefresh(i => i + 1)}>{t('retry')}</button></div>}
        {report.skipped > 0 && <div className={css.notice}>{t('partial', { count: report.skipped })}</div>}
        {!snapshot && !error && <div className={css.notice} role="status">{t('loading')}</div>}
        {snapshot && <>
          <section className={css.overview}>
            <div className={css.sky}>
              <Landscape/>
              <div className={css.caption}>
                <h3><Glyph name="clock"/>{t('saved')}</h3>
                <div className={css.amount} aria-live="polite">
                  {saved >= 60 && <><strong>{Math.floor(saved / 60)}</strong>{t('hour')}</>}
                  {(!saved || saved % 60 !== 0) && <><strong>{saved % 60}</strong>{t('minute')}</>}
                </div>
                <div className={css.sleepLine}><Glyph name="moon"/><span>{tasks.length ? sleepLine(t, saved) : t('await')}</span></div>
              </div>
            </div>
            <div className={css.stats} data-work-metrics="">{metrics.map(([glyph, name, unit], i) =>
              <div className={css.kpi} key={name}>
                <span className={css.kpiLabel}><Glyph name={glyph}/>{t(name)}</span>
                <span className={css.value}><b>{stats[i]}</b>{t(unit)}</span>
              </div>)}</div>
          </section>
          <div className={css.grid}>
            <section className={css.block}>
              <div className={css.sectionHead}><h3>{t(period === 1 ? 'headlineDay' : period === 7 ? 'headlineWeek' : 'headlineMonth')}</h3>
                <span>{period === 1 ? stamp(summary.now) : stamp(summary.from) + ' – ' + stamp(summary.now)}</span></div>
              <div className={css.plot}>{groups.map((group, i) =>
                <button key={group.start} type="button" className={css.column} aria-label={groupInfo(i)} aria-pressed={selected === i}
                  onClick={() => { setFocus(focus === i ? undefined : i); setHover(undefined) }}
                  onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHover(i) }} onPointerLeave={() => setHover(undefined)}>
                  <span className={css.count}>{group.count}</span>
                  <span className={css.taskBar} style={{ height: Math.round(group.count / highest * 111) }}/>
                  <span className={css.tick}>{label(i, false)}</span>
                </button>)}</div>
              <div className={css.foot} aria-live="polite"><Glyph name="done"/><span>{selected !== undefined ? groupInfo(selected)
                : !hasRows ? t('empty') : !tasks.length ? t('noTasks') : period === 1 ? t('dayTotal', { count: tasks.length })
                  : t('average', { avg: Number((tasks.length / period).toFixed(1)), peak: summary.peak })}</span></div>
            </section>
            <section className={css.block}>
              <div className={css.sectionHead}><h3>{t('categories')}</h3><span>{t('total', { count: tasks.length })}</span></div>
              <div className={css.types}>{breakdown.map(row =>
                <button type="button" key={row.category} className={css.type} aria-pressed={kind === row.category} onClick={() => setKind(kind === row.category ? undefined : row.category)}>
                  <Glyph name={icons[row.category]}/><span>{t(row.category)}</span>
                  <span className={css.line}><i style={{ width: (100 * row.count / Math.max(1, breakdown[0]?.count ?? 0)) + '%' }}/></span>
                  <b>{t('items', { count: row.count })}</b>
                </button>)}</div>
              <div className={css.foot} aria-live="polite"><Glyph name="clock"/><span>{selectedType
                ? t('typeInfo', { name: t(selectedType.category), time: duration(t, selectedType.saved) })
                : t('workTime', { time: duration(t, summary.work) })}</span></div>
            </section>
          </div>
        </>}
      </div>
    </div>
  </section>
}

function Definitions() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute', overflow: 'hidden' }}>
      <defs>
        <path id="sb-report-pillow" d="M25 29C48 15 81 9 109 16C132 0 139 12 131 38C137 47 138 55 136 65C153 87 144 100 124 91C103 105 67 111 39 105C15 122 8 111 15 83C11 75 10 66 12 57C-5 34 2 20 25 29Z"/>
        <g id="sb-report-buddy">
          <use href="#sb-report-pillow" y="9" fill="#c18629"/>
          <use href="#sb-report-pillow" fill="#292427"/>
        </g>
        <symbol id="sb-report-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l3 2"/></symbol>
        <symbol id="sb-report-next" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></symbol>
        <symbol id="sb-report-moon" viewBox="0 0 24 24"><path d="M20.8 14.1A9 9 0 0 1 9.9 3.2 9 9 0 1 0 20.8 14.1ZM17 2v6m3-3h-6m6 4v3m1.5-1.5h-3"/></symbol>
        <symbol id="sb-report-chats" viewBox="0 0 24 24"><path d="M17.5 9.5c0 3.7-3.5 6.5-7.8 6.5a9 9 0 0 1-3-.5L2 17l1.4-4.2A5.6 5.6 0 0 1 2 9.5C2 5.9 5.4 3 9.7 3s7.8 2.9 7.8 6.5Z"/><path d="M9 18.8c2 1.7 5.4 2.5 8.3 1.1l4.3 1.2-1.3-3.7a5.4 5.4 0 0 0-.4-7.3"/></symbol>
        <symbol id="sb-report-send" viewBox="0 0 24 24"><path d="M3.4 10.1 20.1 3a.75.75 0 0 1 1 1l-7 16.7a.7.7 0 0 1-1.3 0l-2.9-6.6-6.6-2.7a.7.7 0 0 1 .1-1.3ZM10 14 21 3"/></symbol>
        <symbol id="sb-report-done" viewBox="0 0 24 24"><path d="M20.7 10a9 9 0 1 1-5.2-6.3M8 11.2l4 4L21 5.5"/></symbol>
        <symbol id="sb-report-code" viewBox="0 0 24 24"><path d="m7 6-6 6 6 6m10-12 6 6-6 6M14 4l-4 16"/></symbol>
        <symbol id="sb-report-file" viewBox="0 0 24 24"><path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM13 2v6h6M8 12h7M8 16h5"/></symbol>
        <symbol id="sb-report-search" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7.4"/><path d="m15.5 15.5 6 6"/></symbol>
        <symbol id="sb-report-grid" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M3 15h18M10 9v12"/></symbol>
        <symbol id="sb-report-close" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></symbol>
      </defs>
    </svg>
  )
}

function Brand() {
  return (
    <svg viewBox="0 0 176 176" width="31" height="31" aria-hidden="true"><rect width="176" height="176" rx="42" fill="#ffda63"/><g transform="translate(14 24)"><use href="#sb-report-buddy"/><path d="m42 46 23 16-17 20" stroke="#fff4d3" fill="none" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round"/><path d="m84 77 23-4" stroke="#ffda63" strokeWidth="12" strokeLinecap="round"/></g></svg>
  )
}

function Landscape() {
  return (
    <svg className={css.art} viewBox="0 0 550 190" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
      <defs>
        <linearGradient id="sb-report-sunlight" x1="0" y1="0" x2=".3" y2="1"><stop stopColor="#ffe996"/><stop offset="1" stopColor="#ffcb45"/></linearGradient>
        <pattern id="sb-report-grain" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".55" fill="#b56c09" opacity=".25"/></pattern>
        <path id="sb-report-star" d="M0-9Q1-1 8 0 1 1 0 9-1 1-8 0-1-1 0-9Z"/>
        <path id="sb-report-pine" d="M0-45Q-3-35-8-28L-5-29-11-18-7-19-15-6-2-8-2 0H2V-8L14-6 7-19 11-18 5-29 8-28Q3-34 0-45Z"/>
      </defs>
      <circle cx="366" cy="136" r="119" fill="url(#sb-report-sunlight)"/>
      <circle cx="366" cy="136" r="129" fill="none" stroke="currentColor" opacity=".24" strokeDasharray="2 5"/>
      <g fill="var(--cloud)"><path d="M149 87q3-9 19-8 10-19 29-6 18-1 20 9 17 0 19 5Z"/><path d="M430 79q4-8 17-9 5-16 22-10 12-13 27 4 16-1 22 11h14q7 0 9 4Z"/><path d="M247 40q1-6 13-6 10-17 24-3 13-2 19 9Z"/></g>
      <g fill="currentColor"><use href="#sb-report-star" transform="translate(220 31) scale(.73)"/><use href="#sb-report-star" transform="translate(153 57) scale(.5)"/><use href="#sb-report-star" transform="translate(496 26) scale(.62)"/><use href="#sb-report-star" transform="translate(256 103) scale(.85)"/><use href="#sb-report-star" transform="translate(531 55) scale(.36)"/><circle cx="200" cy="51" r="1.5"/><circle cx="266" cy="62" r="1.6"/><circle cx="470" cy="19" r="1.6"/></g>
      <g fill="var(--far)"><path d="M35 190Q107 147 182 143T310 129T455 115Q501 93 550 101V190Z"/><use href="#sb-report-pine" transform="translate(502 108) scale(.6)"/><use href="#sb-report-pine" transform="translate(520 109) scale(.82)"/><use href="#sb-report-pine" transform="translate(187 147) scale(.6)"/><use href="#sb-report-pine" transform="translate(201 147) scale(.85)"/></g>
      <path d="M97 190Q165 134 280 144T444 140Q501 121 550 133V190Z" fill="var(--hill)"/>
      <path d="M97 190Q165 134 280 144T444 140Q501 121 550 133V190Z" fill="url(#sb-report-grain)"/>
      <path d="M197 190Q337 135 438 158T550 158V190Z" fill="var(--front)"/>
      <g fill="var(--wood)"><use href="#sb-report-pine" transform="translate(476 164) scale(.73)"/><use href="#sb-report-pine" transform="translate(498 169) scale(1.16)"/><use href="#sb-report-pine" transform="translate(527 168) scale(1.66)"/><use href="#sb-report-pine" transform="translate(549 158) scale(1.2)"/><path d="M354 190Q412 174 474 161T550 152V190Z"/></g>
      <ellipse cx="353" cy="155" rx="74" ry="6" fill="#704107" opacity=".18"/>
      <g transform="translate(281 37)"><g className={css.sleeper}><use href="#sb-report-buddy"/><path d="M36 63Q48 80 61 60M89 55Q102 72 113 51" fill="none" stroke="#fff4d3" strokeWidth="11" strokeLinecap="round"/></g></g>
      <g stroke="var(--z)" strokeLinecap="round" strokeLinejoin="round" fill="none"><path d="m426 44 7-1-6 8 7-1" strokeWidth="2.5"/><path d="m437 28 10 1-11 10 11 1" strokeWidth="3.1"/><path d="m453 12 14-2-12 16 14-2" strokeWidth="3.8"/></g>
    </svg>
  )
}
