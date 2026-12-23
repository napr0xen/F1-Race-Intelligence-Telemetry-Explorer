import { useEffect, useRef } from 'react'
import type { Data, Layout } from 'plotly.js-dist-min'

interface Props { data: Data[]; layout: Partial<Layout>; title: string }

const FONT = "'Geist Variable', system-ui, sans-serif"
const axis = {
  gridcolor: 'rgba(237,237,239,0.07)', zerolinecolor: 'rgba(237,237,239,0.2)', linecolor: 'rgba(237,237,239,0.12)',
  tickfont: { color: '#85858b', size: 11 }, automargin: true,
}
const axisTitle = { font: { color: '#a1a1a6', size: 11 } }

// Loaded on demand (large, needs a real browser). One shared promise keeps draw and purge in call order.
let loading: Promise<typeof import('plotly.js-dist-min')['default']> | undefined
const plotly = () => (loading ??= import('plotly.js-dist-min').then((m) => m.default))

export default function Chart({ data, layout, title }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  // Redraw only when the content changes, not on every parent render (hover state re-renders pages often).
  const key = JSON.stringify([data, layout])
  useEffect(() => {
    const el = ref.current!
    let live = true
    plotly().then((P) => {
      if (!live) return
      P.react(el, data, {
        height: 300,
        margin: { l: 48, r: 8, t: 28, b: 36 },
        paper_bgcolor: 'transparent',
        plot_bgcolor: 'transparent',
        font: { family: FONT, color: '#c9c9cd', size: 12 },
        legend: { orientation: 'h', x: 0, y: 1, yanchor: 'bottom', font: { size: 11, color: '#a1a1a6' } },
        hoverlabel: { bgcolor: '#232326', bordercolor: '#3a3a40', font: { family: FONT, color: '#ededef', size: 12 } },
        modebar: { bgcolor: 'transparent', color: '#85858b', activecolor: '#ededef' },
        ...layout,
        xaxis: { ...axis, ...layout.xaxis, title: { ...axisTitle, ...layout.xaxis?.title } },
        yaxis: { ...axis, ...layout.yaxis, title: { ...axisTitle, ...layout.yaxis?.title } },
      }, { responsive: true, displaylogo: false, displayModeBar: window.matchMedia?.('(max-width: 767px)').matches ? false : 'hover' })
    })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for data and layout
  }, [key])

  useEffect(() => {
    const el = ref.current!
    return () => { plotly().then((P) => P.purge(el)) }
  }, [])

  return (
    <figure className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
      <figcaption className="mb-1 text-sm font-medium">{title}</figcaption>
      <div ref={ref} role="img" aria-label={title} className="h-[300px]" />
    </figure>
  )
}
