import { Toggle } from '@base-ui/react/toggle'
import { createContext, use, useOptimistic, useTransition } from 'react'
import { saveToLibrary, unsaveFromLibrary } from '../api.js'

export const ReportSaveFailure = createContext<(message: string | undefined) => void>(() => {})

export function SaveAction({
  feedItemId,
  title,
  saved,
  alwaysShown = false,
  onSaved,
}: {
  readonly feedItemId: number
  readonly title: string
  readonly saved: boolean
  readonly alwaysShown?: boolean
  onSaved(saved: boolean): void
}) {
  const [pending, startToggle] = useTransition()
  const [shown, show] = useOptimistic(saved)
  const report = use(ReportSaveFailure)

  function toggle() {
    if (pending) return
    report(undefined)
    startToggle(async () => {
      show(!saved)
      try {
        const membership = saved ? await unsaveFromLibrary(feedItemId) : await saveToLibrary(feedItemId)
        onSaved(membership.saved)
      } catch {
        report(saved ? `“${title}” is still saved. Try once more.` : `“${title}” couldn’t be saved. Try once more.`)
      }
    })
  }

  const word = shown ? 'Saved' : 'Save'
  return (
    <Toggle
      className={alwaysShown ? 'x-save x-save-shown' : 'x-save'}
      pressed={shown}
      aria-label={`${word} ${title}`}
      onPressedChange={toggle}
    >
      {word}
    </Toggle>
  )
}

export function withSaved<Item extends { readonly feedItemId: number; readonly saved: boolean }>(
  items: readonly Item[],
  feedItemId: number,
  saved: boolean,
): Item[] {
  return items.map((item) => (item.feedItemId === feedItemId ? { ...item, saved } : item))
}
