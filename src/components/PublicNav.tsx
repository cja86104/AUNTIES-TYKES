import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Menu, X, LogIn, LayoutDashboard } from 'lucide-react'
import { useStore } from '../store/useStore'
import { Button } from './ui'
import { cx } from '../lib/helpers'
import { useWorldMode } from '../world/useWorldMode.ts'

const links = [
  { to: '/', label: 'Home' },
  { to: '/parent-portal-guide', label: 'Portal Guide' },
  { to: '/contact', label: 'Contact' },
]

/**
 * With Tykes World on (owner's request, 2026-12-09): a "Get in touch" link
 * beside Contact, to the same page, and the Parent Login button in the house's
 * shutter navy. It is a plain link, so only Contact lights up on /contact.
 * With the world off the nav is unchanged.
 */
const WORLD_EXTRA = { to: '/contact', label: 'Get in touch' }

export default function PublicNav() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const user = useStore((s) => s.user)
  const location = useLocation()
  const worldOn = useWorldMode('landing')
  const loginVariant = worldOn ? 'navy' : 'primary'

  useEffect(() => setOpen(false), [location.pathname])
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const portalHref = user ? (user.role === 'admin' ? '/admin/dashboard' : '/parent/dashboard') : '/login'

  return (
    <header
      className={cx(
        'sticky top-0 z-50 transition-all duration-300',
        scrolled ? 'border-b border-slate-200/80 bg-canvas/85 backdrop-blur-xl' : 'bg-transparent',
      )}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3.5 lg:px-8">
        <Link to="/" className="group flex items-center gap-3" aria-label="Auntie's Tykes home">
          <img
            src="/logo-mark.png"
            alt="Auntie's Tykes"
            className="h-11 w-11 shrink-0 object-contain transition-transform duration-300 group-hover:rotate-6"
          />
          <span className="leading-tight">
            <span className="block font-display text-lg font-extrabold tracking-tight">
              <span className="text-[#FF13F0] rainbow-outline-sm">Auntie's</span> <span className="text-rainbow-blue rainbow-outline-sm">Tykes</span>
            </span>
            <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-ink">
              Family Daycare, Preschool, Pre-K and Summer camp
            </span>
          </span>
        </Link>

        <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Main">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) =>
                cx(
                  'relative rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                  isActive ? 'text-[#3F8570]' : 'text-ink hover:text-[#3F8570]',
                )
              }
            >
              {({ isActive }) => (
                <span className="relative">
                  {l.label}
                  {isActive && (
                    <motion.span
                      layoutId="nav-underline"
                      className="absolute -bottom-1.5 left-0 right-0 h-0.5 rounded-full bg-[#F5B942]"
                    />
                  )}
                </span>
              )}
            </NavLink>
          ))}
          {worldOn && (
            <Link to={WORLD_EXTRA.to} className="relative rounded-lg px-3 py-2 text-sm font-semibold text-ink transition-colors hover:text-[#3F8570]">
              {WORLD_EXTRA.label}
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-2">
          <Button as={Link} to={portalHref} size="sm" variant={loginVariant} className="hidden sm:inline-flex">
            {user ? <LayoutDashboard size={15} /> : <LogIn size={15} />}
            {user ? 'My Portal' : 'Parent Login'}
          </Button>
          <button
            onClick={() => setOpen((o) => !o)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:border-[#3F8570] hover:text-[#3F8570] xl:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28 }}
            className="overflow-hidden border-t border-slate-200 bg-white xl:hidden"
            aria-label="Mobile"
          >
            <div className="mx-auto max-w-7xl px-5 py-4">
              {links.map((l, i) => (
                <motion.div
                  key={l.to}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.03 * i }}
                >
                  <NavLink
                    to={l.to}
                    className={({ isActive }) =>
                      cx(
                        'block rounded-xl px-3 py-3 text-base font-semibold',
                        isActive ? 'bg-[#3F8570]/10 text-[#1F4A3D]' : 'text-ink hover:bg-slate-50',
                      )
                    }
                  >
                    {l.label}
                  </NavLink>
                </motion.div>
              ))}
              {worldOn && (
                <motion.div initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.03 * links.length }}>
                  <Link to={WORLD_EXTRA.to} className="block rounded-xl px-3 py-3 text-base font-semibold text-ink hover:bg-slate-50">
                    {WORLD_EXTRA.label}
                  </Link>
                </motion.div>
              )}
              <Button as={Link} to={portalHref} variant={loginVariant} className="mt-3 w-full" size="md">
                {user ? 'Go to my portal' : 'Parent Login'}
              </Button>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  )
}