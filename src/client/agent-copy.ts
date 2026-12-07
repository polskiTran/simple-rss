import { READER_IMAGE_PATH, type ReaderItem } from '../shared/api.js'

export interface AgentCopyBody {
  readonly markdown: string
  readonly truncated: boolean
}

const PROXIED_IMAGE = new RegExp(`${READER_IMAGE_PATH}\\?((?:\\\\.|[^\\s()\\\\])*)`, 'g')

export function agentCopy(item: Pick<ReaderItem, 'title' | 'link' | 'summary'>, body: AgentCopyBody | undefined) {
  const fullTextAt = item.link ? ' The full article is at the Original webpage.' : ''
  const note = !body
    ? `Only the summary could be read.${fullTextAt}`
    : body.truncated
      ? `The Feed shortened this article.${fullTextAt}`
      : undefined
  const text = body ? withOriginalImages(body.markdown) : item.summary
  return [`# ${item.title}`, item.link && `Original webpage: ${item.link}`, note, text].filter(Boolean).join('\n\n')
}

function withOriginalImages(markdown: string) {
  return markdown.replace(PROXIED_IMAGE, (proxied, query: string) => {
    const original = new URLSearchParams(query.replaceAll(/\\(.)/g, '$1')).get('url')
    return original ? original.replaceAll(/[()]/g, '\\$&') : proxied
  })
}
