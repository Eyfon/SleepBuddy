import { SleepPillow } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SidebarBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { brandName } from './locales.ts'
import css from './SleepBuddy.module.css'

/** App identity for both widths of the sidebar. */
export function OfficialBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return <SleepPillow tile size={size} />
}

/** The wordmark also identifies the new-session shortcut. */
export function OfficialBrandName() {
  return <span className={css.wordmark}>{brandName}</span>
}

/** The home illustration is purely decorative and never intercepts input. */
export function Bedtime() {
  return (
    <span className={css.night} aria-hidden="true">
      <svg viewBox="0 0 360 156" className={css.sky} fill="none">
        <path fill="#FFDA63" d="M204 9a68 68 0 1 0 43 99C193 129 150 49 204 9Z" />
        <path fill="#EBAE39" d="M127 105c29 48 92 38 120 3-17 40-94 56-120-3Z" />
        <g stroke="var(--sb-cloud)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M33 102h82c-2-11-10-15-21-13-4-22-38-22-42 1-8-3-18 3-19 12Z" fill="var(--sb-paper)" />
          <path d="M260 81h69c-3-9-11-12-18-10-5-20-29-18-33 0-8-1-15 3-18 10Z" fill="var(--sb-paper)" />
          <path d="M15 102h9m20 9h20m236-22h13m25-8h8" />
        </g>
        <g fill="#F9C345">
          <path d="M94 21q1 13 12 14-11 2-12 15-2-13-13-15 11-1 13-14M268 103q1 10 10 11-9 1-10 11-1-10-10-11 9-1 10-11M312 23q1 6 7 7-6 1-7 7-1-6-7-7 6-1 7-7"/>
          <circle cx="48" cy="58" r="2.6"/><circle cx="117" cy="122" r="2.4"/><circle cx="291" cy="43" r="2.2"/>
        </g>
        <g stroke="var(--sb-ink)" strokeWidth="3.4" strokeLinejoin="round" strokeLinecap="round">
          <path d="M70 48v9m-4.5-4.5h9M283 13v7m-3.5-3.5h7" strokeWidth="1.8"/>
          <path d="M243 33l10-2-8 13 11-2M259 14l14-3-11 18 15-3" />
        </g>
      </svg>
      <span className={css.napper}><SleepPillow face="idle" size={111} /></span>
    </span>
  )
}
