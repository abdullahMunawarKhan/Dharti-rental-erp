import { Leaf, Mail, MapPin, Phone } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { Container } from './ui'

const quickLinks = [
  { href: '#services', key: 'nav.services' },
  { href: '#modules', key: 'nav.modules' },
  { href: '#farmer-app', key: 'nav.app' },
  { href: '#controller', key: 'nav.controller' },
  { href: '#fleet-health', key: 'nav.fleet' },
  { href: '#analytics', key: 'nav.analytics' },
]

export default function Footer() {
  const { t } = useLang()

  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <Container className="py-14">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white">
                <Leaf className="h-5 w-5" strokeWidth={2.4} />
              </span>
              <span className="text-[15px] font-extrabold tracking-tight text-slate-900">
                Dharti <span className="text-brand-600">Agri</span> Rentals
              </span>
            </div>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-600">{t('footer.tagline')}</p>

            <div className="mt-5 space-y-2 text-sm text-slate-600">
              <p className="flex items-center gap-2.5">
                <MapPin className="h-4 w-4 text-brand-600" /> Indore, Madhya Pradesh — 40 farming villages
              </p>
              <p className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 text-brand-600" />
                <span className="font-mono">+91 98765 43210</span>
              </p>
              <p className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 text-brand-600" /> hello@dhartiagri.in
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Explore</p>
            <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 lg:grid-cols-1">
              {quickLinks.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="text-sm font-medium text-slate-600 transition-colors hover:text-brand-700"
                  >
                    {t(link.key)}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Standard terminology</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {['khata', 'bigha \u2192 acres', 'mandi', 'hour meter', 'village cluster', 'Smart Batching', 'outbox'].map(
                (term) => (
                  <span
                    key={term}
                    className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-600"
                  >
                    {term}
                  </span>
                ),
              )}
            </div>
          </div>
        </div>

        <div className="mt-12 border-t border-slate-200 pt-6">
          <p className="text-center text-xs leading-relaxed text-slate-500">{t('footer.note')}</p>
        </div>
      </Container>
    </footer>
  )
}
