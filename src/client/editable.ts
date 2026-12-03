export function editable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

export function holdsKeys(target: EventTarget | null): boolean {
  return editable(target) || (target instanceof Element && target.closest('[role="dialog"]') !== null)
}
