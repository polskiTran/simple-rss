import type {
  BlockContent,
  Blockquote,
  Code,
  Heading,
  Image,
  Link,
  List,
  ListItem,
  Nodes,
  Paragraph,
  PhrasingContent,
  Root,
  RootContent,
  Table,
  TableCell,
  TableRow,
} from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmTableFromMarkdown, gfmTableToMarkdown } from 'mdast-util-gfm-table'
import { mathFromMarkdown, mathToMarkdown } from 'mdast-util-math'
import { toMarkdown } from 'mdast-util-to-markdown'
import { gfmTable } from 'micromark-extension-gfm-table'
import { math } from 'micromark-extension-math'

const PARSER_OPTIONS = {
  extensions: [gfmTable(), math({ singleDollarTextMath: false })],
  mdastExtensions: [gfmTableFromMarkdown(), mathFromMarkdown()],
}

const SERIALIZER_OPTIONS = {
  bullet: '-' as const,
  emphasis: '*' as const,
  extensions: [gfmTableToMarkdown({ tablePipeAlign: false }), mathToMarkdown({ singleDollarTextMath: false })],
  fence: '`' as const,
  fences: true,
  listItemIndent: 'one' as const,
  resourceLink: true,
  rule: '-' as const,
  strong: '*' as const,
}

const LINE_BREAK_TAG = /^<br\s*\/?>$/i
const RAISED_OR_LOWERED_TEXT_START = /^<su[pb]>$/i

const CODE_LANGUAGE = /^[\w+#.-]+$/u

export interface ReaderMarkdownPolicyOptions {
  readonly baseUrl?: string
  readonly images: 'preserve' | { readonly sign: (url: string) => string }
}

export function applyReaderMarkdownPolicy(markdown: string, options: ReaderMarkdownPolicyOptions): string {
  const parsed = fromMarkdown(markdown, PARSER_OPTIONS)
  return serializeReaderMarkdown(readerMarkdownTree(parsed, options))
}

function policyBlocks(nodes: readonly RootContent[], context: ReaderMarkdownPolicyOptions): BlockContent[] {
  return nodes.flatMap((node) => policyBlock(node, context))
}

function policyBlock(node: RootContent, context: ReaderMarkdownPolicyOptions): BlockContent[] {
  switch (node.type) {
    case 'paragraph': {
      const children = policyPhrasing(node.children, context)
      return children.length === 0 ? [] : [{ type: 'paragraph', children } satisfies Paragraph]
    }
    case 'heading': {
      const children = policyPhrasing(node.children, context)
      return children.length === 0 ? [] : [{ type: 'heading', depth: node.depth, children } satisfies Heading]
    }
    case 'blockquote': {
      const children = policyBlocks(node.children, context)
      return children.length === 0 ? [] : [{ type: 'blockquote', children } satisfies Blockquote]
    }
    case 'list':
      return policyList(node, context)
    case 'code': {
      const language = node.lang?.trim()
      const code: Code = {
        type: 'code',
        value: node.value,
        ...(language && CODE_LANGUAGE.test(language) ? { lang: language } : {}),
      }
      return [code]
    }
    case 'thematicBreak':
      return [{ type: 'thematicBreak' }]
    case 'table':
      return policyTable(node, context)
    case 'math':
      return [{ type: 'math', value: node.value }]
    default:
      return []
  }
}

function policyList(node: List, context: ReaderMarkdownPolicyOptions): BlockContent[] {
  const children = node.children.flatMap((item) => policyListItem(item, context))
  if (children.length === 0) return []

  const list: List = {
    type: 'list',
    ordered: node.ordered ?? false,
    spread: node.spread ?? false,
    children,
    ...(node.start !== null && node.start !== undefined ? { start: node.start } : {}),
  }
  return [list]
}

function policyListItem(node: ListItem, context: ReaderMarkdownPolicyOptions): ListItem[] {
  const children = policyBlocks(node.children, context)
  return children.length === 0 ? [] : [{ type: 'listItem', spread: node.spread ?? false, children } satisfies ListItem]
}

function policyTable(node: Table, context: ReaderMarkdownPolicyOptions): BlockContent[] {
  const children = node.children.map(
    (row) =>
      ({
        type: 'tableRow',
        children: row.children.map(
          (cell) =>
            ({
              type: 'tableCell',
              children: policyPhrasing(cell.children, context),
            }) satisfies TableCell,
        ),
      }) satisfies TableRow,
  )
  if (children.length === 0) return []

  const table: Table = {
    type: 'table',
    children,
    ...(node.align ? { align: [...node.align] } : {}),
  }
  return [table]
}

function policyPhrasing(nodes: readonly PhrasingContent[], context: ReaderMarkdownPolicyOptions): PhrasingContent[] {
  return nodes.flatMap((node) => policyPhrase(node, context))
}

function policyPhrase(node: PhrasingContent, context: ReaderMarkdownPolicyOptions): PhrasingContent[] {
  switch (node.type) {
    case 'text':
      return [{ type: 'text', value: node.value }]
    case 'break':
      return [{ type: 'break' }]
    case 'inlineCode':
      return [{ type: 'inlineCode', value: node.value }]
    case 'inlineMath':
      return [{ type: 'inlineMath', value: node.value }]
    case 'html':
      return LINE_BREAK_TAG.test(node.value) || RAISED_OR_LOWERED_TEXT_START.test(node.value)
        ? [{ type: 'text', value: ' ' }]
        : []
    case 'emphasis': {
      const children = policyPhrasing(node.children, context)
      return children.length === 0 ? [] : [{ type: 'emphasis', children }]
    }
    case 'strong': {
      const children = policyPhrasing(node.children, context)
      return children.length === 0 ? [] : [{ type: 'strong', children }]
    }
    case 'delete':
    case 'linkReference':
      return policyPhrasing(node.children, context)
    case 'link':
      return policyLink(node, context)
    case 'image':
      return policyImage(node, context)
    default:
      return []
  }
}

function policyLink(node: Link, context: ReaderMarkdownPolicyOptions): PhrasingContent[] {
  const children = policyPhrasing(node.children, context)
  if (children.length === 0) return []

  const url = absoluteHttpUrl(node.url, context.baseUrl)
  if (!url) return children

  const link: Link = {
    type: 'link',
    url: url.href,
    children,
    ...(node.title ? { title: node.title } : {}),
  }
  return [link]
}

function policyImage(node: Image, context: ReaderMarkdownPolicyOptions): PhrasingContent[] {
  const alt = node.alt?.trim() ?? ''
  const url = absoluteHttpUrl(node.url, context.baseUrl)
  if (!url || url.username || url.password) return []

  const image: Image = {
    type: 'image',
    url: context.images === 'preserve' ? url.href : context.images.sign(url.href),
    alt,
    ...(node.title ? { title: node.title } : {}),
  }
  return [image]
}

function absoluteHttpUrl(candidate: string, baseUrl: string | undefined): URL | undefined {
  try {
    const url = new URL(candidate, baseUrl)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : undefined
  } catch {
    return undefined
  }
}

const UNBROKEN_TEXT: ReadonlySet<Nodes['type']> = new Set([
  'paragraph',
  'heading',
  'tableCell',
  'emphasis',
  'strong',
  'delete',
  'link',
  'linkReference',
])

export function readerMarkdownText(markdown: string): string {
  return fromMarkdown(markdown, PARSER_OPTIONS)
    .children.map((block) => textOf(block).replace(/\s+/g, ' ').trim())
    .filter((text) => text !== '')
    .join('\n')
}

function textOf(node: Nodes): string {
  if (node.type === 'html') return ''
  if (node.type === 'break') return ' '
  if ('value' in node) return node.value
  if ('children' in node) return node.children.map(textOf).join(UNBROKEN_TEXT.has(node.type) ? '' : ' ')
  return ''
}

export function readerMarkdownTree(root: Root, options: ReaderMarkdownPolicyOptions): Root {
  return { type: 'root', children: policyBlocks(root.children, options) }
}

export function serializeReaderMarkdown(root: Root): string {
  return toMarkdown(root, SERIALIZER_OPTIONS).trim()
}
