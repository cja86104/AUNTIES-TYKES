/**
 * Scroll progress through a sticky stage (Tykes World T3.3, landing variant
 * B): 0 when the stage's top reaches the top of the screen, 1 after
 * the sticky panel has travelled the stage's full scroll distance. Browser only; no dependency.
 */
import { useEffect, useState, type RefObject } from 'react'

const DOOR_PAUSE_MS = 2000

export function useStageProgress(stage: RefObject<HTMLElement | null>): number {
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    let previousTravel: number | null = null
    let holdUntil = 0
    let armed = true
    const measure = () => {
      const element = stage.current
      if (element === null) return
      const travelled = -element.getBoundingClientRect().top
      const span = Math.max(1, element.offsetHeight - (element.firstElementChild?.clientHeight ?? window.innerHeight))
      const now = performance.now()
      // Start only on a forward crossing. A restored page below the yard
      // should stay there. Allow another pause after walking back up the path.
      if (previousTravel !== null && armed && previousTravel < span && travelled >= span) {
        holdUntil = now + DOOR_PAUSE_MS
        armed = false
      }
      if (travelled < span - 1) holdUntil = 0
      if (travelled < span * 0.9) armed = true
      previousTravel = travelled
      if (now < holdUntil && travelled > span) {
        window.scrollTo({ top: window.scrollY - (travelled - span), behavior: 'instant' })
      }
      setProgress(Math.max(0, Math.min(1, travelled / span)))
    }
    measure()
    window.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
    }
  }, [stage])
  return progress
}
