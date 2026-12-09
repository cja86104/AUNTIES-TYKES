import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { LogIn } from 'lucide-react'
import { Button } from './ui'

/**
 * The approved hero text and buttons: unchanged, shared by both landing
 * variants. `inScene` (the walk-up, variant B): the words are painted on the
 * yard sign and the door sign, so headline and paragraph stay here for screen
 * readers only, and the buttons give way to the door itself and the nav
 * (owner's call, 2026-12-09).
 */
export function HeroText({ inScene = false }: { inScene?: boolean }) {
  if (inScene) {
    return (
      <div className="sr-only">
        <h1>Welcome to your Auntie's Tykes portal.</h1>
        <p>
          This is your Family's spot to check in anytime to see the menu, materials list, events, photos
          and a way to reach me all in one place.
        </p>
      </div>
    )
  }
  return (
    <>
      <motion.h1
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.06 }}
        className="font-display text-4xl font-black leading-[1.1] tracking-tight sm:text-5xl"
      >
        <span className="text-rainbow-red rainbow-outline">Welcome</span>{' '}
        <span className="text-rainbow-orange rainbow-outline">to</span>{' '}
        <span className="text-rainbow-gold rainbow-outline">your</span>{' '}
        <span className="text-[#FF13F0] rainbow-outline">Auntie's</span>{' '}
        <span className="text-rainbow-blue rainbow-outline">Tykes</span>{' '}
        <span className="text-rainbow-purple rainbow-outline">portal.</span>
      </motion.h1>

      <motion.p
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.14 }}
        className="mt-7 max-w-xl text-lg leading-relaxed text-ink"
      >
        This is your Family's spot to check in anytime to see the menu, materials list, events, photos
        and a way to reach me all in one place.
      </motion.p>

      <motion.div
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.2 }}
        className="mt-9 flex flex-wrap items-center gap-5"
      >
        <Button as={Link} to="/login" size="lg" variant="rainbow">
          <LogIn size={17} /> Parent login
        </Button>
        <Button as={Link} to="/contact" size="lg" variant="tan">
          Get in touch
        </Button>
      </motion.div>
    </>
  )
}

/** The approved rainbow-wall photo. */
export function HeroPhoto() {
  return (
    <img
      data-aiwp-slot="1"
      src="/hero-rainbow-wall.jpg"
      alt="A classroom wall at Auntie's Tykes decorated with colorful bubble-letter affirmations -- be kind, honest, thankful, brave, happy, humble, creative, you -- beside a plush rainbow with clouds and a handwritten quote: you're braver than you believe, stronger than you seem, smarter than you think"
      className="h-full w-full object-cover object-[50%_32%]"
    />
  )
}
