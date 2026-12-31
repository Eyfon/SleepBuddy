/** File and image actions shared by conversation views and compact receipts. */
import { memo, useMemo, useState } from 'react'
import { FileTypeIcon, IconRightUpOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { FactoryComponentPropsOf } from '@deepseek-ai/dsh-client-ui-slots/client'
import { fileMediaUrl, resolveWorkspacePath, sessionFileAddress } from '@deepseek-ai/dsh-util-workspace-path'
import type { ChatViewInjected } from '../contract/slots.ts'
import css from './ReplyMarkdown.module.css'

type Props = FactoryComponentPropsOf<'conversation.chat.reply.file'>

/** Resolve transcript images relative to the live workspace. */
export function useReplyImages(
  sessionId: Props['sessionId'], directory: string | undefined, hostId: string | undefined,
  fileDrag: ChatViewInjected['fileDrag'], t: Props['t'],
) {
  return useMemo(() => ({
    fileDrag,
    resolve: (path: string) => fileMediaUrl(document.baseURI, resolveWorkspacePath(directory, path)),
    resourceAddress: (path: string) => sessionFileAddress(sessionId, resolveWorkspacePath(directory, path), hostId),
    labels: {
      open: t('image.open'), loading: t('image.loading'), failed: t('image.failed'),
      dialog: t('image.dialog'), close: t('image.close'),
    },
  }), [directory, hostId, t, fileDrag, sessionId])
}

/** A single, session-scoped document opener. Paths never become executable link markup. */
export const ReplyFile = memo(function ReplyFile({ file, openFile, t }: Props) {
  const [failure, setFailure] = useState('')
  const name = file.path.split(/[\\/]/u).at(-1) || file.path
  const open = () => {
    setFailure('')
    void openFile(file.path, file.line === undefined ? undefined : { line: file.line }).catch((error: unknown) => {
      setFailure(error instanceof Error && error.message ? error.message : t('fileOpen.unknown'))
    })
  }
  const dot = name.lastIndexOf('.')
  return <>
    <button type="button" className={css.file} title={file.path} aria-label={name} onClick={open}>
      <FileTypeIcon path={file.path} size={19} />
      <span className={css.name}>{dot > 0 ? name.slice(0, dot) : name}</span>
      {dot > 0 && <span className={css.suffix}>{name.slice(dot)}</span>}
      <IconRightUpOutlineRegular size={14} className={css.open}/>
    </button>
    {failure && <div role="alert" className={css.error}>{failure}</div>}
  </>
})
