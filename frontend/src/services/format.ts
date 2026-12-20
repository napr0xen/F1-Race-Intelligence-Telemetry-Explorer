export const DASH = '—'

export function formatTime(t: number | null | undefined): string {
  if (t == null) return DASH
  const ms = Math.round(t * 1000)
  return `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(3).padStart(6, '0')}`
}

export const orDash = (v: string | number | null | undefined) => v ?? DASH

export function mean(values: (number | null)[]): number | null {
  const nums = values.filter((v): v is number => v != null)
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null
}
