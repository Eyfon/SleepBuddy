/**
 * Displays the projected goal and controls its activation. Retain the Client Session until the activation
 * read settles and await history before contacting the Host. Creation belongs to the optional command.
 * @see [Understand the implementation](../../README.md#understand-the-implementation)
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: pulls the generated Remote API and ctx.remote merge through the Client assembly boundary.
import type {} from '@deepseek-ai/dsh-api-remotes/client'
// Type-only: pulls the Session Controller service used for projected goal state.
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
// Type-only: pulls the Chat node slot and its keyed data map.
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
// Type-only: pulls the Conversation service and input-dock slot.
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the renderer-owned slots service.
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: pulls the Session standard useProjection seat.
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
// Type-only: the `goal` SessionProjectionMap key merge (single source, the domain's pure outlet).
import type { GoalProjection, GoalRef } from '@deepseek-ai/dsh-goal/client'
import type { GoalActionResult, GoalBarInjected } from './slots.ts'
import { createGoalActivationSource } from './activation-source.ts'
import { SleepButton, createSleepChoice, type SleepButtonInjected } from './SleepMode.tsx'
import { GoalDock } from './GoalBar.tsx'
import { GoalCommandInputView } from './GoalCommandInputView.tsx'
import { GoalCommandReference } from './GoalCommandReference.tsx'
import { goalCommandInputDefinition, SLEEP_COMMAND } from './goal-command-input.ts'
import { goalCommandReferenceRule } from './user-text-rules.ts'
export type {} from './user-text-rules.ts'
import { en, ja, es, fr, de, ru, pt, zh, type GoalKey } from './locales.ts'

export { GoalBar, GoalDock } from './GoalBar.tsx'
export type {
  GoalActionResult, GoalBarActions,
} from './slots.ts'
export type { GoalKey } from './locales.ts'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    /** A live goal read waiting for initial history and its RPC result. */
    goalActivation: unknown
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** The goal strip's copy. */
    goal: GoalKey
  }
}

/** Dictionary namespace owned by this plugin. */
const NS = 'goal'

/** Required services for the Goal dock, command-input projection, Remote mutations, and copy. */
export const inject = ['slots', 'sessions', 'remote', 'remote:goals', 'remote:commands', 'locale', 'uiConversation']

/**
 * Client plugin body: the GoalBar dock entry with its mutation verbs.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.uiConversation.events.register(goalCommandInputDefinition)
  ctx.uiConversation.userText.register(goalCommandReferenceRule)
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-goal: dictionaries')

  ctx.slots.inject('conversation.user.text.node', () => ctx.slots.register({
    name: 'conversation.user.text.node',
    key: 'command',
    priority: 100,
  }, GoalCommandReference))

  ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
    name: 'conversation.chat.node',
    key: 'command-input',
    locale: NS,
  }, GoalCommandInputView))

  const sessions = ctx.sessions
  const choices = new WeakMap<object, ReturnType<typeof createSleepChoice>>()
  ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
    name: 'conversation.input.left', id: 'sleep-mode', order: 5, locale: NS,
    inject: (sessionId): SleepButtonInjected => {
      const binding = sessions.binding(sessionId)
      if (!binding) throw new Error('Cannot prepare a task without a session')
      const selection = choices.get(binding) ?? createSleepChoice()
      choices.set(binding, selection)
      return {
        hooks: { sleepChoice: selection },
        chooseSleep: (minutes) => {
          selection.set(minutes)
          // Return the caret to the draft once the menu has accepted the choice.
          requestAnimationFrame(() => {
            if (sessions.binding(sessionId) === binding) ctx.get('conversation')?.input.for(binding.ctx).focus()
          })
        },
      }
    },
  }, SleepButton))

  ctx.on('conversation/next-delivery', (sessionId) => {
    const binding = sessions.binding(sessionId)
    const selection = binding && choices.get(binding)
    const minutes = selection?.getSnapshot()
    if (!binding || !selection || !minutes) return undefined
    return {
      async submit(text, _scope, attachments) {
        if (!text.trim()) return { kind: 'error', text: '请先输入大睡任务。' }
        if (binding.session.getSnapshot().running || selection.getSnapshot() !== minutes) {
          return { kind: 'error', text: '任务状态已变化，请检查大睡设置后重新发送。' }
        }
        const result = await ctx.remote.commands.execute(sessionId, '/' + SLEEP_COMMAND + ' ' + minutes + ' ' + text, attachments)
        if (!result.ok) return { kind: 'error', text: result.error.message }
        if (!result.value) return { kind: 'error', text: ctx.locale.bind(NS)('sleep.unavailable') }
        if (result.value.result.kind === 'error') return { kind: 'error', text: result.value.result.text }
        selection.set(0)
        return { kind: 'success' }
      },
    }
  })

  /** The session's current projected CAS ref, read at verb call time (no staleness fence: the RPC's CAS is the guard). */
  const refOf = (sessionId: SessionId): GoalRef | undefined => {
    const face = sessions.binding(sessionId)?.session.projections.faceOf('goal')
    const projection = face?.getSnapshot() as GoalProjection | null | undefined
    if (projection == null) return undefined
    return { id: projection.goal.id, revision: projection.goal.revision }
  }

  const noCurrentGoal: GoalActionResult = {
    ok: false,
    error: { code: 'no-current-goal', message: 'no current goal to mutate' },
  }

  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
    name: 'conversation.input.dock',
    id: 'goal',
    order: 10,
    locale: NS,
    children: { 'conversation.input.summaryActions': { kind: 'list', scope: 'session' } },
    inject: (sessionId): GoalBarInjected => {
      const binding = sessions.binding(sessionId)
      if (binding === undefined) throw new Error(`ui-goal: session "${sessionId}" is unavailable`)
      const goalActivation = createGoalActivationSource({
        projection: binding.session.projections.faceOf('goal') as HostObservable<GoalProjection | null | undefined>,
        session: binding.session,
        getGoal: async () => {
          if (sessions.binding(sessionId) !== binding) {
            throw new Error(`ui-goal: session "${sessionId}" is unavailable`)
          }
          return sessions.using(sessionId, { source: 'goalActivation' }, async (reference) => {
            const state = reference.binding.session.getSnapshot()
            if (state.openState !== 'open') {
              throw state.openError ?? new Error(`session "${sessionId}" is not open`)
            }
            return ctx.remote.goals.get(sessionId)
          })
        },
        subscribeActivation: listener => ctx.remote.$on('goal/activation-changed', (event) => {
          if (event.sessionId === sessionId) listener(event.goal)
        }),
        subscribeReset: listener => ctx.on('connection/reset', listener),
      })
      return {
        hooks: { goalActivation },
        history: {
          timeline: binding.session.projections.faceOf('timeline'),
          subscribe: listener => binding.eventSource.subscribe(listener),
          preview: (started, ended) => {
            const entries = binding.eventSource.getSnapshot().entries
            let latest = ''
            for (let i = entries.length - 1; i >= 0; i--) {
              const event = entries[i]?.event
              if (!event) continue
              if (event.time < started) break
              if (event.type === 'user/message' && event.data.source.kind === 'user' && event.time > ended) return null
              if (event.type === 'assistant/message' && !event.data.interrupted && !latest) {
                latest = event.data.message.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n\n').trim()
              }
              if (event.time <= ended && latest) break
            }
            // The digest needs the whole document, including deliverables at the end.
            return latest
          },
        },
        onEdit: async (objective) => {
          const ref = refOf(sessionId)
          if (ref === undefined) return noCurrentGoal
          return await ctx.remote.goals.edit(sessionId, ref, { objective })
        },
        onResize: async (sleepMinutes) => {
          const ref = refOf(sessionId)
          if (ref === undefined) return noCurrentGoal
          return await ctx.remote.goals.edit(sessionId, ref, { sleepMinutes })
        },
        onPause: async () => {
          const ref = refOf(sessionId)
          if (ref === undefined) return noCurrentGoal
          return await ctx.remote.goals.pause(sessionId, ref)
        },
        onResume: async () => {
          const ref = refOf(sessionId)
          if (ref === undefined) return noCurrentGoal
          return await ctx.remote.goals.resume(sessionId, ref)
        },
        onClear: async () => {
          const ref = refOf(sessionId)
          if (ref === undefined) return noCurrentGoal
          return await ctx.remote.goals.clear(sessionId, ref)
        },
      }
    },
  }, GoalDock))
}
