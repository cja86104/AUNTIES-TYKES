import { Suspense, lazy } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import PageTransition, { Reveal } from '../../components/PageTransition'
import { HeroPhoto, HeroText } from '../../components/HomeHero'
import { LANDING_VARIANT } from '../../world/config.ts'
import { useWorldMode } from '../../world/useWorldMode.ts'

/*
 * Tykes World on the landing (off for every visitor until the owner approves
 * it; preview with ?world=1, and &variant=a or &variant=b to choose). Loaded
 * only when on, so a visitor with the world off downloads nothing extra.
 */
const LandingWindow = lazy(() => import('../../world/LandingWorld.tsx').then((m) => ({ default: m.LandingWindow })))
const LandingStage = lazy(() => import('../../world/LandingWorld.tsx').then((m) => ({ default: m.LandingStage })))

export default function Home() {
  const worldOn = useWorldMode('landing')
  const [params] = useSearchParams()
  const asked = params.get('variant')
  const stage = worldOn && (asked === 'a' || asked === 'b' ? asked === 'b' : LANDING_VARIANT === 'b')
  return (
    <PageTransition>
      {stage ? (
        // The stage's own height is held while it loads, so nothing below it moves.
        <Suspense fallback={<section className="relative h-[500vh]" />}>
          <LandingStage />
        </Suspense>
      ) : (
        <>
        {/* Hero */}
        <section className="relative px-5 pb-16 pt-10 lg:px-8 lg:pb-24 lg:pt-16">
          <div className="mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-[1.05fr_1fr]">
            <div>
              <HeroText />
            </div>

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.1 }}
              className="relative"
            >
              <div className="relative overflow-hidden rounded-[2rem] border border-white/70 bg-white shadow-[0_40px_80px_-40px_rgba(31,37,55,0.45)]">
                <div className="h-[420px] w-full overflow-hidden sm:h-[520px]">
                  {worldOn ? (
                    <Suspense fallback={<HeroPhoto />}>
                      <LandingWindow />
                    </Suspense>
                  ) : (
                    <HeroPhoto />
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        </section>
        </>
      )}

      {/* A note from Melissa */}
      <section className="px-5 py-20 lg:px-8">
        <Reveal>
          <div className="mx-auto max-w-5xl text-center">
            <p
              style={{ fontFamily: "'Caveat', cursive" }}
              className="text-4xl leading-[1.15] text-ink sm:text-5xl lg:text-[3.4rem]"
            >
              Every family who walks through this door becomes part of mine — that's not a slogan, it's just how I
              do things here.
            </p>
            <p
              style={{ fontFamily: "'Caveat', cursive" }}
              className="mt-6 text-3xl text-[#FF13F0] sm:text-4xl"
            >
              — AUNTIE 
            </p>
          </div>
        </Reveal>
      </section>
    </PageTransition>
  )
}
