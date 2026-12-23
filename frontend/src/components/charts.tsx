import type { Data, Layout } from 'plotly.js-dist-min'
import type { Lap, Telemetry } from '../types/api'
import { formatTime } from '../services/format'
import Chart from './Chart'

export interface Line { code: string; color: string; dash: 'solid' | 'dash' | 'dot' | 'dashdot' }

const DASHES: Line['dash'][] = ['solid', 'dash', 'dot', 'dashdot']

/** Team colours; dash separates teammates, or every driver when `perDriver`. */
export function lines(codes: string[], drivers: { code: string; team: string; team_color: string | null }[], perDriver = false): Line[] {
  return codes.map((code, i) => {
    const d = drivers.find((x) => x.code === code)
    const mate = drivers.filter((x) => x.team === d?.team).findIndex((x) => x.code === code)
    return { code, color: d?.team_color ?? '#a1a1aa', dash: DASHES[(perDriver ? i : Math.max(mate, 0)) % DASHES.length] }
  })
}

export const COMPOUNDS: Record<string, string> = { SOFT: '#ef4444', MEDIUM: '#facc15', HARD: '#e4e4e7', INTERMEDIATE: '#22c55e', WET: '#3b82f6' }

const lapAxis: Partial<Layout> = { xaxis: { title: { text: 'Lap' } } }

export function LapTimeChart({ laps, series, height, highlight }: { laps: Lap[]; series: Line[]; height?: number; highlight?: string | null }) {
  const data: Data[] = series.map((s) => {
    const own = laps.filter((l) => l.driver === s.code)
    return {
      name: s.code, type: 'scatter', mode: 'lines', line: { color: s.color, dash: s.dash, width: highlight === s.code ? 3 : 2 },
      opacity: highlight && highlight !== s.code ? 0.2 : 1,
      x: own.map((l) => l.lap), y: own.map((l) => l.time), text: own.map((l) => formatTime(l.time)),
      hovertemplate: 'Lap %{x}: %{text}',
    }
  })
  return <Chart title="Lap-time progression" data={data} layout={{ ...lapAxis, ...(height ? { height } : {}), yaxis: { title: { text: 'Lap time (s)' } } }} />
}

export function PositionChart({ laps, series }: { laps: Lap[]; series: Line[] }) {
  const data: Data[] = series.map((s) => {
    const own = laps.filter((l) => l.driver === s.code)
    return {
      name: s.code, type: 'scatter', mode: 'lines', line: { color: s.color, dash: s.dash },
      x: own.map((l) => l.lap), y: own.map((l) => l.position),
    }
  })
  return <Chart title="Position progression" data={data} layout={{ ...lapAxis, yaxis: { title: { text: 'Position' }, autorange: 'reversed', dtick: 1 } }} />
}

/** Dot plot of times; bars from zero would hide the differences. */
export function PaceChart({ title, labels, series }: {
  title: string; labels: string[]; series: { name: string; values: (number | null)[]; color: string | string[]; symbol: 'circle' | 'diamond-open' | 'square' }[]
}) {
  const data: Data[] = series.map((s) => ({
    name: s.name, type: 'scatter', mode: 'markers', x: labels, y: s.values,
    marker: { color: s.color, symbol: s.symbol, size: 10 },
    text: s.values.map(formatTime), hovertemplate: '%{x}: %{text}',
  }))
  return <Chart title={title} data={data} layout={{ yaxis: { title: { text: 'Time (s)' } } }} />
}

const CHANNELS = [['speed', 'Speed', 'km/h'], ['throttle', 'Throttle', '%'], ['brake', 'Brake', 'on/off'], ['gear', 'Gear', 'gear']] as const

export function TelemetryCharts({ traces, series }: { traces: Telemetry[]; series: Line[] }) {
  return (
    <div className="grid gap-3">
      {CHANNELS.map(([key, title, unit]) => (
        <Chart
          key={key}
          title={title}
          data={traces.map((t): Data => {
            const s = series.find((x) => x.code === t.driver)
            return {
              name: t.driver, type: 'scatter', mode: 'lines', x: t.samples.distance, y: t.samples[key],
              line: { color: s?.color, dash: s?.dash, width: 1.5, shape: key === 'brake' || key === 'gear' ? 'hv' : 'linear' },
            }
          })}
          layout={{ hovermode: 'x unified', showlegend: true, xaxis: { title: { text: 'Distance (m)' } }, yaxis: { title: { text: unit } } }}
        />
      ))}
    </div>
  )
}
