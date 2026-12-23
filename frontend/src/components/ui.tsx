import { useId, type ReactNode } from 'react'
import type { Fetched } from '../services/api'
import { COMPOUNDS } from './charts'

export function Select({ label, value, onChange, options, disabled, className = '' }: {
  label: string; value: string | number; onChange: (v: string) => void
  options: { value: string | number; label: string }[]; disabled?: boolean; className?: string
}) {
  const id = useId()
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-xs text-zinc-400">{label}</label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}

const Glyph = ({ children }: { children: ReactNode }) => (
  <svg aria-hidden viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5"
    strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0">{children}</svg>
)

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-xl border border-dashed border-zinc-800 px-4 py-6 text-zinc-400">{children}</p>
)

export const Notice = ({ children }: { children: ReactNode }) => (
  <p role="status" className="flex gap-2 rounded-lg border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-amber-200">
    <Glyph><path d="M12 3 2.5 20h19L12 3Z" /><path d="M12 10v4M12 17.5v.01" /></Glyph>
    <span>{children}</span>
  </p>
)

export const ErrorBox = ({ message }: { message: string }) => (
  <p role="alert" className="flex gap-2 rounded-lg border border-red-800/70 bg-red-950/40 px-3 py-2 text-red-200">
    <Glyph><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.01" /></Glyph>
    <span>{message}</span>
  </p>
)

const Skeleton = () => (
  <div role="status" className="grid gap-2 py-2">
    <span className="sr-only">Loading…</span>
    {[72, 100, 88, 64].map((w) => <div key={w} aria-hidden className="h-9 rounded-lg bg-zinc-900" style={{ width: `${w}%` }} />)}
  </div>
)

/** Loading / error states around fetched data. */
export function Load<T>({ state, children }: { state: Fetched<T>; children: (data: T) => ReactNode }) {
  if (state.error) return <ErrorBox message={state.error} />
  if (state.loading) return <Skeleton />
  return state.data ? <>{children(state.data)}</> : null
}

const NUMBER = /^[+\-−]?\d[\d:.,]*(-\d+)?(\s?s)?$|^—$/
const isNumeric = (c: ReactNode) => typeof c === 'number' || (typeof c === 'string' && NUMBER.test(c))

/** Tyre compound as a small ring with its initial, followed by the name. */
export const Tyre = ({ compound }: { compound: string | null }) => {
  if (!compound) return <>—</>
  const color = COMPOUNDS[compound] ?? '#71717a'
  return (
    <span className="inline-flex items-center gap-2">
      <svg aria-hidden viewBox="0 0 16 16" width="16" height="16" className="shrink-0">
        <circle cx="8" cy="8" r="6" fill="none" stroke={color} strokeWidth="2.5" />
        <circle cx="8" cy="8" r="2" fill="#3a3a40" />
      </svg>
      {compound}
    </span>
  )
}

export function Table({ title, head, rows, scroll = true, onRowHover }: {
  title: string; head: string[]; rows: ReactNode[][]; scroll?: boolean; onRowHover?: (row: number | null) => void
}) {
  // Columns whose every cell is a figure are right-aligned so digits line up.
  const right = head.map((_, j) => rows.length > 0 && rows.every((r) => isNumeric(r[j])))
  return (
    <section className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-900/50">
      <h2 className="px-4 pt-3 pb-2 text-sm font-medium">{title}</h2>
      {rows.length === 0 ? <div className="p-4 pt-1"><Empty>No data.</Empty></div> : (
        <div className={`overflow-x-auto ${scroll ? 'max-h-[32rem] overflow-y-auto' : ''}`}>
          <table aria-label={title} className="w-full whitespace-nowrap text-left tabular-nums">
            <thead className="sticky top-0 bg-zinc-900 text-xs text-zinc-500">
              <tr>{head.map((h, j) => <th key={h} scope="col" className={`px-4 py-2 font-normal ${right[j] ? 'text-right' : ''}`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i} onMouseEnter={() => onRowHover?.(i)} onMouseLeave={() => onRowHover?.(null)} className="h-9 border-t border-zinc-800/80 transition-colors duration-150 hover:bg-zinc-800/40">
                  {row.map((cell, j) => <td key={j} className={`px-4 ${right[j] ? 'text-right' : ''}`}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export const TeamName = ({ name, color }: { name: string; color?: string | null }) => (
  <span className="inline-flex items-center gap-2">
    <span aria-hidden className="size-2 shrink-0 rounded-[2px]" style={{ background: color ?? '#71717a' }} />
    {name}
  </span>
)

const COLS = { 3: 'md:grid-cols-3', 4: 'md:grid-cols-4', 5: 'md:grid-cols-5' } as const

/** A row of facts divided by hairlines. Pass the exact column count so no cell is left over. */
export const Facts = ({ cols, children }: { cols: keyof typeof COLS; children: ReactNode }) => (
  <div className={`grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-zinc-800 bg-zinc-800 [&>:last-child:nth-child(odd)]:col-span-2 md:[&>:last-child:nth-child(odd)]:col-span-1 ${COLS[cols]}`}>
    {children}
  </div>
)

export const Card = ({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) => (
  <div className="bg-zinc-900 px-4 py-3">
    <div className="text-xs text-zinc-400">{label}</div>
    <div className="mt-1 text-lg leading-6 font-medium tabular-nums">{value}</div>
    {note != null && <div className="text-xs text-zinc-500">{note}</div>}
  </div>
)
