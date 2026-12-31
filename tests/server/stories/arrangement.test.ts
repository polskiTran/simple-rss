import { describe, expect, it } from 'vitest'
import { arrangementOf, resolveBriefing, type SortingAnswer } from '../../../src/server/stories/arrangement.js'

const SENT = new Set([1, 2, 3, 4])

const RIVERS = { id: 7, name: 'Rivers' }
const HARDWARE = { id: 9, name: 'Hardware' }

const answerOf = (partial: Partial<SortingAnswer>): SortingAnswer => ({
  overview: '',
  topics: [],
  developing: [],
  standouts: [],
  ...partial,
})

const arranged = (partial: Partial<SortingAnswer>, current = [RIVERS, HARDWARE]) =>
  arrangementOf(answerOf(partial), SENT, current)

const placedIn = (partial: Partial<SortingAnswer>) =>
  arranged(partial).topics.map(({ name, feedItemIds }) => [name, feedItemIds])

describe('checking a sorting answer', () => {
  it('ignores an ID it was not sent, and drops a Topic left empty', () => {
    expect(
      placedIn({
        topics: [
          { id: 'x', name: 'Maths', briefing: '', items: [1, 99, 1.5] },
          { id: 'y', name: 'Music', briefing: '', items: [97] },
          { id: 'z', name: 'Empty', briefing: '', items: [] },
        ],
      }),
    ).toEqual([['Maths', [1]]])
  })

  it('keeps the first place of a repeated ID, within a Topic and between two', () => {
    expect(
      placedIn({
        topics: [
          { id: 'x', name: 'Maths', briefing: '', items: [1, 1, 2] },
          { id: 'y', name: 'Music', briefing: '', items: [2, 3] },
        ],
      }),
    ).toEqual([
      ['Maths', [1, 2]],
      ['Music', [3]],
    ])
  })

  it('keeps the ID and stored name of a Topic returned with its current ID', () => {
    expect(
      arranged({ topics: [{ id: 't7', name: 'Streams', briefing: 'Water rose [[1]].', items: [1] }] }).topics,
    ).toMatchObject([{ currentId: 7, name: 'Rivers', briefing: 'Water rose [[1]].', feedItemIds: [1] }])
  })

  it('merges Topics of one name ignoring case, and lets the current one win', () => {
    const result = arranged({
      topics: [
        { id: 'x', name: ' RIVERS ', briefing: 'First.', items: [1] },
        { id: 'y', name: 'École du soir', briefing: 'Second.', items: [2] },
        { id: 'z', name: 'ÉCOLE  DU SOIR', briefing: 'Ignored.', items: [3] },
        { id: 't7', name: 'Rivers', briefing: 'Also ignored.', items: [4] },
      ],
    })
    expect(result.topics).toMatchObject([
      { currentId: 7, name: 'Rivers', briefing: 'First.', feedItemIds: [1, 4] },
      { currentId: null, name: 'École du soir', briefing: 'Second.', feedItemIds: [2, 3] },
    ])
  })

  it.each([
    ['trimmed, with its spaces collapsed', ' Pure \n\t maths\u0000 ', 'Pure maths'],
    ['kept at 80 characters', 'x'.repeat(80), 'x'.repeat(80)],
    ['no Topic at 81 characters', 'x'.repeat(81), undefined],
    ['no Topic when empty', ' \n ', undefined],
  ])('a new Topic’s name is %s', (_, given, kept) => {
    const [topic] = arranged({ topics: [{ id: 'x', name: given, briefing: '', items: [1] }] }).topics
    expect(topic?.name).toBe(kept)
  })

  it('sanitizes Topic briefings to keep only ID-only citations belonging to that Topic', () => {
    const [maths] = arranged({
      topics: [
        {
          id: 'x',
          name: 'Maths',
          briefing: 'Proved [[1|Some Feed]], ignored [[2]] and [[99]].',
          items: [1],
        },
        { id: 'y', name: 'Music', briefing: '', items: [2] },
      ],
    }).topics
    expect(maths?.briefing).toBe('Proved [[1]], ignored and .')
  })

  it('keeps developing clusters with at least two valid items and excludes them from standouts', () => {
    const result = arranged({
      overview: ' Quiet \n day. ',
      topics: [{ id: 'x', name: 'Rivers', briefing: '', items: [1, 2, 3, 4] }],
      developing: [
        { sentence: 'Both cover the flood.', items: [1, 2, 2, 99] },
        { sentence: 'Only one valid.', items: [3, 99] },
        { sentence: '   ', items: [3, 4] },
      ],
      standouts: [
        { itemId: 1, note: 'Duplicates developing.' },
        { itemId: 3, note: 'Deep dive.' },
        { itemId: 3, note: 'Repeated standout.' },
        { itemId: 4, note: '   ' },
      ],
    })
    expect(result.overview).toBe('Quiet day.')
    expect(result.developing).toEqual([{ sentence: 'Both cover the flood.', feedItemIds: [1, 2] }])
    expect(result.standouts).toEqual([{ feedItemId: 3, note: 'Deep dive.' }])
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
    let placements = 0

    for (let round = 0; round < 3_000; round += 1) {
      const result = arranged({
        overview: round % 2 === 0 ? 'Overview.' : '',
        topics: many(8).map(() => ({
          id: keys[below(keys.length)]!,
          name: names[below(names.length)]!,
          briefing: `Note [[${below(7)}]].`,
          items: many(6).map(() => below(7)),
        })),
        developing: many(6).map(() => ({
          sentence: 'Cluster.',
          items: many(5).map(() => below(7)),
        })),
        standouts: many(6).map(() => ({
          itemId: below(7),
          note: 'Pick.',
        })),
      })
      const placed = result.topics.flatMap(({ feedItemIds }) => feedItemIds)
      placements += placed.length
      expect(new Set(placed).size).toBe(placed.length)
      expect(placed.every((id) => SENT.has(id))).toBe(true)
      expect(new Set(result.topics.map(({ name }) => name.toLowerCase())).size).toBe(result.topics.length)
      expect(result.topics.every(({ feedItemIds }) => feedItemIds.length > 0)).toBe(true)
      expect(result.developing.every(({ feedItemIds }) => feedItemIds.length >= 2)).toBe(true)
      const devIds = new Set(result.developing.flatMap(({ feedItemIds }) => feedItemIds))
      expect(result.standouts.every(({ feedItemId }) => SENT.has(feedItemId) && !devIds.has(feedItemId))).toBe(true)
    }
    expect(placements).toBeGreaterThan(3_000)
  })
})

describe('resolving briefing citations', () => {
  it('resolves live IDs to their feed titles and drops aged-out citations cleanly', () => {
    const titles = new Map([
      [1, 'Journal'],
      [2, 'Gazette'],
    ])
    expect(resolveBriefing('Flood rose [[1]], then receded ([[99]]) [[2]].', titles)).toEqual([
      { kind: 'text', text: 'Flood rose ' },
      { kind: 'citation', feedItemId: 1, feedTitle: 'Journal' },
      { kind: 'text', text: ', then receded ' },
      { kind: 'citation', feedItemId: 2, feedTitle: 'Gazette' },
      { kind: 'text', text: '.' },
    ])
  })
})
