import { Toggle } from '@base-ui/react/toggle'
import { createContext, use, useOptimistic, useTransition } from 'react'
import { saveToLibrary, unsaveFromLibrary } from '../api.js'

interface SaveReports {
  onSaved(feedItemId: number, saved: boolean): void
  onFailure(message: string | undefined): void
}

export const SaveReports = createContext<SaveReports>({ onSaved() {}, onFailure() {} })

export function useSaveToggle({
  feedItemId,
  title,
  saved,
  onSaved,
}: {
  readonly feedItemId: number
  readonly title: string
  readonly saved: boolean
  onSaved?(saved: boolean): void
}) {
  const [pending, startToggle] = useTransition()
  const [shown, show] = useOptimistic(saved)
  const reports = use(SaveReports)

  function toggle() {
    if (pending) return
    reports.onFailure(undefined)
    startToggle(async () => {
      show(!saved)
      try {
        const membership = saved ? await unsaveFromLibrary(feedItemId) : await saveToLibrary(feedItemId)
        onSaved?.(membership.saved)
        reports.onSaved(feedItemId, membership.saved)
      } catch {
        reports.onFailure(
          saved ? `“${title}” is still saved. Try once more.` : `“${title}” couldn’t be saved. Try once more.`,
        )
      }
    })
  }

  return { shown, toggle }
}

export function SaveButton({
  title,
  shown,
  onToggle,
}: {
  readonly title: string
  readonly shown: boolean
  onToggle(): void
}) {
  const word = shown ? 'Saved' : 'Save'
  return (
    <Toggle className="x-save" pressed={shown} aria-label={`${word} ${title}`} onPressedChange={onToggle}>
      {word}
    </Toggle>
  )
}

export function SaveAction({
  feedItemId,
  title,
  saved,
  onSaved,
}: {
  readonly feedItemId: number
  readonly title: string
  readonly saved: boolean
  onSaved(saved: boolean): void
}) {
  const { shown, toggle } = useSaveToggle({ feedItemId, title, saved, onSaved })
  return <SaveButton title={title} shown={shown} onToggle={toggle} />
}

export function withSaved<Item extends { readonly feedItemId: number; readonly saved: boolean }>(
  items: readonly Item[],
  feedItemId: number,
  saved: boolean,
): Item[] {
  return items.map((item) => (item.feedItemId === feedItemId ? { ...item, saved } : item))
}
