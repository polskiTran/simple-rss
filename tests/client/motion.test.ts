import { afterEach, describe, expect, it, vi } from 'vitest'
import { playArrivals, playDayChange } from '../../src/client/motion.js'

describe('the Digest motion', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('style')
    vi.restoreAllMocks()
  })

  it.each([
    ['240ms', 240],
    ['.24s', 240],
  ])('plays for the length a duration token gives as %s', (token, milliseconds) => {
    document.documentElement.style.setProperty('--duration-enter', token)
    const list = document.createElement('div')
    const animate = vi.spyOn(list, 'animate')

    playDayChange(list, 'older')

    expect(animate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ duration: milliseconds }))
  })

  it('drops arrival stagger delay under reduced motion', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    const first = document.createElement('section')
    const second = document.createElement('section')
    const animateSecond = vi.spyOn(second, 'animate')

    playArrivals([first, second])

    expect(animateSecond).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ delay: 0 }))
  })
})
