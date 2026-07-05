import { useState, useEffect } from 'react'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Legend,
} from 'recharts'

// Distinct colours for up to 5 feature lines
const FEATURE_COLORS = ['#6366f1', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b']

const JS_THRESHOLD = 0.1

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div
      style={{
        background: 'rgba(10,15,30,0.95)',
        border: '1px solid rgba(99,102,241,0.35)',
        borderRadius: '8px',
        padding: '10px 14px',
        backdropFilter: 'blur(8px)',
        boxShadow: '0 4px 24px rgba(0,0,0,0.4)',
        minWidth: '180px',
      }}
    >
      <p className="text-xs mb-2" style={{ color: '#94a3b8' }}>{label}</p>
      {payload.map((entry) => (
        <div key={entry.name} className="flex justify-between gap-6 text-xs mb-0.5">
          <span style={{ color: entry.color }}>{entry.name}</span>
          <span style={{ fontFamily: 'JetBrains Mono, monospace', color: '#e2e8f0' }}>
            {entry.value?.toFixed(4)}
          </span>
        </div>
      ))}
      <div
        className="mt-1.5 pt-1.5 text-xs"
        style={{ borderTop: '1px solid rgba(99,102,241,0.1)', color: '#475569' }}
      >
        Threshold: 0.1000
      </div>
    </div>
  )
}

function CustomLegend({ payload }) {
  if (!payload?.length) return null
  return (
    <div className="flex flex-wrap gap-3 justify-center mt-1">
      {payload.map((entry) => (
        <span key={entry.value} className="flex items-center gap-1.5 text-xs" style={{ color: '#94a3b8' }}>
          <span
            className="w-5 h-0.5 rounded-full inline-block"
            style={{ background: entry.color }}
          />
          {entry.value}
        </span>
      ))}
    </div>
  )
}

export default function DriftTrendChart({ modelId, featureNames, apiBase }) {
  const [seriesData, setSeriesData] = useState([])
  const [loading, setLoading] = useState(true)
  const [topFeatures, setTopFeatures] = useState([])

  useEffect(() => {
    if (!modelId || !featureNames?.length) return
    setLoading(true)

    // Fetch history for all features in parallel then pick top 5 by max JS score
    Promise.all(
      featureNames.map((name) =>
        fetch(`${apiBase}/models/${modelId}/features/${encodeURIComponent(name)}/history?limit=30`)
          .then((r) => r.json())
          .then((history) => ({ name, history }))
          .catch(() => ({ name, history: [] }))
      )
    ).then((results) => {
      // Rank features by peak JS divergence
      const ranked = results
        .map(({ name, history }) => ({
          name,
          history,
          peakJs: history.reduce((max, h) => Math.max(max, h.js_divergence || 0), 0),
        }))
        .sort((a, b) => b.peakJs - a.peakJs)
        .slice(0, 5)

      setTopFeatures(ranked.map((r) => r.name))

      // Build flat array keyed by date
      const byDate = {}
      for (const { name, history } of ranked) {
        for (const point of history) {
          const date = new Date(point.run_timestamp).toLocaleDateString('en-US', {
            month: 'short', day: 'numeric',
          })
          if (!byDate[date]) byDate[date] = { date }
          byDate[date][name] = point.js_divergence
        }
      }

      const sorted = Object.values(byDate).sort(
        (a, b) => new Date(a.date) - new Date(b.date)
      )
      setSeriesData(sorted)
      setLoading(false)
    })
  }, [modelId, featureNames, apiBase])

  if (loading) {
    return (
      <div
        className="h-64 rounded-xl flex items-center justify-center"
        style={{ background: 'rgba(22,31,56,0.7)', border: '1px solid rgba(99,102,241,0.15)' }}
      >
        <div className="flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="w-2 h-2 rounded-full animate-bounce"
              style={{ background: '#6366f1', animationDelay: `${i * 0.15}s` }}
            />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div
      className="rounded-xl p-4"
      style={{
        background: 'rgba(22,31,56,0.7)',
        border: '1px solid rgba(99,102,241,0.15)',
        backdropFilter: 'blur(8px)',
      }}
    >
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={seriesData} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="rgba(99,102,241,0.08)"
            vertical={false}
          />
          <XAxis
            dataKey="date"
            tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'Inter' }}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'Inter' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => v.toFixed(2)}
            domain={[0, 'auto']}
          />
          <Tooltip content={<CustomTooltip />} />
          <Legend content={<CustomLegend />} />
          {/* Drift threshold reference line */}
          <ReferenceLine
            y={JS_THRESHOLD}
            stroke="rgba(245,158,11,0.6)"
            strokeDasharray="5 3"
            strokeWidth={1.5}
            label={{
              value: 'Threshold',
              fill: '#fbbf24',
              fontSize: 9,
              fontFamily: 'Inter',
              position: 'insideTopRight',
            }}
          />
          {topFeatures.map((name, idx) => (
            <Line
              key={name}
              type="monotone"
              dataKey={name}
              stroke={FEATURE_COLORS[idx % FEATURE_COLORS.length]}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>

      <p className="text-xs mt-2 text-center" style={{ color: '#475569' }}>
        Top {topFeatures.length} features by peak JS divergence · threshold at 0.10
      </p>
    </div>
  )
}
