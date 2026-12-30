import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, normalize } from 'node:path'

const namedButNeverTracked = new Set(['railway.json', 'metrics.json'])
const vendored = /^tools\/oxlint\/anti-slop\//u

const pathSpan = /^[\w.@][\w.@-]*(?:\/[\w.@-]+)*\.(?:ts|tsx|mts|js|mjs|css|md|json|jsonc|html|yml|yaml|sql)$/u
const identifier = /^[A-Za-z_$][\w$]*$/u
const codeSpan = /`([^`\n]+)`/gu
const designReference = /^@([^#\s]+\.[\w-]+)(?:#[^\s]+)?$/u
const adrCitation = /\bADR[ -](\d{4})\b/gu
const adrHistory = /^(?:\*\*Amended\b|> (?:Superseded by|Narrowed to)\b)/iu
const relativeLink = /\]\((?!https?:|mailto:|#)([^)\s#]+)(?:#[^)\s]*)?\)/gu

type Finding = { file: string; line: number; problem: string }

const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter((path) => path !== '' && existsSync(path))
const trackedSet = new Set(tracked)
const adrNumbers = new Set(tracked.flatMap((path) => /^docs\/adr\/(\d{4})-/u.exec(path)?.[1] ?? []))

function resolveSpan(span: string): string[] {
  if (trackedSet.has(span)) return [span]
  return tracked.filter((path) => path.endsWith(`/${span}`))
}

function proseLines(source: string): { text: string; line: number }[] {
  let fenced = false
  return source.split('\n').flatMap((text, index) => {
    if (/^\s*(```|~~~)/u.test(text)) {
      fenced = !fenced
      return []
    }
    return fenced ? [] : [{ text, line: index + 1 }]
  })
}

function check(file: string): Finding[] {
  const findings: Finding[] = []
  for (const { text, line } of proseLines(readFileSync(file, 'utf8'))) {
    if (file.startsWith('docs/adr/') && adrHistory.test(text)) {
      findings.push({
        file,
        line,
        problem: 'Rewrite the current decision or remove a reversed one. Git keeps the history.',
      })
    }
    const spans = [...text.matchAll(codeSpan)]
    spans.forEach((match, index) => {
      const span = match[1] ?? ''
      const target = file === 'DESIGN.md' && designReference.exec(span)?.[1]
      if (target) {
        if (!trackedSet.has(normalize(target))) {
          findings.push({ file, line, problem: `\`${span}\` names no file relative to DESIGN.md` })
        }
        return
      }
      if (!pathSpan.test(span) || namedButNeverTracked.has(span)) return
      const candidates = resolveSpan(span)
      if (candidates.length === 0) {
        findings.push({ file, line, problem: `\`${span}\` names no file in the repository` })
        return
      }
      const next = spans[index + 1]
      const between = next ? text.slice((match.index ?? 0) + match[0].length, next.index) : ''
      const symbol = next?.[1] ?? ''
      if (!next || between.trim() !== '' || !identifier.test(symbol)) return
      const word = new RegExp(`(?<![\\w$])${symbol.replace(/\$/gu, '\\$')}(?![\\w$])`, 'u')
      if (!candidates.some((path) => word.test(readFileSync(path, 'utf8')))) {
        findings.push({ file, line, problem: `\`${span}\` has no \`${symbol}\`` })
      }
    })
    for (const [citation, number = ''] of text.matchAll(adrCitation)) {
      if (!adrNumbers.has(number)) findings.push({ file, line, problem: `${citation} is no decision in docs/adr/` })
    }
    for (const [, target = ''] of text.matchAll(relativeLink)) {
      const resolved = normalize(`${dirname(file)}/${decodeURIComponent(target)}`).replace(/\/$/u, '')
      if (!trackedSet.has(resolved) && !tracked.some((path) => path.startsWith(`${resolved}/`))) {
        findings.push({ file, line, problem: `link to ${target} leads nowhere` })
      }
    }
  }
  return findings
}

const findings = tracked.filter((path) => path.endsWith('.md') && !vendored.test(path)).flatMap(check)
for (const { file, line, problem } of findings) console.error(`${file}:${line}  ${problem}`)
if (findings.length > 0) {
  console.error(`\nFound ${findings.length} documentation issue(s).`)
  process.exit(1)
}
