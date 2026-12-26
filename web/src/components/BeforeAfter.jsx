import { CheckCircle2, XCircle } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { Container, Section, SectionHeading } from './ui'

const pairs = [
  {
    before: 'Forgotten booking requests and missed calls never called back',
    after: 'Every inbound & outbound call logged with a one-click callback list',
  },
  {
    before: 'Unread paper diaries and scattered WhatsApp notes',
    after: 'One live schedule across all 40 villages',
  },
  {
    before: 'Disputed bigha vs. acres and untracked hours',
    after: 'Fields saved in acres with hour-meter start / end proof',
  },
  {
    before: 'Uncollected khata dues across villages',
    after: 'Village-wise khata dues tracked and auto-reminded',
  },
  {
    before: 'Blind diesel spend with no per-machine view',
    after: 'Diesel logged per machine with anomaly alerts',
  },
  {
    before: 'No idea which machine actually makes money',
    after: 'Net profit per machine: Revenue \u2212 Diesel \u2212 Repairs \u2212 Spares',
  },
]

export default function BeforeAfter() {
  const { t } = useLang()

  return (
    <Section id="shift" className="bg-slate-50">
      <Container>
        <SectionHeading
          eyebrow="The Problem → Digital Shift"
          title={t('hero.headlineA') === 'The Digital Backbone of' ? 'Before Dharti vs. The Digital Shift' : 'धरती से पहले बनाम डिजिटल बदलाव'}
          sub="How Dharti eliminates the everyday chaos of running a machinery fleet across 40 villages."
        />

        <div className="mt-12 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_20px_40px_-30px_rgba(15,23,42,0.25)]">
          <div className="grid md:grid-cols-2">
            <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-100/80 px-5 py-4 md:border-b-0 md:border-r">
              <XCircle className="h-5 w-5 text-red-500" />
              <span className="text-sm font-bold uppercase tracking-wide text-slate-700">
                Before Dharti
              </span>
            </div>
            <div className="flex items-center gap-2 border-b border-brand-700 bg-brand-600 px-5 py-4">
              <CheckCircle2 className="h-5 w-5 text-white" />
              <span className="text-sm font-bold uppercase tracking-wide text-white">
                With Dharti
              </span>
            </div>
          </div>

          {pairs.map((pair, index) => (
            <div
              key={pair.after}
              className={`grid md:grid-cols-2 ${index > 0 ? 'border-t border-slate-200' : ''}`}
            >
              <div className="flex items-start gap-3 px-5 py-4 md:border-r md:border-slate-200">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <p className="text-sm leading-relaxed text-slate-500 line-through decoration-slate-300">
                  {pair.before}
                </p>
              </div>
              <div className="flex items-start gap-3 bg-brand-50/50 px-5 py-4">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                <p className="text-sm font-medium leading-relaxed text-slate-800">{pair.after}</p>
              </div>
            </div>
          ))}
        </div>
      </Container>
    </Section>
  )
}
