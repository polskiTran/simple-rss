import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'

interface Option<Value extends string> {
  readonly value: Value
  readonly label: string
  readonly disabled?: boolean
}

export function Options<const Value extends string>({
  label,
  options,
  value,
  orientation = 'horizontal',
  onChange,
}: {
  readonly label: string
  readonly options: readonly Option<Value>[]
  readonly value: NoInfer<Value>
  readonly orientation?: 'horizontal' | 'vertical'
  onChange(value: NoInfer<Value>): void
}) {
  return (
    <ToggleGroup
      className={orientation === 'vertical' ? 'x-words x-choices' : 'x-words'}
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
