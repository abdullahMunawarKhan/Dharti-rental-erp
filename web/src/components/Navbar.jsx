import { useEffect, useState } from 'react'
import { Leaf, Menu, PhoneCall, X } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { Container } from './ui'

const links = [
  { href: '#services', key: 'nav.services' },
  { href: '#modules', key: 'nav.modules' },
  { href: '#farmer-app', key: 'nav.app' },
  { href: '#controller', key: 'nav.controller' },
  { href: '#fleet-health', key: 'nav.fleet' },
  { href: '#analytics', key: 'nav.analytics' },
]

export function LangToggle({ size = 'md' }) {
  const { lang, setLang } = useLang()
  const pad = size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'

  return (
    <div className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 p-0.5">
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        className={`rounded-full font-semibold transition-colors ${pad} ${
          lang === 'en' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang('hi')}
        aria-pressed={lang === 'hi'}
        className={`rounded-full font-semibold transition-colors ${pad} ${
          lang === 'hi' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
        }`}
      >
        हिंदी
      </button>
    </div>
  )
}

function Brand({ onNavigate }) {
  return (
    <a
      href="#top"
      onClick={onNavigate}
      className="flex items-center gap-2.5"
      aria-label="Dharti Agri Rentals home"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-sm">
        <Leaf className="h-5 w-5" strokeWidth={2.4} />
      </span>
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-extrabold tracking-tight text-slate-900">
          Dharti <span className="text-brand-600">Agri</span> Rentals
        </span>
        <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
          Indore • 40 Villages
        </span>
      </span>
    </a>
  )
}

export default function Navbar() {
  const { t } = useLang()
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const close = () => setOpen(false)

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 border-b transition-all duration-300 ${
        scrolled
          ? 'border-slate-200 bg-white/85 backdrop-blur-xl shadow-[0_8px_24px_-20px_rgba(15,23,42,0.5)]'
          : 'border-transparent bg-white/60 backdrop-blur-md'
      }`}
    >
      <Container>
        <nav className="flex h-16 items-center justify-between gap-4">
          <Brand onNavigate={close} />

          <ul className="hidden items-center gap-0.5 lg:flex">
            {links.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-brand-700"
                >
                  {t(link.key)}
                </a>
              </li>
            ))}
          </ul>

          <div className="hidden items-center gap-3 lg:flex">
            <LangToggle />
            <a
              href="#top"
              className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700"
            >
              <PhoneCall className="h-4 w-4" />
              {t('nav.demo')}
            </a>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <LangToggle size="sm" />
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-label={t('nav.menu')}
              aria-expanded={open}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700"
            >
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </nav>
      </Container>

      {open ? (
        <div className="border-t border-slate-200 bg-white lg:hidden">
          <Container className="py-3">
            <ul className="grid gap-1">
              {links.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    onClick={close}
                    className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-brand-700"
                  >
                    {t(link.key)}
                  </a>
                </li>
              ))}
            </ul>
            <a
              href="#top"
              onClick={close}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white"
            >
              <PhoneCall className="h-4 w-4" />
              {t('nav.demo')}
            </a>
          </Container>
        </div>
      ) : null}
    </header>
  )
}
