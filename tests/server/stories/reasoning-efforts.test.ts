import { describe, expect, it } from 'vitest'
import { reasoningEffortsFor } from '../../../src/server/stories/openrouter.js'

const PARAMETERS = ['reasoning', 'structured_outputs']
const NOT_SENT = { gist: null, sorting: null }

describe('the reasoning efforts a model is asked for', () => {
  it('are not sent to a model that lists no reasoning parameter', () => {
    expect(
      reasoningEffortsFor({
        supported_parameters: ['structured_outputs'],
        reasoning: { mandatory: false, supported_efforts: ['low', 'none'] },
      }),
    ).toEqual(NOT_SENT)
  })

  it.each([undefined, null])('are not sent to a model whose reasoning is %s', (reasoning) => {
    expect(reasoningEffortsFor({ supported_parameters: PARAMETERS, reasoning })).toEqual(NOT_SENT)
  })

  it.each([
    ['every level listed', false, ['max', 'xhigh', 'high', 'medium', 'low', 'minimal', 'none'], 'none', 'low'],
    ['reasoning that cannot be turned off', true, ['xhigh', 'high', 'medium', 'low', 'minimal'], 'minimal', 'low'],
    ['none listed though reasoning is mandatory', true, ['high', 'low', 'none'], 'low', 'low'],
    ['no low level', false, ['high', 'minimal', 'none'], 'none', 'none'],
    ['only high levels', true, ['max', 'xhigh', 'high'], 'high', 'high'],
    ['a level this version doesn’t know', true, ['whisper', 'medium', 'high'], 'medium', 'medium'],
    ['only levels this version doesn’t know', false, ['whisper'], null, null],
    ['an empty list', false, [], null, null],
    ['a null list', false, null, 'none', 'low'],
    ['a null list and mandatory reasoning', true, null, 'minimal', 'low'],
    ['no list', false, undefined, 'none', 'none'],
    ['no list and mandatory reasoning', true, undefined, null, null],
  ])('for %s without cheap pricing', (_, mandatory, supported_efforts, gist, sorting) => {
    expect(
      reasoningEffortsFor({ supported_parameters: PARAMETERS, reasoning: { mandatory, supported_efforts } }),
    ).toEqual({ gist, sorting })
  })

  it.each([
    ['DeepSeek Flash ($1.20/M out)', '0.0000012', false, ['max', 'high', 'low', 'none'], 'none', 'max'],
    ['at the $2/M threshold', '0.000002', false, ['xhigh', 'high', 'low', 'none'], 'none', 'xhigh'],
    [
      'above the $2/M threshold (Gemini Helium $7.50/M out)',
      '0.0000075',
      true,
      ['xhigh', 'high', 'medium', 'low', 'minimal'],
      'minimal',
      'low',
    ],
    ['non-numeric pricing', 'varies', false, ['max', 'low', 'none'], 'none', 'low'],
  ])(
    'chooses sorting effort by completion price for %s',
    (_, completion, mandatory, supported_efforts, gist, sorting) => {
      expect(
        reasoningEffortsFor({
          supported_parameters: PARAMETERS,
          reasoning: { mandatory, supported_efforts },
          pricing: { completion },
        }),
      ).toEqual({ gist, sorting })
    },
  )
})
