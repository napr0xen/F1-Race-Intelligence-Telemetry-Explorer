import { useId, type ReactNode } from 'react'
import type { Fetched } from '../services/api'

export function Select({ label, value, onChange, options, disabled }: {
  label: string; value: string | number; onChange: (v: string) => void
  options: { value: string | number; label: string }[]; disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs uppercase tracking-wide text-zinc-400">{label}</label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded border border-dashed border-zinc-800 p-4 text-zinc-400">{children}</p>
)

export const ErrorBox = ({ message }: { message: string }) => (
  <p role="alert" className="rounded border border-red-800 bg-red-950/50 p-3 text-red-200">{message}</p>
)

/** Loading / error states around fetched data. */
export function Load<T>({ state, children }: { state: Fetched<T>; children: (data: T) => ReactNode }) {
  if (state.error) return <ErrorBox message={state.error} />
  if (state.loading) return <p role="status" className="p-4 text-zinc-400">Loading…</p>
  return state.data ? <>{children(state.data)}</> : null
}

export function Table({ title, head, rows }: { title: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <section className="min-w-0 rounded border border-zinc-800 bg-zinc-900/60 p-3">
      <h2 className="mb-2 font-semibold">{title}</h2>
      {rows.length === 0 ? <Empty>No data.</Empty> : (
        <div className="max-h-[28rem] overflow-auto">
          <table aria-label={title} className="w-full whitespace-nowrap text-left tabular-nums">
            <thead className="sticky top-0 bg-zinc-900 text-xs uppercase text-zinc-400">
              <tr>{head.map((h) => <th key={h} scope="col" className="px-2 py-1 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i} className="border-t border-zinc-800 hover:bg-zinc-800/50">
                  {row.map((cell, j) => <td key={j} className="px-2 py-1">{cell}</td>)}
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
  <span className="border-l-4 pl-2" style={{ borderColor: color ?? '#71717a' }}>{name}</span>
)

export const Card = ({ label, value }: { label: string; value: ReactNode }) => (
  <div className="rounded border border-zinc-800 border-t-red-600 bg-zinc-900/60 p-3">
    <div className="text-xs uppercase tracking-wide text-zinc-400">{label}</div>
    <div className="mt-1 text-base font-semibold">{value}</div>
  </div>
)
