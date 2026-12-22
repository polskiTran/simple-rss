import { readerMarkdownText } from '../markdown/markdown-policy.js'
import type { ReaderExtractor } from '../reader/reader-extractor.js'
import { neverReachedPublisher, type Retrieval } from '../upstream/retrieval.js'

const MATERIAL_CHARACTERS = 4_000

const THIN_CHARACTERS = 500

const MATERIAL_MARKDOWN_CHARACTERS = 65_536

export interface GistFeedItem {
  readonly title: string
  readonly link: string | null
  readonly summary: string | null
  readonly feedContentMarkdown: string | null
}

export type MaterialSource = 'feed-content' | 'summary' | 'original-webpage'

export type GistMaterial =
  | { readonly kind: 'material'; readonly source: MaterialSource; readonly text: string }
  | { readonly kind: 'none' }
  | { readonly kind: 'withdrawn' }

type OriginalWebpage =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'withdrawn' }

export class GistMaterials {
  readonly #retrieval: Retrieval
  readonly #extractor: Pick<ReaderExtractor, 'extract'>
  #lastPage: Promise<unknown> = Promise.resolve()

  constructor(options: { readonly retrieval: Retrieval; readonly extractor: Pick<ReaderExtractor, 'extract'> }) {
    this.#retrieval = options.retrieval
    this.#extractor = options.extractor
  }

  async for(item: GistFeedItem, signal: AbortSignal): Promise<GistMaterial> {
    let { source, text } = suppliedByFeed(item)
    if (text.length < THIN_CHARACTERS && item.link) {
      const original = await this.#originalInTurn(item.link, signal)
      if (original.kind === 'withdrawn') return original
      if (original.kind === 'text' && original.text.length > text.length) {
        source = 'original-webpage'
        text = original.text
      }
    }
    if (text === '' || text.length < item.title.length) return { kind: 'none' }
    return { kind: 'material', source, text }
  }

  #originalInTurn(link: string, signal: AbortSignal): Promise<OriginalWebpage> {
    const page = this.#lastPage.then(() => this.#original(link, signal))
    this.#lastPage = page.catch(() => {})
    return page
  }

  async #original(link: string, signal: AbortSignal): Promise<OriginalWebpage> {
    const page = await this.#retrieval.retrieveBytes({ operation: 'gist', url: link, signal })
    if (!page.ok) return { kind: neverReachedPublisher(page) ? 'withdrawn' : 'unavailable' }

    const extraction = await this.#extractor.extract(
      { bytes: page.bytes.buffer, charset: page.charset, url: page.finalUrl },
      'gist',
      signal,
    )
    if (extraction.kind === 'cancelled') return { kind: 'withdrawn' }
    if (extraction.kind !== 'extracted') return { kind: 'unavailable' }
    return { kind: 'text', text: openingOf(readableText(extraction.article.markdown)) }
  }
}

function suppliedByFeed({ feedContentMarkdown, summary }: GistFeedItem): {
  readonly source: MaterialSource
  readonly text: string
} {
  const content = readableText(feedContentMarkdown ?? '')
  return content === ''
    ? { source: 'summary', text: openingOf((summary ?? '').trim()) }
    : { source: 'feed-content', text: openingOf(content) }
}

function readableText(markdown: string): string {
  return readerMarkdownText(markdown.slice(0, MATERIAL_MARKDOWN_CHARACTERS))
}

function openingOf(text: string): string {
  return text.slice(0, MATERIAL_CHARACTERS).toWellFormed()
}
