import { describe, expect, it } from 'vitest'
import { extractArticle } from '../../../src/server/reader/extract-article.js'

const PROSE = Array.from(
  { length: 12 },
  (_, index) =>
    `<p>Paragraph ${index} keeps the argument moving with a sentence long enough to count as article text.</p>`,
).join('')

async function markdownOf(html: string): Promise<string> {
  const { article } = await extractArticle({
    bytes: new TextEncoder().encode(
      `<!doctype html><html><head><title>T</title></head><body><article><h1>T</h1>${PROSE}${html}${PROSE}</article></body></html>`,
    ),
    url: 'https://publisher.example/post',
    signImageUrl: (url) => url,
  })
  return article?.markdown ?? ''
}

describe('an extracted article', () => {
  it('keeps lines of a table cell apart', async () => {
    const table =
      '<table><tr><th>Who</th><th>Day</th></tr><tr><td>Adults $10<br>Children $5</td><td>Any</td></tr></table>'
    expect(await markdownOf(table)).toContain('Adults $10 Children $5')
  })

  it('keeps a superscript apart from the number it raises', async () => {
    expect(await markdownOf('<p>It takes at least 10<sup>36,534</sup> steps.</p>')).toContain('10 36,534 steps')
  })

  it('keeps a formula holding literal text a formula', async () => {
    const formula =
      '<p>See <math><semantics><mi>x</mi><annotation encoding="application/x-tex">f[x](y) = \\text{if } a</annotation></semantics></math> here.</p>'
    expect(await markdownOf(formula)).toMatch(/\$\$f\[x\] ?\(y\) = \\text\{if \} a\$\$ here/)
  })
})
