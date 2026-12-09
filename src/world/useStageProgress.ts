/**
 * Scroll progress through a sticky stage (Tykes World T3.3, landing variant
 * B): 0 when the stage's top reaches the top of the screen, 1 after
 * the sticky panel has travelled the stage's full scroll distance. Browser only; no dependency.
 */
import { useEffect, useState, type RefObject } from 'react'

export function useStageProgress(stage: RefObject<HTMLElement | null>): number {
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    let frame = 0
    const measure = () => {
      frame = 0
      const element = stage.current
      if (element === null) return
      const travelled = -element.getBoundingClientRect().top
      const span = Math.max(1, element.offsetHeight - (element.firstElementChild?.clientHeight ?? window.innerHeight))
      setProgress(Math.max(0, Math.min(1, travelled / span)))
    }
    const onScroll = () => {
      if (frame === 0) frame = requestAnimationFrame(measure)
    }
    measure()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [stage])
  return progress
}
