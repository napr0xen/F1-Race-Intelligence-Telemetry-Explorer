import { useState } from 'react'
import { useFetch, type Fetched } from '../services/api'
import { formatTime, mean, orDash } from '../services/format'
import type { Drivers, Laps, Overview } from '../types/api'
import { Card, Load, Table, TeamName } from '../components/ui'
import { LapTimeChart, PaceChart, lines } from '../components/charts'

export default function RaceOverview({ base, overview }: { base: string; overview: Fetched<Overview> }) {
  const drivers = useFetch<Drivers>(`${base}/drivers`)
  const laps = useFetch<Laps>(`${base}/laps`)
  const [picked, setPicked] = useState<string[]>()

  return (
    <Load state={overview}>
      {({ event, classification }) => (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Card label="Grand Prix" value={event.name} />
            <Card label="Circuit" value={orDash(event.circuit)} />
            <Card label="Date" value={orDash(event.date)} />
            <Card label="Total laps" value={orDash(event.total_laps)} />
            <Card label="Winner" value={orDash(event.winner)} />
            <Card label="Fastest lap" value={event.fastest_lap
              ? `${event.fastest_lap.driver} ${formatTime(event.fastest_lap.time)} (lap ${event.fastest_lap.lap})`
              : orDash(null)} />
            <Card label="Classified drivers" value={event.classified_drivers} />
          </div>
          <Table
            title="Classification"
            head={['Pos', 'Driver', 'Constructor', 'Grid', 'Status', 'Points', 'Best lap']}
            rows={classification.map((r) => [
              r.position ?? orDash(r.classified_position),
              <><b>{r.driver}</b> <span className="text-zinc-400">{r.name}</span></>,
              <TeamName name={r.team} color={r.team_color} />,
              orDash(r.grid), orDash(r.status), orDash(r.points), formatTime(r.best_lap),
            ])}
          />
          <Load state={drivers}>
            {({ drivers: list }) => {
              const order = [...list].sort((a, b) => (a.position ?? 99) - (b.position ?? 99))
              const selected = picked ?? order.slice(0, 5).map((d) => d.code)
              return (
                <Load state={laps}>
                  {({ laps: all }) => {
                    const teams = [...new Set(order.map((d) => d.team))]
                    return (
                      <>
                        <div role="group" aria-label="Drivers in lap-time chart" className="flex flex-wrap gap-1">
                          {order.map((d) => {
                            const on = selected.includes(d.code)
                            return (
                              <button key={d.code} type="button" aria-pressed={on}
                                onClick={() => setPicked(on ? selected.filter((c) => c !== d.code) : [...selected, d.code])}
                                className={`rounded border px-2 py-0.5 ${on ? 'border-red-600 bg-red-950/60' : 'border-zinc-800 text-zinc-400'}`}>
                                {d.code}
                              </button>
                            )
                          })}
                        </div>
                        <LapTimeChart laps={all} series={lines(selected, list)} />
                        <div className="grid gap-4 lg:grid-cols-2">
                          <PaceChart title="Driver best and average lap" labels={order.map((d) => d.code)} series={[
                            { name: 'Best', values: order.map((d) => d.best_lap), color: order.map((d) => d.team_color ?? '#a1a1aa'), symbol: 'circle' },
                            { name: 'Average (valid laps)', values: order.map((d) => d.avg_lap), color: order.map((d) => d.team_color ?? '#a1a1aa'), symbol: 'diamond-open' },
                          ]} />
                          <PaceChart title="Constructor average pace" labels={teams} series={[{
                            name: 'Average valid lap', symbol: 'square',
                            values: teams.map((t) => mean(all.filter((l) => l.team === t && l.valid).map((l) => l.time))),
                            color: teams.map((t) => order.find((d) => d.team === t)?.team_color ?? '#a1a1aa'),
                          }]} />
                        </div>
                      </>
                    )
                  }}
                </Load>
              )
            }}
          </Load>
        </div>
      )}
    </Load>
  )
}
