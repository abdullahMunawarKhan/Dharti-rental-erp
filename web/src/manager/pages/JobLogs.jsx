import { useState } from 'react'
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  Fuel,
  Gauge,
  Image as ImageIcon,
  MapPin,
  Ruler,
  Wrench,
} from 'lucide-react'
import { PageLoader } from '../../components/Loader'
import { useApi } from '../../lib/api'
import { formatDate } from '../../lib/format'
import {
  Button,
  Kpi,
  PageHeader,
  Panel,
  StatusPill,
  TableShell,
  Td,
  Th,
} from '../../components/layouts/dashboard-ui'

export default function JobLogs() {
  const { data, loading, error } = useApi('/manager/job-logs')
  const [uploads, setUploads] = useState({})

  if (loading) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={ClipboardList}
        eyebrow="Dispatch Console"
        title="Job Logs"
        subtitle="Could not reach the Dharti backend."
      />
    )
  }

  const { jobs, breakdowns } = data
  const totalArea = jobs.reduce((sum, j) => sum + j.areaAcres, 0)
  const totalDiesel = jobs.reduce((sum, j) => sum + j.dieselL, 0)

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ClipboardList}
        eyebrow="Dispatch Console"
        title="Job Logs"
        subtitle="Hour-meter start/end, area covered, field photos and diesel — managed for operators."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Jobs Today" value={jobs.length} tone="brand" icon={ClipboardList} />
        <Kpi label="Area Covered" value={`${totalArea.toFixed(1)} ac`} tone="neutral" icon={Ruler} />
        <Kpi label="Diesel Logged" value={`${totalDiesel} L`} tone="neutral" icon={Fuel} />
        <Kpi
          label="Awaiting Sign-off"
          value={jobs.filter((j) => !j.signOff).length}
          tone="pending"
          icon={Gauge}
        />
      </div>

      <Panel
        title="Field Job Logs"
        subtitle="Start / end hour meter and area covered per job"
        action={<StatusPill status="info" label="Operator managed" />}
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>Machine</Th>
              <Th>Operator</Th>
              <Th>Farmer / Field</Th>
              <Th className="text-right">Start hrs</Th>
              <Th className="text-right">End hrs</Th>
              <Th className="text-right">Hours</Th>
              <Th className="text-right">Acres</Th>
              <Th className="text-right">Diesel</Th>
              <Th>Photo</Th>
              <Th>Status</Th>
            </>
          }
        >
          {jobs.map((j) => {
            const hrs = j.endHrs != null ? (j.endHrs - j.startHrs).toFixed(1) : null
            const hasPhoto = j.photo || uploads[j.id]
            return (
              <tr key={j.id} className="hover:bg-slate-50/70">
                <Td className="font-semibold text-slate-900">{j.machine}</Td>
                <Td className="text-slate-600">{j.operator}</Td>
                <Td>
                  <span className="block font-semibold text-slate-800">{j.farmer}</span>
                  <span className="flex items-center gap-1 text-xs text-slate-400">
                    <MapPin className="h-3 w-3" /> {j.field} · {j.village}
                  </span>
                </Td>
                <Td className="text-right font-mono text-slate-600">{j.startHrs.toFixed(1)}</Td>
                <Td className="text-right font-mono text-slate-600">
                  {j.endHrs != null ? j.endHrs.toFixed(1) : '—'}
                </Td>
                <Td className="text-right font-mono font-semibold text-slate-900">
                  {hrs != null ? `${hrs} h` : <span className="text-brand-600">Running</span>}
                </Td>
                <Td className="text-right font-mono text-slate-600">{j.areaAcres}</Td>
                <Td className="text-right font-mono text-slate-600">{j.dieselL} L</Td>
                <Td>
                  <Button
                    variant={hasPhoto ? 'soft' : 'ghost'}
                    size="sm"
                    onClick={() => setUploads((prev) => ({ ...prev, [j.id]: true }))}
                  >
                    {hasPhoto ? (
                      <>
                        <ImageIcon className="h-3.5 w-3.5" /> Attached
                      </>
                    ) : (
                      <>
                        <Camera className="h-3.5 w-3.5" /> Upload
                      </>
                    )}
                  </Button>
                </Td>
                <Td>
                  <StatusPill status={j.status} live={j.status === 'in_progress'} />
                </Td>
              </tr>
            )
          })}
        </TableShell>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Diesel Log" subtitle="Consumption captured at job close">
          <ul className="space-y-2">
            {jobs.map((j) => (
              <li
                key={j.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5"
              >
                <span className="flex items-center gap-2 text-sm text-slate-600">
                  <Fuel className="h-4 w-4 text-brand-500" /> {j.machine}
                </span>
                <span className="font-mono text-sm font-semibold text-slate-900">
                  {j.dieselL} L{' '}
                  <span className="text-xs font-normal text-slate-400">
                    on {j.startedAt ? formatDate(j.startedAt) : '—'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel
          title="Report Breakdown"
          subtitle="Breakdowns raised by operators during jobs"
          action={<StatusPill status={breakdowns.length ? 'breakdown' : 'available'} label={`${breakdowns.length} open`} />}
        >
          {breakdowns.length ? (
            <ul className="space-y-3">
              {breakdowns.map((b) => (
                <li
                  key={b.id}
                  className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50/60 p-4"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-red-100 text-red-600">
                    <Wrench className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-slate-900">{b.machine}</p>
                    <p className="text-sm text-slate-600">{b.issue}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {formatDate(b.at, { withTime: true })}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> No breakdowns reported — fleet running clean.
            </p>
          )}
        </Panel>
      </div>
    </div>
  )
}
