import { describe, expect, it } from 'vitest'
import { applyReaderMarkdownPolicy, readerMarkdownText } from '../../../src/server/markdown/markdown-policy.js'

const FIGURE = '![a figure](/images/figure.png)'
const BASE_URL = 'https://publisher.example/writing/'

describe('applyReaderMarkdownPolicy image destinations', () => {
  it('keeps the absolute destination when images are preserved', () => {
    expect(applyReaderMarkdownPolicy(FIGURE, { baseUrl: BASE_URL, images: 'preserve' })).toBe(
      '![a figure](https://publisher.example/images/figure.png)',
    )
  })

  it('replaces the destination with the signed one when images are signed', () => {
    const markdown = applyReaderMarkdownPolicy(FIGURE, {
      baseUrl: BASE_URL,
      images: { sign: (url) => `/reader/images?url=${encodeURIComponent(url)}` },
    })

    expect(markdown).toBe('![a figure](/reader/images?url=https%3A%2F%2Fpublisher.example%2Fimages%2Ffigure.png)')
  })
})

describe('applyReaderMarkdownPolicy', () => {
  it('drops what it does not name: raw HTML blocks, definitions and image references', () => {
    const markdown =
      'Before ![figure][one].\n\n<div onclick="steal()">block</div>\n\n[one]: https://a.example/f.png\n\nAfter.'

    expect(applyReaderMarkdownPolicy(markdown, { images: 'preserve' })).toBe('Before .\n\nAfter.')
  })

  it('never pads table cells, so one wide cell cannot widen every row', () => {
    const table = `| a | b |\n| - | - |\n| ${'wide '.repeat(200).trim()} | 1 |\n| 2 | 3 |`

    expect(applyReaderMarkdownPolicy(table, { images: 'preserve' })).toBe(table)
  })
})

describe('readerMarkdownText', () => {
  it('keeps words and punctuation together across emphasis, links and code', () => {
    expect(readerMarkdownText('un*believ*able, [the notes](https://a.example/n), and `run()`.')).toBe(
      'unbelievable, the notes, and run().',
    )
  })

  it('puts each block on its own line, collapses white space, and separates list items and cells', () => {
    expect(
      readerMarkdownText('# Title\n\nfirst  line\\\nsecond\n\n- one\n- two\n\n| a | b |\n| --- | --- |\n| 1 | 2 |'),
    ).toBe('Title\nfirst line second\none two\na b 1 2')
  })

  it('leaves out images and raw HTML', () => {
    expect(readerMarkdownText('![dawn](https://a.example/d.png)\n\n<b>raw</b>\n\n<div>block</div>\n\nafter')).toBe(
      'raw\nafter',
    )
  })
})
