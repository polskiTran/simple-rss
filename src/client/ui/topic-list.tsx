import { Dialog } from '@base-ui/react/dialog'
import { useLayoutEffect, useRef, useState } from 'react'
import { ModelText } from './model-text.js'

export interface ListedTopic {
  readonly id: string
  readonly name: string
  readonly byModel: boolean
  readonly count: number
}

const READING_LINE = 120

export function TopicList({
  topics,
  label = 'Topics',
}: {
  readonly topics: readonly ListedTopic[]
  readonly label?: string
}) {
  const list = useRef<HTMLOListElement>(null)
  const { current, choose } = useSectionInView(topics.map(({ id }) => id))

  useLayoutEffect(() => {
    const box = list.current
    const marked = box?.querySelector<HTMLElement>('[aria-current]')?.closest('li')
    if (!box || !marked || current === undefined || box.scrollHeight <= box.clientHeight) return
    box.scrollTop = marked.offsetTop - (box.clientHeight - marked.offsetHeight) / 2
  }, [current])

  return (
    <nav aria-label={label}>
      <ol ref={list} className="x-topic-list">
        {topics.map(({ id, name, byModel, count }) => (
          <li key={id}>
            <Dialog.Close
              className="x-cell-opt"
              aria-current={id === current ? 'location' : undefined}
              onClick={() => choose(id)}
            >
              <span>{byModel ? <ModelText>{name}</ModelText> : name}</span>
              <span className="x-grey x-num">{count.toLocaleString('en-GB')}</span>
            </Dialog.Close>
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
