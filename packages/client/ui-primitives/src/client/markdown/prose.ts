/** Collect readable paragraphs and local destinations in the same GFM pass. */
import type { Nodes, Root } from 'mdast'
import { isExplicitFilePath, parseFileLink } from './file-link.ts'

export interface ProseFile {
  path: string
  line?: number
  label: string
  section: string
  image: boolean
}

/** Ignore examples, quotes, struck text and unchecked items, including their links. */
export function readProse(root: Root, onFile?: (file: ProseFile) => void): string {
  const definitions = new Map<string, string>()
  for (const node of root.children) {
    if (node.type === 'definition' && !definitions.has(node.identifier)) definitions.set(node.identifier, node.url)
  }
  const lines: string[] = []
  let section = ''
  function collect(url: string, label: string, image: boolean): boolean {
    const file = parseFileLink(url)
    if (!file || !/\.[\p{L}\d][\p{L}\d_-]{0,20}$/u.test(file.path)) return false
    onFile?.({ ...file, label, image, section })
    return true
  }
  function visit(node: Nodes): string {
    switch (node.type) {
      case 'definition': case 'code': case 'blockquote': case 'delete': case 'html':
        return ''
      case 'listItem':
        if (node.checked !== false) node.children.forEach(visit)
        return ''
      case 'heading':
        section = node.children.map(visit).join('').trim()
        return ''
      case 'paragraph': {
        const value = node.children.map(visit).join('').trim()
        const only = node.children.length === 1 ? node.children[0] : undefined
        if (only?.type === 'text' && isExplicitFilePath(value) && collect(value, '', false)) return ''
        if (value && (only?.type === 'strong' || (value.length <= 32 && /[:：]$/u.test(value)))) section = value
        if (value) lines.push(value)
        return ''
      }
      case 'break': return '\n'
      case 'text': return node.value
      case 'inlineCode':
        return isExplicitFilePath(node.value) && collect(node.value, '', false) ? '' : node.value
      case 'image': case 'imageReference':
        collect(node.type === 'image' ? node.url : definitions.get(node.identifier) ?? '', node.alt ?? '', true)
        return ''
      case 'link': case 'linkReference': {
        const label = node.children.map(visit).join('').trim()
        const url = node.type === 'link' ? node.url : definitions.get(node.identifier) ?? ''
        return collect(url, label, false) || label === url ? '' : label
      }
      default:
        return 'children' in node ? node.children.map(visit).join('') : ''
    }
  }
  visit(root)
  return lines.join('\n')
}
