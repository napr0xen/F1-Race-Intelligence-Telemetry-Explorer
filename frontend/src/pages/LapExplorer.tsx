import { useState } from 'react'
import { useFetch } from '../services/api'
import { formatTime, orDash } from '../services/format'
import type { Driver, Drivers, Lap, Laps, Telemetry } from '../types/api'
import { Card, Empty, Facts, Load, Select, Table, TeamName, Tyre } from '../components/ui'
import { LapTimeChart, TelemetryCharts, lines } from '../components/charts'

const LAP_HEAD = ['Lap', 'Time', 'S1', 'S2', 'S3', 'Compound', 'Tyre life', 'Stint', 'Pit']
const pit = (l: Lap) => [l.pit_in && 'In', l.pit_out && 'Out'].filter(Boolean).join(' / ') || orDash(null)

export default function LapExplorer({ base }: { base: string }) {
  const drivers = useFetch<Drivers>(`${base}/drivers`)
  const laps = useFetch<Laps>(`${base}/laps`)
  return (
    <Load state={drivers}>
      {(d) => <Load state={laps}>{(l) => <Explorer base={base} info={d} laps={l.laps} />}</Load>}
    </Load>
  )
}

function Explorer({ base, info, laps }: { base: string; info: Drivers; laps: Lap[] }) {
  const [team, setTeam] = useState('')
  const [code, setCode] = useState('')
  const [lapChoice, setLap] = useState<number>()

  const inTeam = info.drivers.filter((d) => !team || d.team === team)
  const driver: Driver | undefined = inTeam.find((d) => d.code === code)
  const shown = driver ? [driver] : inTeam
  const numbers = [...new Set(laps.map((l) => l.lap))].sort((a, b) => a - b)
  const lap = lapChoice ?? numbers[0]
  const own = driver ? laps.filter((l) => l.driver === driver.code) : []
  const rows = laps
    .filter((l) => l.lap === lap && shown.some((d) => d.code === l.driver))
    .sort((a, b) => (a.position ?? 99) - (b.position ?? 99))
  // Default chart: the top five of the current filter, to stay readable.
  const charted = [...shown].sort((a, b) => (a.position ?? 99) - (b.position ?? 99)).slice(0, 5).map((d) => d.code)

  const hasTelemetry = info.meta.telemetry_available && !!driver && own.some((l) => l.lap === lap)
  const telemetry = useFetch<Telemetry>(hasTelemetry ? `${base}/telemetry?driver=${driver.code}&lap=${lap}` : null)

  if (!laps.length) return <Empty>No lap data for this session.</Empty>

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-3">
        <Select label="Team" value={team} onChange={(v) => { setTeam(v); setCode('') }}
          options={[{ value: '', label: 'All teams' }, ...info.teams.map((t) => ({ value: t.name, label: t.name }))]} />
        <Select label="Driver" value={driver?.code ?? ''} onChange={setCode}
          options={[{ value: '', label: 'All drivers' }, ...inTeam.map((d) => ({ value: d.code, label: `${d.code} ${d.name}` }))]} />
        <Select label="Lap" value={lap} onChange={(v) => setLap(Number(v))}
          options={numbers.map((n) => ({ value: n, label: String(n) }))} />
      </div>

      {driver && (
        <section aria-label="Driver summary" className="grid gap-3">
          <Facts cols={5}>
            <Card label="Driver" value={driver.name} />
            <Card label="Code" value={driver.code} />
            <Card label="Team" value={<TeamName name={driver.team} color={driver.team_color} />} />
            <Card label="Final position" value={orDash(driver.position)} />
            <Card label="Best lap / avg valid" value={`${formatTime(driver.best_lap)} / ${formatTime(driver.avg_lap)}`} />
          </Facts>
          <Table title={`${driver.code} lap by lap`} head={LAP_HEAD}
            rows={own.map((l) => [l.lap, formatTime(l.time), formatTime(l.s1), formatTime(l.s2), formatTime(l.s3),
              <Tyre compound={l.compound} />, orDash(l.tyre_life), orDash(l.stint), pit(l)])} />
        </section>
      )}

      <Table title={`All drivers, lap ${lap}`}
        head={['Driver', 'Team', 'Lap', 'Time', 'S1', 'S2', 'S3', 'Pos', 'Compound', 'Tyre life', 'Stint', 'Pit in']}
        rows={rows.map((l) => [l.driver, l.team, l.lap, formatTime(l.time), formatTime(l.s1), formatTime(l.s2), formatTime(l.s3),
          orDash(l.position), <Tyre compound={l.compound} />, orDash(l.tyre_life), orDash(l.stint), l.pit_in ? 'Yes' : 'No'])} />

      <LapTimeChart laps={laps} series={lines(charted, info.drivers)} />

      {!info.meta.telemetry_available ? <Empty>Telemetry is not available for this session.</Empty>
        : !driver ? <Empty>Select a driver to see telemetry.</Empty>
        : !hasTelemetry ? <Empty>{driver.code} has no lap {lap}.</Empty>
        : <Load state={telemetry}>{(t) => <TelemetryCharts traces={[t]} series={lines([driver.code], info.drivers)} />}</Load>}
    </div>
  )
}
