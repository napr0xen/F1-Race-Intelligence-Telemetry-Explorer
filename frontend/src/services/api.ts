import { useEffect, useState } from 'react'

async function get<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal })
  const body = await res.json().catch(() => null)
  if (!res.ok || body === null) throw new Error(body?.error?.message ?? `Request failed (${res.status})`)
  return body as T
}

export interface Fetched<T> { data?: T; error?: string; loading: boolean }

/** GET `url` (null = idle). A response for a superseded url is aborted and never shown. */
export function useFetch<T>(url: string | null): Fetched<T> {
  const [res, setRes] = useState<{ url: string; data?: T; error?: string }>()
  useEffect(() => {
    if (!url) return
    const ctl = new AbortController()
    get<T>(url, ctl.signal).then(
      (data) => { if (!ctl.signal.aborted) setRes({ url, data }) },
      (e: Error) => { if (!ctl.signal.aborted) setRes({ url, error: e.message }) },
    )
    return () => ctl.abort()
  }, [url])
  const current = url && res?.url === url ? res : undefined
  return { data: current?.data, error: current?.error, loading: !!url && !current }
}
