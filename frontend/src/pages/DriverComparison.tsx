import { useState } from 'react'
import type { Data } from 'plotly.js-dist-min'
import { useFetch } from '../services/api'
import { formatTime } from '../services/format'
import type { Compare, Drivers, Lap, Laps } from '../types/api'
import Chart from '../components/Chart'
import { Empty, Load, Select, Table, TeamName } from '../components/ui'
import { LapTimeChart, PositionChart, TelemetryCharts, lines } from '../components/charts'

const COMPOUNDS: Record<string, string> = { SOFT: '#ef4444', MEDIUM: '#facc15', HARD: '#e4e4e7', INTERMEDIATE: '#22c55e', WET: '#3b82f6' }

export default function DriverComparison({ base }: { base: string }) {
  const drivers = useFetch<Drivers>(`${base}/drivers`)
  const laps = useFetch<Laps>(`${base}/laps`)
  return (
    <Load state={drivers}>
      {(d) => <Load state={laps}>{(l) => <Comparison base={base} info={d} laps={l.laps} />}</Load>}
    </Load>
  )
}

function Comparison({ base, info, laps }: { base: string; info: Drivers; laps: Lap[] }) {
  const [selected, setSelected] = useState<string[]>([])
  const [lapChoice, setLap] = useState<number>()
  const numbers = [...new Set(laps.map((l) => l.lap))].sort((a, b) => a - b)
  const lap = lapChoice ?? numbers[0]
  const query = `drivers=${selected.join(',')}${lap === undefined ? '' : `&lap=${lap}`}`
  const compare = useFetch<Compare>(selected.length >= 2 ? `${base}/compare?${query}` : null)
  const series = lines(selected, info.drivers, true)

  if (!info.drivers.length) return <Empty>No drivers for this session.</Empty>

  return (
    <div className="grid gap-4">
      <fieldset className="rounded border border-zinc-800 p-3">
        <legend className="px-1 font-semibold">Drivers (2 to 4)</legend>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 md:grid-cols-4 lg:grid-cols-5">
          {info.teams.map((t) => (
            <div key={t.name}>
              <div className="mb-1 text-xs text-zinc-400"><TeamName name={t.name} color={t.color} /></div>
              {info.drivers.filter((d) => d.team === t.name).map((d) => {
                const on = selected.includes(d.code)
                return (
                  <label key={d.code} className="flex items-center gap-2 has-disabled:opacity-40">
                    <input type="checkbox" className="accent-red-600" checked={on} disabled={!on && selected.length >= 4}
                      onChange={() => setSelected(on ? selected.filter((c) => c !== d.code) : [...selected, d.code])} />
                    {d.code} <span className="truncate text-zinc-400">{d.name}</span>
                  </label>
                )
              })}
            </div>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-end gap-3">
        <Select label="Lap" value={lap ?? ''} onChange={(v) => setLap(Number(v))} disabled={!numbers.length}
          options={numbers.map((n) => ({ value: n, label: String(n) }))} />
        <ul aria-label="Selected drivers" className="flex flex-wrap gap-2">
          {series.map((s) => (
            <li key={s.code} className="rounded-full border-2 px-3 py-0.5" style={{ borderColor: s.color, borderStyle: s.dash === 'solid' ? 'solid' : 'dashed' }}>
              {s.code}
            </li>
          ))}
        </ul>
      </div>

      {selected.length < 2 ? <Empty>Select at least two drivers to compare.</Empty> : (
        <>
          {laps.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <LapTimeChart laps={laps} series={series} />
              <PositionChart laps={laps} series={series} />
            </div>
          ) : <Empty>No lap data for this session.</Empty>}
          <Load state={compare}>
            {(c) => (
              <>
                <Table title="Best, average and sector times"
                  head={['Driver', 'Team', 'Best lap', 'Avg lap', 'Best S1', 'Best S2', 'Best S3']}
                  rows={c.drivers.map((d) => [d.code, <TeamName name={d.team} color={d.team_color} />,
                    ...[d.best_lap, d.avg_lap, d.best_s1, d.best_s2, d.best_s3].map(formatTime)])} />
                <StintChart drivers={c.drivers} />
                {c.unavailable.length > 0 && (
                  <ul aria-label="Unavailable telemetry" className="rounded border border-amber-800 p-3 text-amber-200">
                    {c.unavailable.map((u) => <li key={u.code}>{u.code}: {u.reason}</li>)}
                  </ul>
                )}
                {c.telemetry.length ? <TelemetryCharts traces={c.telemetry} series={series} />
                  : <Empty>No telemetry for this lap.</Empty>}
              </>
            )}
          </Load>
        </>
      )}
    </div>
  )
}

function StintChart({ drivers }: { drivers: Compare['drivers'] }) {
  const data: Data[] = drivers.flatMap((d) => d.stints.map((s): Data => ({
    type: 'bar', orientation: 'h', y: [d.code], x: [s.end_lap - s.start_lap + 1], base: [s.start_lap - 1], showlegend: false,
    marker: { color: COMPOUNDS[s.compound ?? ''] ?? '#71717a', line: { color: '#09090b', width: 2 } },
    text: [s.compound ?? '—'], textposition: 'inside',
    hovertemplate: `${d.code} stint ${s.stint}: ${s.compound ?? '—'}, laps ${s.start_lap}-${s.end_lap}<extra></extra>`,
  })))
  return <Chart title="Tyre stints" data={data} layout={{ barmode: 'overlay', xaxis: { title: { text: 'Lap' } }, yaxis: { autorange: 'reversed' } }} />
}
