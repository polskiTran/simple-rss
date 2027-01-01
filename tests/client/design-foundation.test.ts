import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

const LEDGER_SHEETS = [
  'src/client/styles.css',
  'src/client/ui/tokens.css',
  'src/client/ui/primitives.css',
  'src/client/screens/screens.css',
] as const
const CELL_SHEET = 'src/client/ui/cell.css'
const TOKEN_SHEETS = ['src/client/ui/tokens.css', CELL_SHEET] as const

let ledger: string
let cell: string
let css: string

const read = (sheet: string) => readFile(resolve(process.cwd(), sheet), 'utf8')

beforeAll(async () => {
  ledger = (await Promise.all(LEDGER_SHEETS.map(read))).join('\n')
  cell = await read(CELL_SHEET)
  css = `${ledger}\n${cell}`
})

function declarations(property: string, sheet = css): string[] {
  const code = sheet.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...code.matchAll(new RegExp(`(?:^|[;{\\s])${property}\\s*:\\s*([^;{}]+)`, 'g'))].map(([, value]) =>
    (value ?? '').trim(),
  )
}

describe('colour', () => {
  it('is written in OKLCH and nothing else', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(css).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/)
  })

  it('takes colour only from the token sheets, so a screen or primitive can never invent one', async () => {
    const elsewhere = LEDGER_SHEETS.filter((sheet) => !TOKEN_SHEETS.some((tokenSheet) => tokenSheet === sheet))
    for (const sheet of elsewhere) {
      expect(await read(sheet), sheet).not.toMatch(/oklch\(\s*[\d.]/)
    }
  })

  it('binds each colour token once for both schemes', () => {
    const bound = ledger.match(/--x-(?:paper|tone|tone-deep|ink|grey|wash|danger)\s*:\s*[^;]+/g) ?? []
    expect(bound.length).toBe(7)
    for (const token of bound) expect(token).toMatch(/:\s*light-dark\(/)
  })
})

function tokens(sheet = ledger): Map<string, readonly [string, string]> {
  const raw = new Map(
    [...sheet.matchAll(/--x-([\w-]+)\s*:\s*([^;]+);/g)].map(
      ([, name = '', value = '']) => [name, value.trim()] as const,
    ),
  )
  const resolveToken = (name: string): readonly [string, string] => {
    const value = raw.get(name) ?? ''
    const pair = value.match(/^light-dark\((oklch\([^)]*\)),\s*(oklch\([^)]*\))\)$/)
    if (pair?.[1] && pair[2]) return [pair[1], pair[2]]
    if (/^oklch\([^)]*\)$/.test(value)) return [value, value]
    throw new Error(`--x-${name} is not a colour`)
  }
  return new Map(
    [...raw.keys()]
      .filter((name) => /^(?:light-dark\()?oklch\(/.test(raw.get(name) ?? ''))
      .map((name) => [name, resolveToken(name)]),
  )
}

function luminance(colour: string): number {
  const [lightness = 0, chroma = 0, hue = 0] = (colour.match(/[\d.]+/g) ?? []).map(Number)
  const L = lightness > 1 ? lightness / 100 : lightness
  const a = chroma * Math.cos((hue * Math.PI) / 180)
  const b = chroma * Math.sin((hue * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const clamp = (channel: number) => Math.min(1, Math.max(0, channel))
  const red = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)
  const green = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)
  const blue = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrast(one: string, other: string): number {
  const [light, dark] = [luminance(one), luminance(other)].sort((x, y) => y - x)
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)
}

interface ContrastPromise {
  readonly text: string
  readonly ground: string
  readonly leastRatio: number
}

const CONTRAST_PROMISES: readonly ContrastPromise[] = [
  { text: 'ink', ground: 'paper', leastRatio: 7 },
  { text: 'grey', ground: 'paper', leastRatio: 4.5 },
  { text: 'grey', ground: 'tone', leastRatio: 4.5 },
  { text: 'grey', ground: 'tone-deep', leastRatio: 4.5 },
  { text: 'grey', ground: 'wash', leastRatio: 4.5 },
  { text: 'grey', ground: 'wash-deep', leastRatio: 4.5 },
  { text: 'ink', ground: 'tone', leastRatio: 7 },
  { text: 'ink', ground: 'tone-deep', leastRatio: 7 },
  { text: 'ink', ground: 'wash', leastRatio: 7 },
  { text: 'pink-ink', ground: 'pink', leastRatio: 4.5 },
  { text: 'link', ground: 'paper', leastRatio: 4.5 },
  { text: 'link', ground: 'tone', leastRatio: 4.5 },
  { text: 'danger', ground: 'paper', leastRatio: 7 },
  { text: 'danger', ground: 'tone', leastRatio: 6.9 },
  { text: 'paper', ground: 'danger', leastRatio: 7 },
]

describe('contrast', () => {
  it.each(['light', 'dark'] as const)('keeps every promised pair in %s', (mode) => {
    const colours = tokens()
    const side = mode === 'light' ? 0 : 1
    for (const { text, ground, leastRatio } of CONTRAST_PROMISES) {
      const ratio = contrast(colours.get(text)?.[side] ?? '', colours.get(ground)?.[side] ?? '')
      expect(ratio, `${text} on ${ground}`).toBeGreaterThanOrEqual(leastRatio)
    }
  })

  it.each(['light', 'dark'] as const)(
    'sets the action cell’s words at 4.5:1 on its body and in its wells in %s',
    (mode) => {
      const colours = tokens(cell)
      const side = mode === 'light' ? 0 : 1
      for (const ground of ['cell-ground', 'cell-well']) {
        for (const text of ['cell-ink', 'cell-grey']) {
          const ratio = contrast(colours.get(text)?.[side] ?? '', colours.get(ground)?.[side] ?? '')
          expect(ratio, `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5)
        }
      }
    },
  )

  it.each(['light', 'dark'] as const)('sets every Rhythm name at 4.5:1 on every ground in %s', (mode) => {
    const colours = tokens()
    const side = mode === 'light' ? 0 : 1
    const bounds = css.match(
      /oklch\(from var\(--c\) min\(l, ([\d.]+)\) c h\), oklch\(from var\(--c\) max\(l, ([\d.]+)\) c h\)/,
    )
    const rhythms = [...css.matchAll(/\[data-rhythm='(\w+)'\]\s*\{\s*--c:\s*oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)/g)]
    expect(bounds).not.toBeNull()
    expect(rhythms.length).toBe(5)
    for (const [, rhythm, lightness = '0', chroma, hue] of rhythms) {
      const bound = Number(bounds?.[side + 1])
      const shown = mode === 'light' ? Math.min(Number(lightness), bound) : Math.max(Number(lightness), bound)
      for (const ground of ['paper', 'tone', 'tone-deep', 'wash', 'wash-deep']) {
        const ratio = contrast(`oklch(${shown} ${chroma} ${hue})`, colours.get(ground)?.[side] ?? '')
        expect(ratio, `${rhythm} on ${ground}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})

describe('scale', () => {
  it('sets type in rem so the browser’s text size applies, but for the 16px a phone field needs', () => {
    const type = [...css.matchAll(/--x-(size|line|code-line|read|read-leading)(?:-[\w]+)?\s*:\s*([^;]+);/g)]
    expect(type.length).toBeGreaterThan(8)
    for (const [declaration, , value = ''] of type) {
      if (/--x-(size|line)-field/.test(declaration)) expect(value, declaration).toMatch(/^\d+px$/)
      else expect(value, declaration).toMatch(/^[\d.]+rem$/)
    }
  })

  it('spaces and sets type only through the tokens', () => {
    const scaled = [
      'padding[\\w-]*',
      'margin[\\w-]*',
      '(?:row-|column-)?gap',
      'inset',
      'font-size',
      'line-height',
      'font',
    ]
    for (const property of scaled) {
      for (const value of declarations(property)) expect(value, property).not.toMatch(/\d+px/)
    }
  })

  it('sets motion durations and easings through tokens', () => {
    for (const property of ['transition', 'transition-duration', 'animation-duration', 'animation-timing-function']) {
      for (const value of declarations(property)) {
        if (value === 'none' || value === '0ms' || value === '0s') continue
        expect(value, property).not.toMatch(/\b\d+(?:\.\d+)?m?s\b/)
        expect(value, property).not.toMatch(/cubic-bezier\(/)
      }
    }
  })

  it('presses every control by the one press scale', () => {
    const presses = declarations('transform').filter((value) => value.startsWith('scale('))
    expect(presses.length).toBeGreaterThan(0)
    for (const value of presses) expect(value).toBe('scale(var(--scale-press))')
  })
})

describe('shape', () => {
  it('has no rounded corners outside the action cell', () => {
    for (const value of declarations('border-radius', ledger)) expect(value).toBe('0')
  })

  it('has no borders outside zero resets in the ledger', () => {
    for (const property of [
      'border',
      'border-top',
      'border-right',
      'border-bottom',
      'border-left',
      'border-width',
      'border-style',
      'border-color',
    ]) {
      for (const value of declarations(property, ledger)) {
        expect(['0', 'none'], `${property}: ${value}`).toContain(value)
      }
    }
  })

  it('has no shadows in the ledger except a field’s foot, grey at rest and ink in focus', () => {
    for (const value of declarations('box-shadow', ledger)) {
      expect([
        'none',
        'inset 0 calc(-1 * var(--x-underline-thickness)) var(--x-grey)',
        'inset 0 calc(-1 * var(--x-underline-thickness)) var(--x-ink)',
        'inset 0 calc(-2 * var(--x-underline-thickness)) var(--x-ink)',
      ]).toContain(value)
    }
  })

  it('never sets words in capitals', () => {
    expect(declarations('text-transform')).not.toContain('uppercase')
    for (const value of declarations('font-variant(?:-caps)?')) expect(value).not.toMatch(/small-caps/)
  })
})

describe('focus and reduced motion', () => {
  it('styles :focus-visible on every interactive primitive', () => {
    const focusRules = rules()
      .filter(({ prelude }) => prelude.includes(':focus-visible'))
      .map(({ prelude, within }) => `${within.join(' ')} ${prelude}`)
      .join('\n')
    for (const selector of [
      '.x-link',
      '.x-feed',
      '.x-action',
      '.x-underlined',
      '.x-tonal',
      '.x-filled',
      '.x-reveal',
      '.x-title',
      '.x-opt',
      '.x-save',
      '.x-field',
      '.x-select',
      '.x-cell-opt',
      '.x-cell-star',
      '.x-calendar',
      '.x-cadence',
    ]) {
      expect(focusRules, selector).toContain(selector)
    }
  })

  it('neutralises transitions and spatial motion under prefers-reduced-motion', async () => {
    for (const sheet of [
      'src/client/styles.css',
      'src/client/ui/primitives.css',
      'src/client/ui/cell.css',
      'src/client/screens/screens.css',
    ]) {
      expect(await read(sheet), sheet).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/)
    }
    const reducedRules = rules().filter(({ within }) =>
      within.some((outer) => /prefers-reduced-motion:\s*reduce/.test(outer)),
    )
    expect(reducedRules.length).toBeGreaterThan(5)
    const still = reducedRules.map(({ prelude }) => prelude).join('\n')
    for (const selector of ['.x-action', '.x-reveal']) expect(still, selector).toContain(selector)
  })
})

describe('mobile', () => {
  it('enforces coarse-pointer 16px fields, single-column collapse, hidden legend/Save, and tap-target padding below 760px', async () => {
    const primitives = await read('src/client/ui/primitives.css')
    expect(primitives).toMatch(/@media\s*\(max-width:\s*760px\)\s*and\s*\(pointer:\s*coarse\)/)
    expect(primitives).toMatch(/font-size:\s*var\(--x-size-field\)/)
    const phoneBlocks = rules().filter(({ within }) => within.some((outer) => /max-width:\s*760px/.test(outer)))
    const preludes = phoneBlocks.map(({ prelude }) => prelude).join('\n')
    expect(preludes).toContain('.x-legend')
    expect(preludes).toContain(".x-save:not([aria-pressed='true'])")
    expect(preludes).toContain('.x-opt, .x-place, .x-action')
  })
})

function rules(): { prelude: string; within: string[] }[] {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const found: { prelude: string; within: string[] }[] = []
  const open: string[] = []
  let start = 0
  for (let at = 0; at < code.length; at++) {
    const char = code[at]
    if (char === '{') {
      const prelude = code.slice(start, at).trim()
      found.push({ prelude, within: [...open] })
      open.push(prelude)
    } else if (char === '}') open.pop()
    if (char === '{' || char === '}' || char === ';') start = at + 1
  }
  return found
}

describe('pointer', () => {
  it('gates every hover style on a fine pointer that can hover, so a tap leaves none stuck', () => {
    const hovers = rules().filter(({ prelude }) => prelude.includes(':hover'))
    expect(hovers.length).toBeGreaterThan(0)
    for (const { prelude, within } of hovers) {
      expect(
        within.some((outer) => /^@media[^{]*\(hover:\s*hover\)\s+and\s+\(pointer:\s*fine\)/.test(outer)),
        prelude,
      ).toBe(true)
    }
  })
})

function enclosing(code: string, at: number): string[] {
  const open: string[] = []
  let start = 0
  for (let index = 0; index < at; index++) {
    const char = code[index]
    if (char === '{') open.push(code.slice(start, index).trim())
    else if (char === '}') open.pop()
    if (char === '{' || char === '}' || char === ';') start = index + 1
  }
  return open
}

describe('layout', () => {
  it('breaks only at 760px, and between 761px and 1024px for the Reader View', () => {
    const widths = rules()
      .map(({ prelude }) => prelude)
      .filter((prelude) => prelude.startsWith('@media') && prelude.includes('width'))
    expect(widths.length).toBeGreaterThan(0)
    for (const query of widths) {
      expect([
        '@media (max-width: 760px)',
        '@media (max-width: 760px) and (pointer: coarse)',
        '@media (min-width: 761px) and (max-width: 1024px)',
      ]).toContain(query)
    }
  })
})

describe('type', () => {
  it('sets weight above 500 only inside articles, where the publisher’s markup asks for it', () => {
    const code = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const heavy = [...code.matchAll(/font-weight:\s*(\d+)/g)].filter(([, weight]) => Number(weight) > 500)
    expect(heavy.length).toBeGreaterThan(0)
    for (const use of heavy) expect(enclosing(code, use.index).join(' ')).toMatch(/article-body/)
  })

  it('sets italic only for words a model wrote and inside articles, so italic means one thing', async () => {
    const code = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@import[^;]*;/g, '')
    const uses = [...code.matchAll(/:[^;{}]*\b(?:italic|oblique)\b/g)].map(({ index }) =>
      enclosing(code, index).join(' '),
    )
    expect(uses).toContain('.x-model-text')
    for (const use of uses) expect(use).toMatch(/^\.x-model-text$|article-body/)

    const root = resolve(process.cwd(), 'src/client')
    const sources = (await readdir(root, { recursive: true })).filter((file) => file.endsWith('.tsx'))
    for (const file of sources) {
      const source = await readFile(resolve(root, file), 'utf8')
      expect(source, file).not.toMatch(/<(?:em|cite|dfn|address|var)(?=[\s/>])/)
      if (file !== 'ui/model-text.tsx') expect(source, file).not.toContain('x-model-text')
    }
  })

  it('keeps monospace inside articles', () => {
    const code = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const uses = [...code.matchAll(/font-family:[^;]*monospace/g)]
    expect(uses.length).toBeGreaterThan(0)
    for (const use of uses) expect(enclosing(code, use.index).join(' ')).toMatch(/article-body/)
  })
})

describe('classes', () => {
  it('styles every x- class the client writes', async () => {
    const root = resolve(process.cwd(), 'src/client')
    const sources = (await readdir(root, { recursive: true })).filter((file) => /\.tsx?$/.test(file))
    const written = new Set<string>()
    for (const file of sources) {
      for (const [name] of (await readFile(resolve(root, file), 'utf8')).matchAll(
        /(?<=[\s'"`])x-[a-z][\w-]*(?![\w$-])/g,
      )) {
        written.add(name)
      }
    }
    expect(written.size).toBeGreaterThan(0)
    const unstyled = [...written].filter((name) => !new RegExp(`\\.${name}(?![\\w-])`).test(css))
    expect(unstyled).toEqual([])
  })

  it('keeps no orphaned x- classes in CSS that no client source writes', async () => {
    const root = resolve(process.cwd(), 'src/client')
    const sources = (await readdir(root, { recursive: true })).filter((file) => /\.tsx?$/.test(file))
    const allSource = (await Promise.all(sources.map((file) => readFile(resolve(root, file), 'utf8')))).join('\n')
    const styled = new Set([...css.matchAll(/\.(x-[a-z][\w-]*)(?![\w-])/g)].map(([, name = '']) => name))
    const orphaned = [...styled].filter((name) => !new RegExp(`(?<=[\\s'"\`])${name}(?![\\w-])`).test(allSource))
    expect(orphaned).toEqual([])
  })
})

describe('primitive boundary', () => {
  it('forbids raw form and button elements in screens', async () => {
    const root = resolve(process.cwd(), 'src/client/screens')
    const screens = (await readdir(root)).filter((file) => file.endsWith('.tsx'))
    const violations: string[] = []
    for (const file of screens) {
      const source = await readFile(resolve(root, file), 'utf8')
      for (const match of source.matchAll(/<(button|input|textarea|select)(?=[\s/>])/g)) {
        violations.push(`${file}: <${match[1]}>`)
      }
    }
    expect(violations).toEqual([])
  })

  it('forbids raw primitive CSS classes in screens', async () => {
    const primitiveClasses = new Set([
      'x-action',
      'x-actions',
      'x-back',
      'x-cadence',
      'x-calendar',
      'x-choices',
      'x-control',
      'x-danger',
      'x-day-label',
      'x-feed',
      'x-field',
      'x-field-note',
      'x-filled',
      'x-fold-toggle',
      'x-gate-reason',
      'x-gist',
      'x-labelled',
      'x-ledger',
      'x-ledger-row',
      'x-legend',
      'x-link',
      'x-model-text',
      'x-notice',
      'x-older',
      'x-opt',
      'x-row',
      'x-reveal',
      'x-rows',
      'x-save',
      'x-save-failure',
      'x-segments',
      'x-select',
      'x-story',
      'x-title',
      'x-tonal',
      'x-topic',
      'x-topic-list',
      'x-underlined',
      'x-words',
    ])
    const root = resolve(process.cwd(), 'src/client/screens')
    const screens = (await readdir(root)).filter((file) => file.endsWith('.tsx'))
    const violations: string[] = []
    for (const file of screens) {
      const source = await readFile(resolve(root, file), 'utf8')
      for (const [, classAttr = ''] of source.matchAll(/className=(?:"([^"]+)"|'([^']+)')/g)) {
        for (const name of classAttr.split(/\s+/)) {
          if (primitiveClasses.has(name) || name.startsWith('x-cell')) violations.push(`${file}: .${name}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('forbids raw anchor elements in screens', async () => {
    const root = resolve(process.cwd(), 'src/client/screens')
    const screens = (await readdir(root)).filter((file) => file.endsWith('.tsx'))
    const violations: string[] = []
    for (const file of screens) {
      const source = await readFile(resolve(root, file), 'utf8')
      if (/<a(?=[\s>])/.test(source)) violations.push(`${file}: <a>`)
    }
    expect(violations).toEqual([])
  })

  it('forbids stray or utility CSS classes in screens and UI primitives', async () => {
    const violations: string[] = []
    for (const folder of ['src/client/screens', 'src/client/ui']) {
      const root = resolve(process.cwd(), folder)
      const files = (await readdir(root)).filter((file) => file.endsWith('.tsx'))
      for (const file of files) {
        const source = await readFile(resolve(root, file), 'utf8')
        for (const [, dbl, sgl] of source.matchAll(/className=(?:"([^"]+)"|'([^']+)')/g)) {
          for (const name of (dbl ?? sgl ?? '').split(/\s+/).filter(Boolean)) {
            if (name !== 'x' && name !== 'visually-hidden' && !name.startsWith('x-')) {
              violations.push(`${folder}/${file}: .${name}`)
            }
          }
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('forbids inline visual style literals in screens outside CSS custom properties', async () => {
    const root = resolve(process.cwd(), 'src/client/screens')
    const screens = (await readdir(root)).filter((file) => file.endsWith('.tsx'))
    const violations: string[] = []
    for (const file of screens) {
      const source = await readFile(resolve(root, file), 'utf8')
      for (const [snippet, body = ''] of source.matchAll(/style=\{\{([^}]*)\}\}/g)) {
        const properties = [...body.matchAll(/(?:['"]([^'"]+)['"]|(\w+))\s*:/g)].map((m) => m[1] ?? m[2] ?? '')
        if (properties.some((prop) => !prop.startsWith('--'))) violations.push(`${file}: ${snippet}`)
      }
    }
    expect(violations).toEqual([])
  })

  it('keeps screen options inside ActionCell rather than ledger rows', async () => {
    const root = resolve(process.cwd(), 'src/client/screens')
    const files = (await readdir(root)).filter((file) => file.endsWith('.tsx'))
    const optionsAllowed = new Set(['settings-screen.tsx', 'add-feed.tsx', 'feed-screen.tsx'])
    const strayOptions: string[] = []
    const missingCell: string[] = []
    for (const file of files) {
      const source = await readFile(resolve(root, file), 'utf8')
      if (!optionsAllowed.has(file) && /<Options(?=[\s/>])/.test(source)) strayOptions.push(file)
      if (file.endsWith('-screen.tsx') && !/<ActionCell(?=[\s/>])/.test(source)) {
        missingCell.push(file)
      }
    }
    expect(strayOptions).toEqual([])
    expect(missingCell).toEqual([])
  })
})
