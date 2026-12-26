export function Container({ className = '', children }) {
  return (
    <div className={`mx-auto w-full max-w-7xl px-5 sm:px-8 ${className}`}>
      {children}
    </div>
  )
}

export function Section({ id, className = '', children }) {
  return (
    <section id={id} className={`scroll-mt-20 py-16 sm:py-24 ${className}`}>
      {children}
    </section>
  )
}

export function Eyebrow({ children, light = false }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] ring-1 ${
        light
          ? 'bg-white/10 text-blue-100 ring-white/20'
          : 'bg-brand-50 text-brand-700 ring-brand-100'
      }`}
    >
      {children}
    </span>
  )
}

export function SectionHeading({ eyebrow, title, sub, align = 'center', light = false }) {
  const alignment =
    align === 'center'
      ? 'items-center text-center mx-auto'
      : 'items-start text-left'

  return (
    <div className={`flex max-w-3xl flex-col ${alignment}`}>
      {eyebrow ? <Eyebrow light={light}>{eyebrow}</Eyebrow> : null}
      <h2
        className={`mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl ${
          light ? 'text-white' : 'text-slate-900'
        }`}
      >
        {title}
      </h2>
      {sub ? (
        <p
          className={`mt-4 text-base leading-relaxed sm:text-lg ${
            light ? 'text-blue-100' : 'text-slate-600'
          }`}
        >
          {sub}
        </p>
      ) : null}
    </div>
  )
}

const pillTones = {
  available: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  pending: 'bg-amber-50 text-amber-700 ring-amber-200',
  repair: 'bg-red-50 text-red-700 ring-red-200',
  info: 'bg-brand-50 text-brand-700 ring-brand-200',
  neutral: 'bg-slate-100 text-slate-600 ring-slate-200',
  solid: 'bg-brand-600 text-white ring-brand-600',
}

const dotTones = {
  available: 'bg-emerald-500',
  pending: 'bg-amber-500',
  repair: 'bg-red-500',
  info: 'bg-brand-500',
  neutral: 'bg-slate-400',
  solid: 'bg-white',
}

export function LiveDot({ tone = 'available', className = '' }) {
  return (
    <span className={`relative flex h-2 w-2 ${className}`}>
      <span
        className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${dotTones[tone]}`}
      />
      <span className={`relative inline-flex h-2 w-2 rounded-full ${dotTones[tone]}`} />
    </span>
  )
}

export function Pill({ tone = 'neutral', children, live = false, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${pillTones[tone]} ${className}`}
    >
      {live ? <LiveDot tone={tone} /> : null}
      {children}
    </span>
  )
}

export function Card({ className = '', children }) {
  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_28px_-18px_rgba(15,23,42,0.18)] ${className}`}
    >
      {children}
    </div>
  )
}

export function StatTile({ label, value, tone = 'info', live = false }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
      <div className="flex items-center gap-2">
        {live ? <LiveDot tone={tone} /> : null}
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {label}
        </span>
      </div>
      <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900">{value}</p>
    </div>
  )
}

export function Toggle({ options, value, onChange, size = 'md', full = false }) {
  const pad = size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
  return (
    <div
      className={`${full ? 'flex w-full' : 'inline-flex'} max-w-full rounded-full border border-slate-200 bg-slate-50 p-1`}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`${full ? 'flex-1 text-center' : ''} whitespace-nowrap rounded-full font-semibold transition-all duration-200 ${pad} ${
              active
                ? 'bg-brand-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            aria-pressed={active}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
