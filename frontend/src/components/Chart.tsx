import { useEffect, useRef } from 'react'
import type { Data, Layout } from 'plotly.js-dist-min'

interface Props { data: Data[]; layout: Partial<Layout>; title: string }

const axis = { gridcolor: '#27272a', zerolinecolor: '#3f3f46' }

// Loaded on demand (large, needs a real browser). One shared promise keeps draw and purge in call order.
let loading: Promise<typeof import('plotly.js-dist-min')['default']> | undefined
const plotly = () => (loading ??= import('plotly.js-dist-min').then((m) => m.default))

export default function Chart({ data, layout, title }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current!
    let live = true
    plotly().then((P) => {
      if (!live) return
      P.react(el, data, {
        height: 300,
        margin: { l: 56, r: 12, t: 8, b: 40 },
        paper_bgcolor: 'transparent',
        plot_bgcolor: 'transparent',
        font: { color: '#d4d4d8', size: 11 },
        legend: { orientation: 'h', y: -0.2 },
        ...layout,
        xaxis: { ...axis, ...layout.xaxis },
        yaxis: { ...axis, ...layout.yaxis },
      }, { responsive: true, displaylogo: false })
    })
    return () => { live = false }
  }, [data, layout])

  useEffect(() => {
    const el = ref.current!
    return () => { plotly().then((P) => P.purge(el)) }
  }, [])

  return (
    <figure className="min-w-0 rounded border border-zinc-800 bg-zinc-900/60 p-3">
      <figcaption className="mb-1 font-semibold">{title}</figcaption>
      <div ref={ref} role="img" aria-label={title} className="h-[300px]" />
    </figure>
  )
}
