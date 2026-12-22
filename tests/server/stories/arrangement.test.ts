import { describe, expect, it } from 'vitest'
import { arrangementOf, type SortingAnswer } from '../../../src/server/stories/arrangement.js'

const PUBLISHERS = new Map([
  [1, 'a.example'],
  [2, 'b.example'],
  [3, 'a.example'],
  [4, 'c.example'],
])

const RIVERS = { id: 7, name: 'Rivers' }
const HARDWARE = { id: 9, name: 'Hardware' }

const story = (topic: string, items: number[], sentence = '') => ({ topic, items, sentence })
const arranged = (answer: SortingAnswer, current = [RIVERS, HARDWARE]) => arrangementOf(answer, PUBLISHERS, current)
const placedIn = (answer: SortingAnswer) =>
  arranged(answer).map(({ name, stories }) => [name, stories.map(({ feedItemIds }) => feedItemIds)])

describe('checking a sorting answer', () => {
  it('ignores an ID it was not sent, and drops a Story and a Topic left empty', () => {
    const topics = [
      { id: 'x', name: 'Maths' },
      { id: 'y', name: 'Music' },
    ]
    expect(
      placedIn({ topics, stories: [story('x', [1, 99, 1.5]), story('x', [98]), story('y', [97]), story('y', [])] }),
    ).toEqual([['Maths', [[1]]]])
  })

  it('keeps the first place of a repeated ID, within a Story and between two', () => {
    const topics = [
      { id: 'x', name: 'Maths' },
      { id: 'y', name: 'Music' },
    ]
    expect(placedIn({ topics, stories: [story('x', [1, 1, 2]), story('y', [2, 3])] })).toEqual([
      ['Maths', [[1, 2]]],
      ['Music', [[3]]],
    ])
  })

  it('leaves entries under a Topic that does not exist unplaced, unless they have a place later', () => {
    expect(
      placedIn({ topics: [{ id: 'x', name: 'Maths' }], stories: [story('nowhere', [1, 2]), story('x', [2])] }),
    ).toEqual([['Maths', [[2]]]])
  })

  it('keeps the ID and stored name of a Topic returned with its current ID', () => {
    expect(arranged({ topics: [{ id: 't7', name: 'Streams' }], stories: [story('t7', [1])] })).toMatchObject([
      { currentId: 7, name: 'Rivers' },
    ])
  })

  it('places entries under a current Topic the answer uses without listing', () => {
    expect(arranged({ topics: [], stories: [story('t9', [1])] })).toMatchObject([{ currentId: 9, name: 'Hardware' }])
  })

  it('merges Topics of one name ignoring case, and lets the current one win', () => {
    const answer = {
      topics: [
        { id: 'x', name: ' RIVERS ' },
        { id: 'y', name: 'École du soir' },
        { id: 'z', name: 'ÉCOLE  DU SOIR' },
        { id: 't7', name: 'Rivers' },
      ],
      stories: [story('x', [1]), story('y', [2]), story('z', [3]), story('t7', [4])],
    }
    expect(arranged(answer)).toMatchObject([
      { currentId: 7, name: 'Rivers', stories: [{ feedItemIds: [1] }, { feedItemIds: [4] }] },
      { currentId: null, name: 'École du soir', stories: [{ feedItemIds: [2] }, { feedItemIds: [3] }] },
    ])
  })

  it.each([
    ['trimmed, with its spaces collapsed', ' Pure \n\t maths\u0000 ', 'Pure maths'],
    ['kept at 80 characters', 'x'.repeat(80), 'x'.repeat(80)],
    ['no Topic at 81 characters', 'x'.repeat(81), undefined],
    ['no Topic when empty', ' \n ', undefined],
  ])('a new Topic’s name is %s', (_, given, kept) => {
    const [topic] = arranged({ topics: [{ id: 'x', name: given }], stories: [story('x', [1])] })
    expect(topic?.name).toBe(kept)
  })

  it.each([
    ['kept for two publishers', [1, 2], 'Both cover it.', 'Both cover it.'],
    ['dropped for one publisher', [1, 3], 'Both cover it.', null],
    ['dropped when an invented ID made the second publisher', [1, 99], 'Both cover it.', null],
    ['none when empty', [1, 2], '  ', null],
    ['kept at 300 characters', [1, 2], 'x'.repeat(300), 'x'.repeat(300)],
    ['dropped at 301 characters', [1, 2], 'x'.repeat(301), null],
  ])('a sentence is %s', (_, items, given, kept) => {
    const [topic] = arranged({ topics: [{ id: 'x', name: 'Maths' }], stories: [story('x', items, given)] })
    expect(topic?.stories[0]?.sentence).toBe(kept)
  })

  it('places every sent entry at most once, under Topics of distinct names, whatever is answered', () => {
    let seed = 20261222
    const below = (limit: number) => {
      seed = (seed * 48_271) % 2_147_483_647
      return seed % limit
    }
    const many = (limit: number) => Array.from({ length: below(limit) })
    const names = [
      'Rivers',
      'rivers',
      ' RIVERS',
      'Hardware',
      'Maths',
      'maths ',
      '',
      'x'.repeat(81),
      'a\ud800',
      'a\ud801',
    ]
    const keys = ['t7', 't9', 't1', 'x', 'y', '']
    const sent = new Set(PUBLISHERS.keys())
    let placements = 0

    for (let round = 0; round < 3_000; round += 1) {
      const answer = {
        topics: many(8).map(() => ({ id: keys[below(keys.length)]!, name: names[below(names.length)]! })),
        stories: many(8).map(() =>
          story(
            keys[below(keys.length)]!,
            many(6).map(() => below(7)),
            'Said.',
          ),
        ),
      }
      const topics = arranged(answer)
      const placed = topics.flatMap(({ stories }) => stories.flatMap(({ feedItemIds }) => feedItemIds))
      placements += placed.length
      expect(new Set(placed).size).toBe(placed.length)
      expect(placed.every((id) => sent.has(id))).toBe(true)
      expect(new Set(topics.map(({ name }) => name.toLowerCase())).size).toBe(topics.length)
      expect(topics.every(({ stories }) => stories.every(({ feedItemIds }) => feedItemIds.length > 0))).toBe(true)
    }
    expect(placements).toBeGreaterThan(3_000)
  })
})
