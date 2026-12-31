import { SleepPillow } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './ChatView.module.css'

/** The live status text carries the accessible description. */
export function RunningWhaleTail() {
  return <span className={css.runningIcon} aria-hidden="true"><SleepPillow size={21} /></span>
}
