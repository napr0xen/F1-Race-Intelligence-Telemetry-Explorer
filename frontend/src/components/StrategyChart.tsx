import { COMPOUNDS } from './charts'

export interface StintBar { stint: number; compound: string | null; start: number; end: number }
export interface StrategyRow { code: string; color?: string | null; stints: StintBar[] }

const LETTER: Record<string, string> = { SOFT: 'S', MEDIUM: 'M', HARD: 'H', INTERMEDIATE: 'I', WET: 'W' }

/** Tyre stints as bars along the race distance, one row per driver. Pass onPick to make stints selectable. */
export default function StrategyChart({ title, rows, totalLaps, hovered, onHover, selected, onPick }: {
  title: string; rows: StrategyRow[]; totalLaps?: number | null
  hovered?: string | null; onHover?: (code: string | null) => void
  selected?: { code: string; stint: number } | null; onPick?: (code: string, stint: number) => void
}) {
  const end = totalLaps ?? Math.max(1, ...rows.flatMap((r) => r.stints.map((s) => s.end)))
  const ticks = Array.from({ length: Math.floor(end / 10) }, (_, i) => (i + 1) * 10)
  const pct = (lap: number) => `${(lap / end) * 100}%`
  return (
    <figure className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
      <figcaption className="mb-3 flex items-baseline justify-between gap-3 text-sm font-medium">
        {title}
        <span className="flex gap-3 text-xs font-normal text-zinc-400">
          {Object.keys(LETTER).slice(0, 3).map((c) => (
            <span key={c} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full" style={{ background: COMPOUNDS[c] }} />{c.charAt(0) + c.slice(1).toLowerCase()}
            </span>
          ))}
        </span>
      </figcaption>
      <ul aria-label={title} className="grid gap-1">
        {rows.map((r) => (
          <li key={r.code} onMouseEnter={() => onHover?.(r.code)} onMouseLeave={() => onHover?.(null)}
            className={`grid grid-cols-[2.5rem_1fr] items-center gap-2 transition-opacity duration-150 ${hovered && hovered !== r.code ? 'opacity-35' : ''}`}>
            <span className="text-xs font-medium text-zinc-300">{r.code}</span>
            <div className="relative h-6">
              {r.stints.map((s) => {
                const on = selected?.code === r.code && selected.stint === s.stint
                const style = { left: pct(s.start - 1), width: pct(s.end - s.start + 1), background: COMPOUNDS[s.compound ?? ''] ?? '#71717a' }
                const label = `${r.code} stint ${s.stint}: ${s.compound ?? 'unknown tyre'}, laps ${s.start} to ${s.end}`
                const cls = `absolute inset-y-0 flex items-center justify-center rounded-[3px] border-x border-zinc-900 text-[10px] font-semibold text-zinc-900 transition-[filter,box-shadow] duration-150 ${on ? 'ring-2 ring-zinc-100 ring-inset' : ''}`
                const text = (s.end - s.start) / end > 0.06 ? LETTER[s.compound ?? ''] ?? '' : ''
                return onPick
                  ? <button key={s.stint} type="button" title={label} aria-label={label} aria-pressed={on} style={style}
                      className={`${cls} hover:brightness-110`} onClick={() => onPick(r.code, s.stint)}>{text}</button>
                  : <span key={s.stint} title={label} role="img" aria-label={label} style={style} className={cls}>{text}</span>
              })}
            </div>
          </li>
        ))}
      </ul>
      <div aria-hidden className="relative mt-2 ml-[2.75rem] h-4 text-[11px] text-zinc-500">
        {ticks.map((t) => <span key={t} className="absolute -translate-x-1/2 tabular-nums" style={{ left: pct(t) }}>{t}</span>)}
      </div>
    </figure>
  )
}
