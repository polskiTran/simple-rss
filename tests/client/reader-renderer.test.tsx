import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../../src/client/app.js'
import { readerArticle, readerItem } from './fixtures.js'
import { stubApi } from './stub-api.js'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('draws the first article without a placeholder when the renderer has already loaded', async () => {
  const answer = Promise.withResolvers<void>()
  stubApi()
    .on('GET /api/items/3', { body: readerItem() })
    .on('GET /api/items/3/reader', async () => {
      await answer.promise
      return { body: readerArticle({ markdown: '## Dawn' }) }
    })
  window.history.replaceState(null, '', '/reader/3')
  render(<App />)
  expect(await screen.findByText('Reading the Original webpage')).toBeDefined()
  await import('../../src/client/components/article-markdown.js')
  await act(() => new Promise((resolve) => setTimeout(resolve)))

  let placeholders = 0
  const observer = new MutationObserver(() => {
    if (screen.queryByText('Loading the article')) placeholders += 1
  })
  observer.observe(document.body, { childList: true, subtree: true })
  answer.resolve()

  expect(await screen.findByRole('heading', { name: 'Dawn' })).toBeDefined()
  observer.disconnect()
  expect(placeholders).toBe(0)
})
