import { storedChoice } from './stored-choice.js'

export const TEXT_SIZE_OPTIONS = ['small', 'medium', 'large'] as const
export type TextSize = (typeof TEXT_SIZE_OPTIONS)[number]

export const TEXT_SIZE_LABELS = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
} as const satisfies Record<TextSize, string>

export const UI_TEXT_SIZE = storedChoice('ui-text-size', ['small', 'medium', 'large'])
export const READING_TEXT_SIZE = storedChoice('text-size', ['medium', 'small', 'large'])

export function applyUiTextSize(size: TextSize): void {
  const root = document.documentElement
  if (size === 'small') delete root.dataset.uiText
  else root.dataset.uiText = size
}

export function chooseUiTextSize(size: TextSize): void {
  UI_TEXT_SIZE.choose(size)
  applyUiTextSize(size)
}

export function applyReadingTextSize(size: TextSize): void {
  const root = document.documentElement
  if (size === 'medium') delete root.dataset.readingText
  else root.dataset.readingText = size
}

export function chooseReadingTextSize(size: TextSize): void {
  READING_TEXT_SIZE.choose(size)
  applyReadingTextSize(size)
}
