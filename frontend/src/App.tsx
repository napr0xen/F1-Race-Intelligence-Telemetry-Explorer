import { useState } from 'react'
import { useFetch } from './services/api'
import type { Event, Overview, Session } from './types/api'
import { Empty, ErrorBox, Select } from './components/ui'
import RaceOverview from './pages/RaceOverview'
import LapExplorer from './pages/LapExplorer'
import DriverComparison from './pages/DriverComparison'
import TyreIntelligence from './pages/TyreIntelligence'

const TABS = ['Race Overview', 'Lap Explorer', 'Driver Comparison', 'Tyre Intelligence'] as const

export default function App() {
  const [yearChoice, setYear] = useState<number>()
  const [roundChoice, setRound] = useState<number>()
  const [codeChoice, setCode] = useState<string>()
  const [tab, setTab] = useState<(typeof TABS)[number]>(TABS[0])

  const seasons = useFetch<{ seasons: number[]; default?: number }>('/api/seasons')
  const year = yearChoice ?? seasons.data?.default ?? seasons.data?.seasons[0]
  const events = useFetch<{ events: Event[] }>(year ? `/api/seasons/${year}/events` : null)
  const list = [...(events.data?.events ?? [])].sort((a, b) => b.round - a.round)
  const round = roundChoice ?? (list.find((e) => e.cached) ?? list[0])?.round
  const sessions = useFetch<{ sessions: Session[] }>(year && round !== undefined ? `/api/events/${year}/${round}/sessions` : null)
  const codes = sessions.data?.sessions ?? []
  const code = codeChoice ?? (codes.find((s) => s.code === 'R') ?? codes[0])?.code
  const base = code && year && round !== undefined ? `/api/sessions/${year}/${round}/${code}` : null
  const overview = useFetch<Overview>(base && `${base}/overview`)

  const error = seasons.error ?? events.error ?? sessions.error
  const message = overview.data?.meta.message

  return (
    <div className="mx-auto max-w-7xl p-3 md:p-5">
      <header className="flex flex-wrap items-end gap-3 border-b-2 border-red-600 pb-3">
        <h1 className="mr-auto text-2xl font-black italic">Apex<span className="text-red-500">Lap</span></h1>
        <Select label="Season" value={year ?? ''} disabled={!seasons.data}
          onChange={(v) => { setYear(Number(v)); setRound(undefined); setCode(undefined) }}
          options={(seasons.data?.seasons ?? []).map((y) => ({ value: y, label: String(y) }))} />
        <Select label="Grand Prix" value={round ?? ''} disabled={!events.data}
          onChange={(v) => { setRound(Number(v)); setCode(undefined) }}
          options={list.map((e) => ({ value: e.round, label: `${e.round}. ${e.name}${e.cached ? ' (cached)' : ''}` }))} />
        <Select label="Session" value={code ?? ''} disabled={!sessions.data} onChange={setCode}
          options={codes.map((s) => ({ value: s.code, label: s.name }))} />
      </header>
      {events.data && <p className="mt-1 text-right text-xs text-zinc-500">{list.filter((e) => e.cached).length} of {list.length} events cached locally</p>}
      {message && <p role="status" className="mt-3 rounded border border-amber-700 bg-amber-950/40 p-3 text-amber-200">{message}</p>}

      <div role="tablist" aria-label="Views" className="my-3 flex gap-1 overflow-x-auto border-b border-zinc-800">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`whitespace-nowrap border-b-2 px-3 py-2 font-medium ${tab === t ? 'border-red-500 text-white' : 'border-transparent text-zinc-400'}`}>
            {t}
          </button>
        ))}
      </div>

      <main role="tabpanel" aria-label={tab}>
        {error ? <ErrorBox message={error} />
          : !base ? (events.data && !list.length) || (sessions.data && !codes.length)
            ? <Empty>No sessions available.</Empty>
            : <p role="status" className="p-4 text-zinc-400">Loading…</p>
          // Keyed by session so page-level selections reset with it.
          : tab === 'Race Overview' ? <RaceOverview key={base} base={base} overview={overview} />
          : tab === 'Lap Explorer' ? <LapExplorer key={base} base={base} />
          : tab === 'Driver Comparison' ? <DriverComparison key={base} base={base} />
          : <TyreIntelligence key={base} base={base} event={overview.data?.event.name} />}
      </main>
    </div>
  )
}
