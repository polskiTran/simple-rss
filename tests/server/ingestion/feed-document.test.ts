import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseFeedDocument } from '../../../src/server/ingestion/feed-document.js'

const FIXTURES = join(import.meta.dirname, '../../fixtures/feeds')
const RESOLVED_URL = 'https://feeds.example/feed.xml'

function parseFixture(name: string) {
  return parseFeedDocument(new TextEncoder().encode(readFileSync(join(FIXTURES, name), 'utf-8')), RESOLVED_URL)
}

describe('parseFeedDocument', () => {
  it('normalizes a representative RSS document', () => {
    const parsed = parseFixture('rss-representative.xml')

    expect(parsed.title).toBe('Field Notes')
    expect(parsed.homePageUrl).toBe('https://journal.example/')
    expect(parsed.items).toMatchObject([
      {
        dedupeKey: 'guid:entry-1',
        identityKind: 'guid',
        title: 'First light',
        link: 'https://journal.example/first-light',
        publishedAt: '2026-08-08T07:15:00.000Z',
        imageUrl: 'https://images.example/first-light.jpg',
        summary: 'A clear morning. The post First light appeared first on Field Notes.',
      },
      {
        dedupeKey: 'link:https://feeds.example/relative-path',
        identityKind: 'link',
        title: 'No stable id',
        link: 'https://feeds.example/relative-path',
        publishedAt: '2026-08-07T12:00:00.000Z',
        imageUrl: null,
        summary: 'Falls back to its link.',
      },
    ])
  })

  it('normalizes a representative Atom document to the identical shape', () => {
    const parsed = parseFixture('atom-representative.xml')

    expect(parsed.title).toBe('Atom Letters')
    expect(parsed.homePageUrl).toBe('https://atom.example/')
    expect(parsed.items).toMatchObject([
      {
        dedupeKey: 'guid:tag:atom.example,2026:one',
        identityKind: 'guid',
        title: 'One letter',
        link: 'https://feeds.example/letters/one',
        publishedAt: '2026-08-08T07:15:00.000Z',
        imageUrl: 'https://images.example/one.jpg',
        summary: 'Kept as plain text.',
      },
      {
        dedupeKey: 'guid:tag:atom.example,2026:two',
        identityKind: 'guid',
        title: 'Two',
        link: 'https://atom.example/letters/two',
        publishedAt: '2026-08-07T20:00:00.000Z',
        imageUrl: null,
        summary: 'Content stands in for a missing summary.',
      },
    ])
  })

  it('accepts a namespace-prefixed Atom document', () => {
    const parsed = parseFixture('atom-namespaced.xml')

    expect(parsed.title).toBe('Prefixed Letters')
    expect(parsed.homePageUrl).toBe('https://prefixed.example/')
    expect(parsed.items).toMatchObject([
      {
        dedupeKey: 'guid:tag:prefixed.example,2026:one',
        identityKind: 'guid',
        title: 'Prefixed entry',
        link: 'https://prefixed.example/one',
        publishedAt: '2026-08-08T06:00:00.000Z',
        imageUrl: null,
        summary: 'Namespace prefixes change nothing.',
      },
    ])
  })

  it('normalizes an RDF-shaped RSS 1.0 document to the same shape', () => {
    const xml = `<?xml version="1.0"?>
      <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
               xmlns="http://purl.org/rss/1.0/"
               xmlns:dc="http://purl.org/dc/elements/1.1/">
        <channel rdf:about="${RESOLVED_URL}">
          <title>RDF Notes</title>
          <link>https://rdf.example/journal</link>
        </channel>
        <item rdf:about="https://rdf.example/one">
          <title>RDF item</title>
          <link>https://rdf.example/one</link>
          <dc:date>2026-08-08T06:00:00Z</dc:date>
        </item>
      </rdf:RDF>`
    const parsed = parseFeedDocument(new TextEncoder().encode(xml), RESOLVED_URL)

    expect(parsed.title).toBe('RDF Notes')
    expect(parsed.homePageUrl).toBe('https://rdf.example/journal')
    expect(parsed.items).toMatchObject([
      {
        dedupeKey: 'link:https://rdf.example/one',
        identityKind: 'link',
        title: 'RDF item',
        link: 'https://rdf.example/one',
        publishedAt: '2026-08-08T06:00:00.000Z',
      },
    ])
  })

  it.each(['rss-missing-optional.xml', 'atom-missing-optional.xml'])(
    'keeps %s usable when every optional field is missing',
    (name) => {
      const parsed = parseFixture(name)

      expect(parsed.title).toBe('feeds.example')
      expect(parsed.items).toHaveLength(1)
      expect(parsed.items[0]).toMatchObject({
        identityKind: 'content',
        title: 'Only a title',
        link: null,
        publishedAt: null,
        imageUrl: null,
        summary: null,
      })
      expect(parsed.items[0]?.dedupeKey).toMatch(/^content:[0-9a-f]{64}$/)
    },
  )

  it.each(['rss-self-link.xml', 'atom-self-link.xml'])(
    'reads no home page from %s, which declares only the Feed URL itself',
    (name) => {
      expect(parseFixture(name).homePageUrl).toBeNull()
    },
  )

  it.each(['rss-missing-optional.xml', 'atom-missing-optional.xml'])(
    'reads no home page from %s, which declares none',
    (name) => {
      expect(parseFixture(name).homePageUrl).toBeNull()
    },
  )

  it('resolves a relative home page against the resolved Feed URL', () => {
    expect(parseFixture('rss-relative-home-page.xml').homePageUrl).toBe('https://feeds.example/about')
  })

  it.each(['http://feeds.example/feed.xml', 'https://feeds.example/feed.xml/'])(
    'reads no home page from a Feed declaring %s, a redirect variant of its own URL',
    (declared) => {
      const xml = `<?xml version="1.0"?>
        <rss version="2.0"><channel><title>Moved</title><link>${declared}</link></channel></rss>`
      expect(parseFeedDocument(new TextEncoder().encode(xml), RESOLVED_URL).homePageUrl).toBeNull()
    },
  )

  it('reads no home page from a Feed declaring the URL it was reached by before a redirect', () => {
    const entered = 'https://feedproxy.example/feed'
    const xml = `<?xml version="1.0"?>
      <rss version="2.0"><channel><title>Proxied</title><link>${entered}</link></channel></rss>`
    expect(parseFeedDocument(new TextEncoder().encode(xml), RESOLVED_URL, [entered]).homePageUrl).toBeNull()
  })

  it('reads the item link from a permalink guid when the RSS item declares none', () => {
    const xml = `<?xml version="1.0"?>
      <rss version="2.0"><channel>
        <title>TLDR AI Feed</title>
        <link>https://bullrich.dev/tldr-rss/</link>
        <item>
          <title>Dessa</title>
          <guid isPermaLink="true">https://block.xyz/dessa?utm_source=tldrai&amp;utm_medium=rss</guid>
          <description>A conversational model. No markup.</description>
        </item>
        <item>
          <title>Voice</title>
          <guid isPermaLink="true">http://cloud.livekit.io/</guid>
          <description>Plain text.</description>
        </item>
        <item>
          <title>Default</title>
          <guid>https://journal.example/default</guid>
        </item>
      </channel></rss>`
    const parsed = parseFeedDocument(new TextEncoder().encode(xml), RESOLVED_URL)

    expect(parsed.homePageUrl).toBe('https://bullrich.dev/tldr-rss/')
    expect(parsed.items).toMatchObject([
      {
        title: 'Dessa',
        link: 'https://block.xyz/dessa?utm_source=tldrai&utm_medium=rss',
        dedupeKey: 'guid:https://block.xyz/dessa?utm_source=tldrai&utm_medium=rss',
        identityKind: 'guid',
      },
      {
        title: 'Voice',
        link: 'http://cloud.livekit.io/',
        dedupeKey: 'guid:http://cloud.livekit.io/',
        identityKind: 'guid',
      },
      {
        title: 'Default',
        link: 'https://journal.example/default',
        dedupeKey: 'guid:https://journal.example/default',
        identityKind: 'guid',
      },
    ])
  })

  it('reads no item link from a guid that is not an absolute http(s) permalink', () => {
    const xml = `<?xml version="1.0"?>
      <rss version="2.0"><channel><title>Notes</title>
        <item><title>Flagged off</title><guid isPermaLink="false">https://journal.example/not-a-link</guid></item>
        <item><title>Opaque</title><guid>entry-1</guid></item>
        <item><title>Relative</title><guid isPermaLink="true">/posts/one</guid></item>
        <item><title>Other scheme</title><guid isPermaLink="true">urn:uuid:123</guid></item>
      </channel></rss>`
    const parsed = parseFeedDocument(new TextEncoder().encode(xml), RESOLVED_URL)

    expect(parsed.items.map((item) => item.link)).toEqual([null, null, null, null])
    expect(parsed.items[0]).toMatchObject({
      identityKind: 'guid',
      dedupeKey: 'guid:https://journal.example/not-a-link',
    })
  })

  it('reads no item link from an Atom id, even when that id is an http URL', () => {
    const xml = `<?xml version="1.0"?>
      <feed xmlns="http://www.w3.org/2005/Atom"><title>Letters</title>
        <entry><id>https://atom.example/letters/one</id><title>One</title></entry>
      </feed>`
    const [item] = parseFeedDocument(new TextEncoder().encode(xml), RESOLVED_URL).items

    expect(item).toMatchObject({
      link: null,
      dedupeKey: 'guid:https://atom.example/letters/one',
      identityKind: 'guid',
    })
  })

  it('keeps a usable item link when a permalink guid names a different url', () => {
    const xml = `<?xml version="1.0"?>
      <rss version="2.0"><channel><title>Notes</title>
        <item>
          <title>Has both</title>
          <link>https://journal.example/post#section</link>
          <guid isPermaLink="true">https://other.example/post</guid>
        </item>
      </channel></rss>`
    const [item] = parseFeedDocument(new TextEncoder().encode(xml), RESOLVED_URL).items

    expect(item).toMatchObject({
      link: 'https://journal.example/post',
      dedupeKey: 'guid:https://other.example/post',
      identityKind: 'guid',
    })
  })

  it('reads the Discussion an RSS item declares in <comments>, as Hacker News and Lobsters do', () => {
    const xml = `<?xml version="1.0"?>
      <rss version="2.0"><channel><title>Aggregator</title>
        <item><title>Story</title><link>https://blog.example/post</link>
          <comments>https://news.example/item?id=1</comments></item>
      </channel></rss>`
    const [item] = parseFeedDocument(new TextEncoder().encode(xml), RESOLVED_URL).items
    expect(item?.discussionUrl).toBe('https://news.example/item?id=1')
  })

  it('reads the Discussion an Atom entry declares as an HTML replies link', () => {
    const xml = `<?xml version="1.0"?>
      <feed xmlns="http://www.w3.org/2005/Atom"><title>Threaded</title>
        <entry><id>one</id><title>One</title><link href="https://blog.example/one"/>
          <link rel="replies" type="application/atom+xml" href="https://blog.example/one/comments.xml"/>
          <link rel="replies" type="text/html" href="https://forum.example/t/one"/></entry>
      </feed>`
    const [item] = parseFeedDocument(new TextEncoder().encode(xml), RESOLVED_URL).items
    expect(item?.discussionUrl).toBe('https://forum.example/t/one')
  })

  it('reads no Discussion when it is the item page itself, as WordPress declares it', () => {
    const xml = `<?xml version="1.0"?>
      <rss version="2.0"><channel><title>Blog</title>
        <item><title>Post</title><link>https://blog.example/post/</link>
          <comments>https://blog.example/post/#respond</comments></item>
      </channel></rss>`
    const [item] = parseFeedDocument(new TextEncoder().encode(xml), RESOLVED_URL).items
    expect(item?.discussionUrl).toBeNull()
  })

  it('gives entries without any stable ID the same content fingerprint in both formats', () => {
    const [rssItem] = parseFixture('rss-missing-optional.xml').items
    const [atomItem] = parseFixture('atom-missing-optional.xml').items
    expect(rssItem?.dedupeKey).toBe(atomItem?.dedupeKey)
  })

  it.each([
    [
      'a CDATA section',
      '<description><![CDATA[<!DOCTYPE html><html><body><p>Hello.</p></body></html>]]></description>',
    ],
    ['a comment', '<!-- <!ENTITY old "x"> --><description>Hello.</description>'],
  ])('reads a Feed that only quotes a declaration in %s', (_place, content) => {
    const xml = `<rss version="2.0"><channel><title>Letters</title><item><guid>1</guid>${content}</item></channel></rss>`
    const [item] = parseFeedDocument(new TextEncoder().encode(xml), RESOLVED_URL).items

    expect(item?.summary).toBe('Hello.')
  })

  it.each([
    ['after a closed comment', '<!-- note --><!DOCTYPE rss>'],
    ['after an unclosed CDATA section', '<![CDATA[ <!DOCTYPE rss>'],
    ['in lower case', '<!doctype rss>'],
  ])('refuses a declaration %s', (_place, declaration) => {
    const xml = `${declaration}<rss version="2.0"><channel><title>Letters</title></channel></rss>`

    expect(() => parseFeedDocument(new TextEncoder().encode(xml), RESOLVED_URL)).toThrowError(
      expect.objectContaining({ code: 'unsupported_feed' }),
    )
  })

  it('rejects a malformed document as malformed_feed', () => {
    expect(() => parseFixture('malformed.xml')).toThrowError(
      expect.objectContaining({ name: 'FeedDocumentError', code: 'malformed_feed' }),
    )
  })

  it('rejects XML that is not a Feed as unsupported_feed', () => {
    expect(() => parseFixture('not-a-feed.xml')).toThrowError(
      expect.objectContaining({ name: 'FeedDocumentError', code: 'unsupported_feed' }),
    )
  })
})
