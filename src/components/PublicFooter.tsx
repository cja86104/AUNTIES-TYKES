import { Link } from 'react-router-dom'
import { MapPin, Mail, Clock } from 'lucide-react'
import { useStore } from '../store/useStore'
import PlainViewToggle from '../world/PlainViewToggle.tsx'

export default function PublicFooter() {
  const settings = useStore((s) => s.settings)

  return (
    <footer className="mt-24 border-t border-slate-200 bg-white">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-14 lg:grid-cols-4 lg:px-8">
        <div className="lg:col-span-2">
          <div className="flex items-center gap-3">
            <img src="/logo-mark.png" alt="Auntie's Tykes" className="h-11 w-11 shrink-0 object-contain" />
            <span className="font-display text-xl font-extrabold text-slate-900"><span className="text-[#FF13F0]">Auntie's</span> Tykes</span>
          </div>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-ink">{settings.tagline}</p>
        </div>

        <div>
          <h4 className="font-display text-sm font-bold uppercase tracking-wider text-slate-900">Explore</h4>
          <ul className="mt-4 space-y-2.5 text-sm">
            {[
              ['/parent-portal-guide', 'Portal guide'],
              ['/contact', 'Get in touch'],
              ['/login', 'Parent portal login'],
            ].map(([to, label]) => (
              <li key={to}>
                <Link to={to} className="text-ink transition hover:text-[#3F8570]">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="font-display text-sm font-bold uppercase tracking-wider text-slate-900">Visit & contact</h4>
          <ul className="mt-4 space-y-3.5 text-sm text-ink">
            <li className="flex gap-2.5">
              <MapPin size={16} className="mt-0.5 shrink-0 text-[#3F8570]" />
              {settings.address}
            </li>
            <li className="flex gap-2.5">
              <Mail size={16} className="mt-0.5 shrink-0 text-[#3F8570]" />
              <a className="transition hover:text-[#3F8570]" href={`mailto:${settings.email}`}>
                {settings.email}
              </a>
            </li>
            <li className="flex gap-2.5">
              <Clock size={16} className="mt-0.5 shrink-0 text-[#3F8570]" />
              {settings.hours}
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-slate-200">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-6 text-xs text-slate-700 sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <p>© {new Date().getFullYear()} <span className="text-[#FF13F0]">Auntie's</span> Tykes Family Child Care. All rights reserved.</p>
          <p className="flex flex-wrap items-center gap-3">
            Made with care in Camp Hill, Pennsylvania.
            <PlainViewToggle
              side="landing"
              labels={{ plain: 'Plain view', world: 'Show the yard', hint: 'Turn off the 3D picture and show the plain page' }}
            />
          </p>
        </div>
      </div>
    </footer>
  )
}