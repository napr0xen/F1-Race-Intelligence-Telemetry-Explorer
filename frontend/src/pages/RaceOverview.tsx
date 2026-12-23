import { useState, type ReactNode } from 'react'
import { useFetch, type Fetched } from '../services/api'
import { formatTime, mean, orDash } from '../services/format'
import type { Drivers, Laps, Overview } from '../types/api'
import { Card, Facts, Load, Table, TeamName } from '../components/ui'
import { LapTimeChart, PaceChart, lines } from '../components/charts'
import StrategyChart, { type StrategyRow } from '../components/StrategyChart'

const GREY = '#a1a1aa'

/** Positions gained or lost between the grid and the flag; nothing for pit-lane starts. */
function Change({ grid, position }: { grid: number | null; position: number | null }) {
  if (!grid || !position) return <>—</>
  const gain = grid - position
  if (gain === 0) return <span className="text-zinc-500">0</span>
  return (
    <span className={`inline-flex items-center gap-1 ${gain > 0 ? 'text-[#4cc38a]' : 'text-[#e5484d]'}`}>
      <svg aria-hidden viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={gain > 0 ? 'm3 10 5-5 5 5' : 'm3 6 5 5 5-5'} />
      </svg>
      {Math.abs(gain)}
    </span>
  )
}

function strategy(order: Drivers['drivers'], laps: Laps['laps']): StrategyRow[] {
  return order.map((d) => {
    const byStint = new Map<number, { compound: string | null; start: number; end: number }>()
    for (const l of laps) {
      if (l.driver !== d.code || l.stint == null) continue
      const s = byStint.get(l.stint)
      if (s) { s.start = Math.min(s.start, l.lap); s.end = Math.max(s.end, l.lap); s.compound ??= l.compound }
      else byStint.set(l.stint, { compound: l.compound, start: l.lap, end: l.lap })
    }
    return { code: d.code, stints: [...byStint].sort(([a], [b]) => a - b).map(([stint, s]) => ({ stint, ...s })) }
  }).filter((r) => r.stints.length > 0)
}

/** Waits for both fetches; the classification above never depends on them. */
function Both({ drivers, laps, children }: {
  drivers: Fetched<Drivers>; laps: Fetched<Laps>; children: (drivers: Drivers['drivers'], laps: Laps['laps']) => ReactNode
}) {
  return <Load state={drivers}>{(d) => <Load state={laps}>{(l) => children(d.drivers, l.laps)}</Load>}</Load>
}

export default function RaceOverview({ base, overview }: { base: string; overview: Fetched<Overview> }) {
  const drivers = useFetch<Drivers>(`${base}/drivers`)
  const laps = useFetch<Laps>(`${base}/laps`)
  const [picked, setPicked] = useState<string[]>()
  const [hovered, setHovered] = useState<string | null>(null)

  return (
    <Load state={overview}>
      {({ event, classification }) => {
        const fastest = event.fastest_lap
        const winner = classification.find((r) => r.driver === event.winner)
        return (
          <div className="grid gap-5">
            <Facts cols={4}>
              <Card label="Winner" value={winner?.name ?? orDash(event.winner)} note={winner?.team} />
              <Card label="Fastest lap"
                value={fastest ? <span className="text-fastest">{formatTime(fastest.time)}</span> : orDash(null)}
                note={fastest ? `${fastest.driver} · lap ${fastest.lap}` : undefined} />
              <Card label="Distance" value={event.total_laps == null ? orDash(null) : `${event.total_laps} laps`} />
              <Card label="Classified" value={event.classified_drivers} note={`of ${classification.length} entries`} />
            </Facts>

            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
              <div className="grid gap-2">
                <Table
                  title="Classification" scroll={false}
                  head={['Pos', 'Driver', 'Constructor', 'Grid', 'Change', 'Status', 'Points', 'Best lap']}
                  onRowHover={(i) => setHovered(i == null ? null : classification[i].driver)}
                  rows={classification.map((r) => [
                    r.position ?? orDash(r.classified_position),
                    <><b className="font-medium">{r.driver}</b> <span className="text-zinc-400">{r.name}</span></>,
                    <TeamName name={r.team} color={r.team_color} />,
                    orDash(r.grid), <Change grid={r.grid} position={r.position} />, orDash(r.status), orDash(r.points),
                    fastest && r.driver === fastest.driver && r.best_lap === fastest.time
                      ? <span className="text-fastest">{formatTime(r.best_lap)}</span> : formatTime(r.best_lap),
                  ])}
                />
                {fastest && <p className="px-1 text-xs text-zinc-500">Purple marks the fastest lap of the session.</p>}
              </div>
              <Both drivers={drivers} laps={laps}>
                {(list, all) => {
                  const order = [...list].sort((a, b) => (a.position ?? 99) - (b.position ?? 99))
                  const selected = picked ?? order.slice(0, 5).map((d) => d.code)
                  const teams = [...new Set(order.map((d) => d.team))]
                  return (
                    <div className="grid gap-5">
                      <div className="grid gap-3">
                        <div role="group" aria-label="Drivers in lap-time chart" className="flex flex-wrap gap-1.5">
                          {order.map((d) => {
                            const on = selected.includes(d.code)
                            return (
                              <button key={d.code} type="button" aria-pressed={on}
                                onMouseEnter={() => setHovered(d.code)} onMouseLeave={() => setHovered(null)}
                                onClick={() => setPicked(on ? selected.filter((c) => c !== d.code) : [...selected, d.code])}
                                className={`inline-flex h-10 items-center gap-1.5 rounded-md border px-3 text-xs md:h-7 md:px-2 transition-colors duration-150 ${on ? 'border-zinc-600 bg-zinc-800 text-zinc-100' : 'border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'}`}>
                                <span aria-hidden className="size-1.5 rounded-[1px]" style={{ background: d.team_color ?? GREY }} />
                                {d.code}
                              </button>
                            )
                          })}
                        </div>
                        <LapTimeChart laps={all} series={lines(hovered && !selected.includes(hovered) ? [...selected, hovered] : selected, list)} height={360} highlight={hovered} />
                      </div>
                      <PaceChart title="Constructor average pace" labels={teams} series={[{
                        name: 'Average valid lap', symbol: 'square',
                        values: teams.map((t) => mean(all.filter((l) => l.team === t && l.valid).map((l) => l.time))),
                        color: teams.map((t) => order.find((d) => d.team === t)?.team_color ?? GREY),
                      }]} />
                    </div>
                  )
                }}
              </Both>
            </div>
            <Both drivers={drivers} laps={laps}>
              {(list, all) => {
                const rows = strategy([...list].sort((a, b) => (a.position ?? 99) - (b.position ?? 99)), all)
                return rows.length ? <StrategyChart title="Tyre strategy" rows={rows} totalLaps={event.total_laps} hovered={hovered} onHover={setHovered} /> : null
              }}
            </Both>
            <Both drivers={drivers} laps={laps}>
              {(list) => {
                const order = [...list].sort((a, b) => (a.position ?? 99) - (b.position ?? 99))
                return (
                  <PaceChart title="Driver best and average lap" labels={order.map((d) => d.code)} series={[
                    { name: 'Best', values: order.map((d) => d.best_lap), color: order.map((d) => d.team_color ?? GREY), symbol: 'circle' },
                    { name: 'Average (valid laps)', values: order.map((d) => d.avg_lap), color: order.map((d) => d.team_color ?? GREY), symbol: 'diamond-open' },
                  ]} />
                )
              }}
            </Both>
          </div>
        )
      }}
    </Load>
  )
}
