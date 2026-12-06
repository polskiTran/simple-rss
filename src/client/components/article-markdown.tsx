import { createMathPlugin } from '@streamdown/math'
import type { Element, Root, RootContent } from 'hast'
import 'katex/dist/katex.min.css'
import { type ComponentProps, type MouseEvent, useState } from 'react'
import { Streamdown, type Components, type PluginConfig, defaultRehypePlugins } from 'streamdown'
import { READER_IMAGE_PATH } from '../../shared/api.js'
import { articleCode } from './article-code.js'

export function ArticleMarkdown({ markdown }: { readonly markdown: string }) {
  return (
    <Streamdown
      className="article-body"
      mode="static"
      plugins={PLUGINS}
      rehypePlugins={REHYPE_PLUGINS}
      components={COMPONENTS}
      controls={false}
    >
      {markdown}
    </Streamdown>
  )
}

const PLUGINS: PluginConfig = {
  code: articleCode,
  math: createMathPlugin({ singleDollarTextMath: false }),
}

const { raw, ...keptRehypePlugins } = defaultRehypePlugins
const REHYPE_PLUGINS = [...Object.values(keptRehypePlugins), shiftHeadings, joinFootnotes]

function shiftHeadings() {
  return (tree: Root): void => {
    visitElements(tree, (element) => {
      const level = /^h([1-5])$/.exec(element.tagName)?.[1]
      if (level) element.tagName = `h${Number(level) + 1}`
    })
  }
}

const CLOBBER_PREFIX = 'user-content-'

function joinFootnotes() {
  return (tree: Root): void => {
    visitElements(tree, (element) => {
      const { id } = element.properties
      if (typeof id === 'string' && id.startsWith(CLOBBER_PREFIX.repeat(2))) {
        element.properties.id = id.slice(CLOBBER_PREFIX.length)
      }
    })
  }
}

function visitElements(node: Root | RootContent, visit: (element: Element) => void): void {
  if (node.type === 'element') visit(node)
  if ('children' in node) for (const child of node.children) visitElements(child, visit)
}

// SAFETY: Streamdown calls these overrides with the intrinsic element props
// named by each key; its public `Components` type erases that key-to-props link.
const COMPONENTS = {
  strong: 'strong',
  h2: 'h2',
  h3: 'h3',
  h4: 'h4',
  h5: 'h5',
  h6: 'h6',
  ul: 'ul',
  ol: 'ol',
  li: 'li',
  blockquote: 'blockquote',
  hr: 'hr',
  sup: 'sup',
  table: ArticleTable,
  thead: 'thead',
  tbody: 'tbody',
  tr: 'tr',
  th: 'th',
  td: 'td',
  a: ArticleLink,
  img: ArticleImage,
} as Components

function ArticleTable({ children }: ComponentProps<'table'>) {
  return (
    <div className="article-table">
      <table>{children}</table>
    </div>
  )
}

function ArticleLink({ href, id, children }: ComponentProps<'a'>) {
  if (href?.startsWith(`#${CLOBBER_PREFIX}`)) {
    return (
      <a className="article-anchor" href={href} id={id} onClick={scrollToTarget}>
        {children}
      </a>
    )
  }
  if (!isSafeDestination(href)) return <>{children}</>

  return (
    <a className="article-link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  )
}

function scrollToTarget(event: MouseEvent<HTMLAnchorElement>) {
  event.preventDefault()
  document.getElementById(event.currentTarget.hash.slice(1))?.scrollIntoView({ block: 'start' })
}

function ArticleImage({ src, alt = '' }: ComponentProps<'img'>) {
  const [failed, setFailed] = useState(false)

  if (typeof src !== 'string' || !src.startsWith(`${READER_IMAGE_PATH}?`)) return <>{alt}</>
  if (failed) return <span className="article-image-fallback">{alt || 'image unavailable'}</span>

  return (
    <img
      className="article-image"
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  )
}

function isSafeDestination(href: string | undefined): href is string {
  try {
    const url = new URL(href ?? '')
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}
