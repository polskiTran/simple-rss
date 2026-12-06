import { describe, expect, it } from 'vitest'
import { ActionCell, ActionLink, LedgerRow, Section, TextField } from '../../src/client/ui/index.js'

function verifyUnrepresentableStates() {
  return [
    // @ts-expect-error ActionCell requires at least one arm (actions, view, or time)
    <ActionCell key="empty-cell" name="Empty" />,
    // @ts-expect-error ActionCell actions arm must be non-empty
    <ActionCell key="empty-actions" name="Empty" actions={[]} />,
    <ActionCell
      key="pressed-and-closes"
      name="Bad"
      actions={[
        // @ts-expect-error CellAction cannot be both pressed and closes
        { kind: 'action', label: 'Save', pressed: true, closes: true, onPress: () => {} },
      ]}
    />,
    // @ts-expect-error ActionLink requires either onNavigate or download
    <ActionLink key="bare-link" href="/feeds">
      Feeds
    </ActionLink>,
    // @ts-expect-error ActionLink cannot combine download with onNavigate
    <ActionLink key="both-link" href="/export" download="out.json" onNavigate={() => {}}>
      Export
    </ActionLink>,
    // @ts-expect-error LedgerRow end and actions occupy the same columns and are mutually exclusive
    <LedgerRow key="both-end" label="Row" end="12" actions="Edit" />,
    // @ts-expect-error Section rhythm and labelExtra are mutually exclusive
    <Section key="both-label" id="s" label="Feed" rhythm="daily" labelExtra={<span>extra</span>} />,
    // @ts-expect-error TextField accepts text-like input types only
    <TextField key="checkbox" type="checkbox" />,
  ]
}

describe('UI primitive type boundaries', () => {
  it('enforces mutually exclusive and required primitive props at compile time', () => {
    expect(typeof verifyUnrepresentableStates).toBe('function')
  })
})
