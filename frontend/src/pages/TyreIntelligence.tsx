import { useState } from 'react'
import type { Data } from 'plotly.js-dist-min'
import { useFetch } from '../services/api'
import { DASH, formatTime, orDash } from '../services/format'
import type { ModelInfo, TyreAnalysis, TyreComparison, TyrePredictions, TyreStint } from '../types/api'
import Chart from '../components/Chart'
import { COMPOUNDS } from '../components/charts'
import StrategyChart from '../components/StrategyChart'
import { Card, Empty, Facts, Load, Notice, Select, Table, TeamName, Tyre } from '../components/ui'

const DRY = ['SOFT', 'MEDIUM', 'HARD']
// Fixed palette: team colours would make teammates indistinguishable.
const DRIVER_COLORS = ['#38bdf8', '#f97316', '#a3e635', '#e879f9']

const colour = (c: string | null) => COMPOUNDS[c ?? ''] ?? '#71717a'
const num = (v: number | null | undefined, unit = '') => (v == null ? DASH : `${v.toFixed(3)}${unit}`)
const range = (a: number | null, b: number | null) => `${orDash(a)}-${orDash(b)}`
const clean = (s: TyreStint) => s.laps.filter((l) => l.excluded == null)
const axes = (x: string, y: string) => ({ xaxis: { title: { text: x } }, yaxis: { title: { text: y } } })
// Legend on top: under the plot it collides with the axis title once it wraps.
const PENALTY_AXES = {
  legend: { orientation: 'h' as const, y: 1.02, yanchor: 'bottom' as const },
  xaxis: { title: { text: 'Tyre Age (Laps)' } },
  yaxis: { title: { text: 'Estimated Lap-Time Penalty (Seconds)', font: { size: 9 } } },
}

const Warning = ({ text }: { text: string }) => <Notice>{text}</Notice>

export default function TyreIntelligence({ base }: { base: string }) {
  const analysis = useFetch<TyreAnalysis>(`${base}/tyre-analysis`)
  return <Load state={analysis}>{(a) => <Tyres base={base} data={a} />}</Load>
}

function Tyres({ base, data }: { base: string; data: TyreAnalysis }) {
  const { model, meta, stints, curves } = data
  const codes = [...new Set(stints.map((s) => s.driver))]
  const [driverChoice, setDriver] = useState<string>()
  const [stintChoice, setStint] = useState<number>()
  const [compound, setCompound] = useState('All')
  const driver = driverChoice ?? codes[0]
  const own = stints.filter((s) => s.driver === driver)
  const stint = own.find((s) => s.stint === stintChoice) ?? own[0]

  if (!stint) return <Empty>{meta.message ?? 'No tyre stint data for this session.'}</Empty>

  const shown = (c: string | null) => compound === 'All' || c === compound
  const curveData: Data[] = [
    ...curves.filter((c) => shown(c.compound)).map((c): Data => ({
      name: `Predicted ${c.compound}`, type: 'scatter', mode: 'lines', x: c.age, y: c.penalty, line: { color: colour(c.compound) },
      hovertemplate: 'Age %{x}: %{y:.3f} s',
    })),
    ...own.filter((s) => shown(s.compound)).map((s): Data => ({
      name: `Observed ${driver} stint ${s.stint}`, type: 'scatter', mode: 'markers', marker: { color: colour(s.compound) },
      x: clean(s).map((l) => l.tyre_age), y: clean(s).map((l) => l.observed_penalty), hovertemplate: 'Age %{x}: %{y:.3f} s',
    })),
  ]
  const laps = clean(stint)
  const lapData: Data[] = [
    {
      name: 'Observed', type: 'scatter', mode: 'markers', marker: { color: colour(stint.compound) },
      x: laps.map((l) => l.lap), y: laps.map((l) => l.time), text: laps.map((l) => formatTime(l.time)), hovertemplate: 'Lap %{x}: %{text}',
    },
    ...(model.available && stint.supported ? [{
      name: 'Predicted', type: 'scatter', mode: 'lines', line: { color: '#38bdf8' },
      x: laps.map((l) => l.lap), y: laps.map((l) => l.predicted_time), text: laps.map((l) => formatTime(l.predicted_time)), hovertemplate: 'Lap %{x}: %{text}',
    } satisfies Data] : []),
  ]

  return (
    <div className="grid gap-4">
      <p className="max-w-3xl text-zinc-400">
        Degradation figures are model estimates of the effect of tyre age on pace, not measured tyre wear. Negative values are shown as they are. Observed penalty is measured from each stint's first
        clean laps and the predicted curve from tyre age 1, so the two can be offset.
      </p>
      {meta.message && <Warning text={meta.message} />}
      {model.available && model.forecast_mae != null && model.forecast_reference_mae != null && model.forecast_mae >= model.forecast_reference_mae && (
        <Warning text={`Low confidence: on unseen races this model's 1-10 lap forecast error (${model.forecast_mae.toFixed(2)} s) is no better than using no tyre model (${model.forecast_reference_mae.toFixed(2)} s). Treat tyre estimates as indicative only.`} />
      )}
      {!model.available && <Warning text={`Model not trained: ${model.message ?? 'no estimates or predictions are available.'} Observed data is still shown.`} />}

      <div className="flex flex-wrap items-end gap-3">
        <Select label="Tyre driver" value={driver} onChange={(v) => { setDriver(v); setStint(undefined) }}
          options={codes.map((c) => ({ value: c, label: c }))} />
        <Select label="Stint" value={stint.stint} onChange={(v) => setStint(Number(v))}
          options={own.map((s) => ({ value: s.stint, label: `${s.stint} (${s.compound ?? DASH}, laps ${s.start_lap}-${s.end_lap})` }))} />
        <Select label="Compound" value={compound} onChange={setCompound}
          options={['All', ...DRY].map((c) => ({ value: c, label: c }))} />
      </div>

      <Facts cols={4}>
        <Card label="Driver" value={driver} />
        <Card label="Constructor" value={<TeamName name={stint.team} color={stint.team_color} />} />
        <Card label="Compound" value={<Tyre compound={stint.compound} />} />
        <Card label="Tyre stint" value={stint.stint} />
        <Card label="Current tyre age" value={stint.end_age == null ? DASH : `${stint.end_age} laps`} />
        <Card label="Est. degradation rate" value={num(stint.est_rate, ' s per lap of tyre age')} />
        <Card label="Est. cumulative pace penalty" value={num(stint.est_penalty, ' s')} />
        <Card label="Model quality" value={<Quality model={model} />} />
      </Facts>
      {model.available && meta.in_training && <Warning text="The model was trained on this event, so its fit here overstates accuracy on unseen races." />}
      {!stint.supported && <Warning text="Insufficient data: this stint does not support estimates or predictions (wet tyres, too few clean laps, or unsupported compound)." />}

      <StrategyChart title={`${driver} race strategy`} totalLaps={Math.max(...stints.map((s) => s.end_lap))}
        rows={[{ code: driver, stints: own.map((s) => ({ stint: s.stint, compound: s.compound, start: s.start_lap, end: s.end_lap })) }]}
        selected={{ code: driver, stint: stint.stint }} onPick={(_, n) => setStint(n)} />

      <Chart title="Degradation curves" data={curveData} layout={PENALTY_AXES} />

      <Table title={`${driver} stints`}
        head={['Stint', 'Compound', 'Laps', 'Tyre age', 'Valid laps', 'Avg lap', 'Best lap', 'Observed slope (s/lap)', 'Est. rate (s/lap)', 'Est. penalty (s)']}
        rows={own.map((s) => [s.stint, <Tyre compound={s.compound} />, range(s.start_lap, s.end_lap), range(s.start_age, s.end_age), s.valid_laps,
          formatTime(s.avg_lap), formatTime(s.best_lap), num(s.observed_slope), num(s.est_rate), num(s.est_penalty)])} />
      <Chart title="Stint lap times: observed vs predicted" data={lapData} layout={axes('Lap', 'Lap time (s)')} />

      {!model.available ? <Empty>Future lap predictions need a trained model.</Empty>
        : !stint.supported ? <Empty>Insufficient data to predict future laps for this stint.</Empty>
        : <Forecast url={`${base}/tyre-predictions?driver=${driver}&stint=${stint.stint}`}
            startLaps={clean(stint).slice(2).map((l) => l.lap)} />}

      <Comparison base={base} codes={codes} />
    </div>
  )
}

function Quality({ model }: { model: ModelInfo }) {
  if (!model.available) return <>Not trained</>
  return (
    <>
      {orDash(model.model_type)}
      <div className="text-xs font-normal text-zinc-400">
        1-10 lap forecast MAE {num(model.forecast_mae, ' s')}. Whole stint: Test MAE {num(model.test_mae, ' s')}, RMSE {num(model.test_rmse, ' s')}, R2 {num(model.test_r2)}
      </div>
    </>
  )
}

// startLaps: clean laps with the three anchor laps behind them.
function Forecast({ url, startLaps }: { url: string; startLaps: number[] }) {
  const [horizon, setHorizon] = useState('5')
  // The start lap belongs to one stint; the horizon carries over.
  const [pick, setPick] = useState({ url: '', lap: '' })
  const from = pick.url === url ? pick.lap : ''
  const setFrom = (lap: string) => setPick({ url, lap })
  const state = useFetch<TyrePredictions>(`${url}&horizon=${horizon}${from && `&from_lap=${from}`}`)
  return (
    <div className="grid gap-3">
      <div className="flex gap-3">
        <Select label="From lap" value={from} onChange={setFrom}
          options={[{ value: '', label: 'Latest' }, ...startLaps.map((n) => ({ value: String(n), label: String(n) }))]} />
        <Select label="Horizon" value={horizon} onChange={setHorizon}
          options={['5', '10'].map((h) => ({ value: h, label: `${h} laps` }))} />
      </div>
      <Load state={state}>{(f) => <ForecastResult forecast={f} />}</Load>
    </div>
  )
}

function ForecastResult({ forecast: f }: { forecast: TyrePredictions }) {
  const p = f.predictions
  const band = p.filter((x) => x.lower != null && x.upper != null)
  const actual = p.filter((x) => x.actual_time != null)
  const data: Data[] = [
    ...(band.length ? [
      { name: 'Upper bound', type: 'scatter', mode: 'lines', line: { width: 0 }, showlegend: false, x: band.map((x) => x.lap), y: band.map((x) => x.upper) },
      { name: 'Uncertainty band', type: 'scatter', mode: 'lines', line: { width: 0 }, fill: 'tonexty', fillcolor: 'rgba(56,189,248,0.2)', x: band.map((x) => x.lap), y: band.map((x) => x.lower) },
    ] satisfies Data[] : []),
    {
      name: 'Predicted', type: 'scatter', mode: 'lines+markers', line: { color: '#38bdf8' },
      marker: { symbol: p.map((x) => (x.extrapolated ? 'diamond-open' : 'circle')), size: 9 },
      x: p.map((x) => x.lap), y: p.map((x) => x.predicted_time),
      text: p.map((x) => `${formatTime(x.predicted_time)}${x.extrapolated ? ' (extrapolated)' : ''}`), hovertemplate: 'Lap %{x}: %{text}',
    },
    ...(actual.length ? [{
      name: 'Observed', type: 'scatter', mode: 'markers', marker: { color: '#e4e4e7' },
      x: actual.map((x) => x.lap), y: actual.map((x) => x.actual_time), text: actual.map((x) => formatTime(x.actual_time)), hovertemplate: 'Lap %{x}: %{text}',
    } satisfies Data] : []),
  ]
  return (
    <>
      <p className="text-sm text-zinc-400">
        From lap {f.from_lap} (tyre age {f.current_age}): estimated rate {num(f.rate, ' s per lap of tyre age')}, cumulative penalty {num(f.cumulative_penalty, ' s')}.
        Lap time also includes a fuel and track trend, so it can fall while the tyre penalty rises.
      </p>
      {f.warnings.length > 0 && (
        <ul aria-label="Prediction warnings" className="rounded border border-amber-800 p-3 text-amber-200">
          {f.warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
      <Chart title="Future lap predictions" data={data} layout={axes('Lap', 'Lap time (s)')} />
      <Table title="Predicted laps" head={['Lap', 'Tyre age', 'Predicted', 'Range', 'Actual', 'Penalty (s)', 'Note']}
        rows={p.map((x) => [x.lap, x.tyre_age, formatTime(x.predicted_time),
          x.lower != null && x.upper != null ? `${formatTime(x.lower)} to ${formatTime(x.upper)}` : DASH,
          formatTime(x.actual_time), num(x.penalty), x.extrapolated ? 'Extrapolated' : ''])} />
    </>
  )
}

function Comparison({ base, codes }: { base: string; codes: string[] }) {
  const [selected, setSelected] = useState<string[]>([])
  const state = useFetch<TyreComparison>(selected.length >= 2 ? `${base}/tyre-comparison?drivers=${selected.join(',')}` : null)
  return (
    <>
      <fieldset className="rounded border border-zinc-800 p-3">
        <legend className="px-1 font-semibold">Compare tyre stints (2 to 4 drivers)</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {codes.map((c) => {
            const on = selected.includes(c)
            return (
              <label key={c} className="flex min-h-10 items-center gap-2 rounded-md px-1.5 py-1 transition-colors md:min-h-0 duration-150 hover:bg-zinc-800/60 has-disabled:opacity-40">
                <input type="checkbox" className="accent-red-600" checked={on} disabled={!on && selected.length >= 4}
                  onChange={() => setSelected(on ? selected.filter((x) => x !== c) : [...selected, c])} />
                {c}
              </label>
            )
          })}
        </div>
      </fieldset>
      {selected.length < 2 ? <Empty>Select at least two drivers to compare tyre stints.</Empty>
        : <Load state={state}>{(c) => <ComparisonResult result={c} selected={selected} />}</Load>}
    </>
  )
}

function ComparisonResult({ result, selected }: { result: TyreComparison; selected: string[] }) {
  const { drivers, unavailable, model } = result
  // Without a model there is no trend correction, so no penalty exists: plot observed lap times instead.
  const data: Data[] = drivers.flatMap((d) => d.stints.flatMap((s) => {
    const color = DRIVER_COLORS[selected.indexOf(d.code)]
    const laps = clean(s)
    const x = laps.map((l) => l.tyre_age)
    const observed: Data = {
      name: `Observed ${d.code} stint ${s.stint}`, type: 'scatter', mode: 'markers', marker: { color },
      x, y: laps.map((l) => (model.available ? l.observed_penalty : l.time)),
    }
    return model.available && s.supported
      ? [observed, { name: `Predicted ${d.code} stint ${s.stint}`, type: 'scatter', mode: 'lines', line: { color }, x, y: laps.map((l) => l.predicted_penalty) } satisfies Data]
      : [observed]
  }))
  return (
    <>
      {unavailable.length > 0 && (
        <ul aria-label="Unavailable drivers" className="rounded border border-amber-800 p-3 text-amber-200">
          {unavailable.map((u) => <li key={u.code}>{u.code}: {u.reason}</li>)}
        </ul>
      )}
      <Table title="Compared stints"
        head={['Driver', 'Constructor', 'Stint', 'Compound', 'Laps', 'Tyre age', 'Valid laps', 'Avg lap', 'Observed slope (s/lap)', 'Est. rate (s/lap)', 'Est. penalty (s)']}
        rows={drivers.flatMap((d) => d.stints.map((s) => [d.code, <TeamName name={d.team} color={d.team_color} />, s.stint, <Tyre compound={s.compound} />,
          range(s.start_lap, s.end_lap), range(s.start_age, s.end_age), s.valid_laps, formatTime(s.avg_lap), num(s.observed_slope), num(s.est_rate), num(s.est_penalty)]))} />
      <Chart title="Driver stint comparison" data={data}
        layout={model.available ? PENALTY_AXES : axes('Tyre Age (Laps)', 'Observed lap time (s)')} />
    </>
  )
}
