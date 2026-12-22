import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'

interface Option<Value extends string> {
  readonly value: Value
  readonly label: string
  readonly disabled?: boolean
}

const LOOK_CLASS = {
  words: 'x-words',
  lines: 'x-words x-choices',
  segments: 'x-segments',
} as const

export function Options<const Value extends string>({
  label,
  options,
  value,
  look = 'words',
  onChange,
}: {
  readonly label: string
  readonly options: readonly Option<Value>[]
  readonly value: NoInfer<Value>
  readonly look?: keyof typeof LOOK_CLASS
  onChange(value: NoInfer<Value>): void
}) {
  return (
    <ToggleGroup
      className={LOOK_CLASS[look]}
      aria-label={label}
      value={[value]}
      onValueChange={(chosen) => {
        const next = options.find((option) => option.value === chosen[0])
        if (next && next.value !== value) onChange(next.value)
      }}
    >
      {options.map((option) => (
        <Toggle
          key={option.value}
          className="x-opt"
          value={option.value}
          disabled={option.disabled ?? false}
          aria-disabled={option.disabled ? true : undefined}
        >
          {option.label}
        </Toggle>
      ))}
    </ToggleGroup>
  )
}
