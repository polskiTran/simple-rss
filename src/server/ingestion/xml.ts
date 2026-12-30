const DECLARATION = '<!\\s*(?:DOCTYPE|ENTITY)\\b'
const QUOTED_UNTIL = new Map([
  ['<!--', '-->'],
  ['<![CDATA[', ']]>'],
])

export function declaresXmlEntities(text: string): boolean {
  const markup = new RegExp(`<!--|<!\\[CDATA\\[|${DECLARATION}`, 'gi')
  for (let match = markup.exec(text); match; match = markup.exec(text)) {
    const closing = QUOTED_UNTIL.get(match[0])
    if (closing === undefined) return true
    const end = text.indexOf(closing, markup.lastIndex)
    if (end === -1) return new RegExp(DECLARATION, 'i').test(text.slice(markup.lastIndex))
    markup.lastIndex = end + closing.length
  }
  return false
}

export function arrayOf(value: unknown): readonly unknown[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

export function asRecord(value: unknown): Record<string, unknown> {
  // SAFETY: after excluding null, arrays, and primitives, callers only read the
  // object's enumerable string properties through the record index signature.
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}
