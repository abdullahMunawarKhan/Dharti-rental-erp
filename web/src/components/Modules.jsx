import {
  BarChart3,
  Bell,
  CalendarDays,
  IndianRupee,
  Package,
  PhoneCall,
  Timer,
  Tractor,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react'
import { useLang } from '../lib/i18n'
import { Container, Section, SectionHeading } from './ui'

const modules = [
  {
    code: 'A',
    icon: Users,
    title: 'Farmer & Field Management',
    desc: 'Multiple fields per farmer, each saved in acres.',
  },
  {
    code: 'B',
    icon: PhoneCall,
    title: 'Booking Management',
    desc: 'Inbound calls, voice notes and outbound missed-call callbacks.',
  },
  {
    code: 'C',
    icon: Tractor,
    title: 'Machine Management',
    desc: 'Full fleet records for every tractor, drill, harvester and reaper.',
  },
  {
    code: 'D',
    icon: UserCheck,
    title: 'Operator Management',
    desc: '10 fixed operators with skills, shifts and assignments.',
  },
  {
    code: 'E',
    icon: CalendarDays,
    title: 'Scheduling & Allocation',
    desc: 'Double-booking lock across machines, operators and villages.',
  },
  {
    code: 'F',
    icon: Timer,
    title: 'Job Tracking',
    desc: 'Start / end hour meter, photo proof and farmer sign-off.',
  },
  {
    code: 'G',
    icon: Package,
    title: 'Tool Rental Management',
    desc: '\u20B91,000 deposit with auto late fee & damage deduction.',
  },
  {
    code: 'H',
    icon: Wrench,
    title: 'Maintenance Management',
    desc: 'Engine-hour based servicing and spares reminders.',
  },
  {
    code: 'I',
    icon: IndianRupee,
    title: 'Financial Management',
    desc: 'Cash / UPI / khata tracking with GST-exempt bills.',
  },
  {
    code: 'J',
    icon: BarChart3,
    title: 'Reports & Analytics',
    desc: 'Village-wise, machine-wise and season-wise performance.',
  },
  {
    code: 'K',
    icon: Bell,
    title: 'Notifications & Communication',
    desc: 'Hindi WhatsApp & SMS outbox for every key event.',
  },
]

export default function Modules() {
  const { t } = useLang()

  return (
    <Section id="modules" className="bg-slate-50">
      <Container>
        <SectionHeading
          eyebrow="System Blueprint"
          title={t('modules.title')}
          sub={t('modules.subtitle')}
        />

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((module) => {
            const Icon = module.icon
            return (
              <div
                key={module.code}
                className="group flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5 transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-[0_20px_40px_-32px_rgba(37,99,235,0.6)]"
              >
                <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                  <Icon className="h-5 w-5" strokeWidth={2.2} />
                  <span className="absolute -top-1.5 -left-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-brand-600 font-mono text-[10px] font-bold text-white">
                    {module.code}
                  </span>
                </span>
                <div>
                  <h3 className="text-[15px] font-bold leading-snug text-slate-900">
                    {module.title}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{module.desc}</p>
                </div>
              </div>
            )
          })}
        </div>
      </Container>
    </Section>
  )
}
