export function editable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

const OPEN_DIALOG = '[role="dialog"]:not([aria-hidden="true"])'

export function holdsKeys(target: EventTarget | null): boolean {
  return editable(target) || document.querySelector(OPEN_DIALOG) !== null
}
