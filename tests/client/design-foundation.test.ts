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

  it('binds each colour token once for both schemes', () => {
    const bound = ledger.match(/--x-(?:paper|tone|tone-deep|ink|grey|wash)\s*:\s*[^;]+/g) ?? []
    expect(bound.length).toBe(6)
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

  it('never sets words in capitals', () => {
    expect(declarations('text-transform')).not.toContain('uppercase')
    for (const value of declarations('font-variant(?:-caps)?')) expect(value).not.toMatch(/small-caps/)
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

describe('type', () => {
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
      'x-day-label',
      'x-feed',
      'x-field',
      'x-file',
      'x-fold-toggle',
      'x-gate-control',
      'x-gate-reason',
      'x-ledger',
      'x-ledger-row',
      'x-legend',
      'x-link',
      'x-notice',
      'x-older',
      'x-opt',
      'x-row',
      'x-rows',
      'x-save',
      'x-save-failure',
      'x-select',
      'x-title',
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

  it('documents every exported UI primitive in docs/DESIGN_SYSTEM.md', async () => {
    const barrel = await readFile(resolve(process.cwd(), 'src/client/ui/index.ts'), 'utf8')
    const doc = await readFile(resolve(process.cwd(), 'docs/DESIGN_SYSTEM.md'), 'utf8')
    const exports: string[] = []
    for (const [, list = ''] of barrel.matchAll(/export\s*\{([^}]+)\}/g)) {
      for (const entry of list.split(',')) {
        const trimmed = entry.trim()
        if (!trimmed || trimmed.startsWith('type ')) continue
        const name = trimmed
          .split(/\s+as\s+/)
          .at(-1)
          ?.trim()
        if (name) exports.push(name)
      }
    }
    expect(exports.length).toBeGreaterThan(10)
    const undocumented = exports.filter((name) => !doc.includes(`\`${name}\``))
    expect(undocumented).toEqual([])
  })
})
