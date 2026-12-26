import { useId } from 'react'

/**
 * The 3-dots loader (adapted from the 21st.dev component by @theutkarshmail).
 *
 * Three dots merge into a gooey blob, a droplet lifts off, the group spins.
 * The animation lives in index.css (`.loader-3dots`); this component only picks
 * a scale, a colour and supplies the per-instance SVG `goo` filter.
 *
 * @param {object} props
 * @param {'xs'|'sm'|'md'|'lg'} [props.size]  Visual scale (default 'md')
 * @param {'brand'|'slate'|'white'|'current'} [props.tone]  Dot colour
 * @param {string} [props.label]  Optional caption under the dots
 * @param {string} [props.className]
 */
const UNITS = { xs: 0.18, sm: 0.3, md: 0.5, lg: 0.9 }

const TONES = {
  brand: 'text-brand-600',
  slate: 'text-slate-400',
  white: 'text-white',
  current: '',
}

export default function Loader({ size = 'md', tone = 'brand', label, className = '' }) {
  const uid = useId().replace(/:/g, '')
  const filterId = `loader-goo-${uid}`
  const u = UNITS[size] ?? UNITS.md

  return (
    <span
      role="status"
      aria-label={label || 'Loading'}
      className={['inline-flex flex-col items-center gap-3', TONES[tone] ?? '', className].join(' ').trim()}
    >
      <span className="loader-3dots" style={{ '--u': `${u}px`, filter: `url(#${filterId})` }}>
        <svg aria-hidden="true" width="0" height="0" className="absolute">
          <defs>
            <filter id={filterId}>
              <feGaussianBlur in="SourceGraphic" stdDeviation={10 * u} result="blur" />
              <feColorMatrix
                in="blur"
                mode="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 21 -7"
              />
            </filter>
          </defs>
        </svg>
        <span className="loader-3dots__spin">
          <span className="dot dot-1" />
          <span className="dot dot-2" />
          <span className="dot dot-3" />
        </span>
      </span>
      {label ? <span className="text-sm font-medium text-slate-500">{label}</span> : null}
    </span>
  )
}

/** Page/section placeholder: keeps the old `h-72` height so layouts stay stable. */
export function PageLoader({ label = 'Loading…', className = 'h-72' }) {
  return (
    <div className={['grid place-items-center', className].join(' ').trim()}>
      <Loader size="md" label={label} />
    </div>
  )
}

/** Full-viewport placeholder for route guards and session checks. */
export function FullScreenLoader({ label = 'Loading…' }) {
  return (
    <div className="grid min-h-screen place-items-center bg-slate-50">
      <Loader size="md" label={label} />
    </div>
  )
}
