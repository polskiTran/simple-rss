import { Button } from '@base-ui/react/button'
import { useLayoutEffect, useRef, useState } from 'react'
import { ModelText } from './model-text.js'

export interface ContentsEntry {
  readonly id: string
  readonly name: string
  readonly byModel: boolean
  readonly count: number
}

const READING_LINE = 120

export function Contents({ title, entries }: { readonly title: string; readonly entries: readonly ContentsEntry[] }) {
  const list = useRef<HTMLElement>(null)
  const { current, choose } = useSectionInView(entries.map(({ id }) => id))

  useLayoutEffect(() => {
    const box = list.current
    const marked = box?.querySelector('[aria-current]')
    if (!box || !marked || box.scrollHeight <= box.clientHeight) return
    const frame = box.getBoundingClientRect()
    const { top, bottom } = marked.getBoundingClientRect()
    if (current !== undefined && top < frame.top) box.scrollTop -= frame.top - top
    else if (bottom > frame.bottom) box.scrollTop += bottom - frame.bottom
  }, [current])

  return (
    <nav ref={list} className="x-contents" aria-label="Contents">
      <p>{title}</p>
      <ol>
        {entries.map(({ id, name, byModel, count }) => (
          <li key={id}>
            <Button aria-current={id === current ? 'location' : undefined} onClick={() => choose(id)}>
              <span>{byModel ? <ModelText>{name}</ModelText> : name}</span>
              <span className="x-num">{count.toLocaleString('en-GB')}</span>
            </Button>
          </li>
        ))}
      </ol>
    </nav>
  )
}

function useSectionInView(ids: readonly string[]) {
  const [first] = ids
  const [current, setCurrent] = useState(first)
  const chosen = useRef<{ readonly id: string; readonly scrollY: number }>(undefined)
  const all = ids.join(' ')

  useLayoutEffect(() => {
    const sections = all.split(' ')
    const track = () => {
      const { scrollY, innerHeight } = window
      if (chosen.current?.scrollY === scrollY) return setCurrent(chosen.current.id)
      const atEnd = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 1
      const passed = sections.filter(
        (id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY) <= READING_LINE,
      )
      setCurrent(atEnd ? sections.at(-1) : (passed.at(-1) ?? sections[0]))
    }
    track()
    window.addEventListener('scroll', track, { passive: true })
    window.addEventListener('resize', track)
    return () => {
      window.removeEventListener('scroll', track)
      window.removeEventListener('resize', track)
    }
  }, [all])

  const choose = (id: string) => {
    const section = document.getElementById(id)
    if (!section) return
    section.tabIndex = -1
    section.scrollIntoView({ block: 'start' })
    const pinned = document.querySelector('.x-save-failure')?.getBoundingClientRect().bottom ?? 0
    const covered = pinned - section.getBoundingClientRect().top
    if (covered > 0) window.scrollBy(0, -covered)
    section.focus({ preventScroll: true })
    chosen.current = { id, scrollY: window.scrollY }
    setCurrent(id)
  }
  return { current, choose }
}
