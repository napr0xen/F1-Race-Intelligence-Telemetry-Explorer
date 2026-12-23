import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useFetch } from './services/api'
import type { Event, Overview, Session } from './types/api'
import { Empty, ErrorBox, Notice, Select } from './components/ui'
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
  const tabButtons = useRef<(HTMLButtonElement | null)[]>([])
  const [bar, setBar] = useState({ left: 0, width: 0 })
  // The underline slides to the selected tab, and follows it when the window is resized.
  useLayoutEffect(() => {
    const place = () => {
      const el = tabButtons.current[TABS.indexOf(tab)]
      if (el) setBar({ left: el.offsetLeft, width: el.offsetWidth })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [tab])
  // Arrow keys move between tabs, as the ARIA tabs pattern expects.
  const onTabKey = (e: KeyboardEvent, i: number) => {
    const last = TABS.length - 1
    const next = { ArrowRight: i === last ? 0 : i + 1, ArrowLeft: i === 0 ? last : i - 1, Home: 0, End: last }[e.key]
    if (next === undefined) return
    e.preventDefault()
    setTab(TABS[next])
    tabButtons.current[next]?.focus()
  }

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
  const event = overview.data?.event
  const sessionName = codes.find((s) => s.code === code)?.name
  const where = [event?.circuit, event?.date, sessionName].filter(Boolean).join(' · ')

  return (
    <div className="mx-auto flex min-h-screen max-w-[1440px] flex-col px-4 md:px-8">
      <a href="#view" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded-md focus:bg-zinc-900 focus:px-3 focus:py-2">Skip to content</a>
      <header className="grid grid-cols-2 items-end gap-x-3 gap-y-3 border-b border-zinc-800 py-4 md:flex md:flex-wrap md:gap-y-2">
        <div className="col-span-2 flex items-center gap-2 text-lg font-semibold tracking-tight md:col-span-1 md:mr-auto">
          <svg aria-hidden viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="var(--color-accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 19h6c4 0 5-5 2-7-3-2-1-7 4-7h6" />
          </svg>
          <span>Apex<span className="text-accent">Lap</span></span>
        </div>
        <Select label="Season" value={year ?? ''} disabled={!seasons.data}
          onChange={(v) => { setYear(Number(v)); setRound(undefined); setCode(undefined) }}
          options={(seasons.data?.seasons ?? []).map((y) => ({ value: y, label: String(y) }))} />
        <Select label="Grand Prix" className="order-last col-span-2 md:order-none md:col-span-1" value={round ?? ''} disabled={!events.data}
          onChange={(v) => { setRound(Number(v)); setCode(undefined) }}
          options={list.map((e) => ({ value: e.round, label: `${e.round}. ${e.name}${e.cached ? ' (cached)' : ''}` }))} />
        <Select label="Session" value={code ?? ''} disabled={!sessions.data} onChange={setCode}
          options={codes.map((s) => ({ value: s.code, label: s.name }))} />
      </header>

      <div className="pt-6 pb-4">
        <h1 className="text-3xl leading-9 font-medium tracking-tight">{event?.name ?? DASH_TITLE}</h1>
        <p className="mt-1 text-zinc-400">
          {where || 'Choose a season, Grand Prix and session'}
          {events.data && <span className="text-zinc-500"> · {list.filter((e) => e.cached).length} of {list.length} events cached locally</span>}
        </p>
      </div>
      {message && <div className="mb-4"><Notice>{message}</Notice></div>}

      <div role="tablist" aria-label="Views" className="relative mb-5 flex gap-1 overflow-x-auto border-b border-zinc-800 [scrollbar-width:none]">
        {TABS.map((t, i) => (
          <button key={t} id={`tab-${i}`} ref={(el) => { tabButtons.current[i] = el }} type="button" role="tab"
            aria-selected={tab === t} aria-controls="view" tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)} onKeyDown={(e) => onTabKey(e, i)}
            className={`whitespace-nowrap px-3 py-3 font-medium transition-colors duration-150 md:py-2 ${tab === t ? 'text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}>
            {t}
          </button>
        ))}
        <span aria-hidden className="absolute bottom-0 left-0 h-0.5 bg-accent transition-[transform,width] duration-300 ease-(--ease-out-expo)"
          style={{ width: bar.width, transform: `translateX(${bar.left}px)` }} />
      </div>

      <main id="view" role="tabpanel" aria-labelledby={`tab-${TABS.indexOf(tab)}`} tabIndex={-1} key={tab} className="animate-enter flex-1 pb-12 outline-none">
        {error ? <ErrorBox message={error} />
          : !base ? (events.data && !list.length) || (sessions.data && !codes.length)
            ? <Empty>No sessions available.</Empty>
            : <Empty>Loading…</Empty>
          // Keyed by session so page-level selections reset with it.
          : tab === 'Race Overview' ? <RaceOverview key={base} base={base} overview={overview} />
          : tab === 'Lap Explorer' ? <LapExplorer key={base} base={base} />
          : tab === 'Driver Comparison' ? <DriverComparison key={base} base={base} />
          : <TyreIntelligence key={base} base={base} />}
      </main>
      <footer className="border-t border-zinc-800 py-4 text-xs text-zinc-500">
        Race data from FastF1. ApexLap is an unofficial project and is not affiliated with Formula 1.
      </footer>
    </div>
  )
}

const DASH_TITLE = 'ApexLap'
