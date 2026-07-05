import { useMemo } from 'react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'

const METHODS = [
  { key: 'psi_flags',          label: 'PSI',          color: '#818cf8', gradId: 'g-psi',  gradTop: '#a5b4fc', gradBot: '#6366f1' },
  { key: 'ks_flags',           label: 'KS Test',      color: '#f472b6', gradId: 'g-ks',   gradTop: '#f9a8d4', gradBot: '#ec4899' },
  { key: 'js_flags',           label: 'JS Divergence',color: '#fbbf24', gradId: 'g-js',   gradTop: '#fde68a', gradBot: '#d97706' },
  { key: 'wasserstein_flags',  label: 'Wasserstein',  color: '#34d399', gradId: 'g-wass', gradTop: '#6ee7b7', gradBot: '#059669' },
]

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div style={{
      background: 'rgba(8,12,28,0.97)',
      border: '1px solid rgba(129,140,248,0.3)',
      borderRadius: '10px',
      padding: '12px 16px',
      backdropFilter: 'blur(12px)',
      boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
      minWidth: '200px',
    }}>
      <p style={{ color: '#e2e8f0', fontSize: '11px', fontWeight: 600, marginBottom: '8px', letterSpacing: '0.02em' }}>
        {label}
      </p>
      {payload.map((entry) => {
        const m = METHODS.find((m) => m.key === entry.dataKey)
        return (
          <div key={entry.dataKey} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '24px', marginBottom: '4px' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: m?.color || '#94a3b8' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '2px', background: m?.color, display: 'inline-block', flexShrink: 0 }} />
              {m?.label}
            </span>
            <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '11px', color: '#e2e8f0', fontWeight: 600 }}>
              {entry.value} flags
            </span>
          </div>
        )
      })}
    </div>
  )
}

export default function ModelComparisonPanel({ data }) {
  const chartData = useMemo(() => {
    return [...data]
      .sort((a, b) => b.consensus_flags - a.consensus_flags)
      .slice(0, 8)
      .map((row) => ({
        feature: row.feature_name,
        psi_flags: row.psi_flags,
        ks_flags: row.ks_flags,
        js_flags: row.js_flags,
        wasserstein_flags: row.wasserstein_flags,
        consensus_rate: row.consensus_rate,
        consensus_flags: row.consensus_flags,
        total_runs: row.total_runs,
      }))
  }, [data])

  if (!data.length) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', height: '192px',
        borderRadius: '12px', background: 'rgba(22,31,56,0.5)',
        border: '1px solid rgba(99,102,241,0.1)', color: '#475569', fontSize: '14px',
      }}>
        No monitoring runs completed yet.
      </div>
    )
  }

  return (
    <div style={{
      borderRadius: '16px',
      background: 'linear-gradient(160deg, rgba(18,24,48,0.9) 0%, rgba(22,31,56,0.8) 100%)',
      border: '1px solid rgba(129,140,248,0.18)',
      backdropFilter: 'blur(12px)',
      boxShadow: '0 4px 40px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.04)',
      overflow: 'hidden',
    }}>
      {/* Summary stat cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1px', background: 'rgba(129,140,248,0.08)' }}>
        {METHODS.map((m) => {
          const total = data.reduce((s, r) => s + (r[m.key] || 0), 0)
          return (
            <div key={m.key} style={{
              padding: '20px 24px',
              background: 'linear-gradient(135deg, rgba(15,20,40,0.95) 0%, rgba(20,27,52,0.9) 100%)',
              borderLeft: `3px solid ${m.color}`,
              position: 'relative',
              overflow: 'hidden',
            }}>
              <div style={{
                position: 'absolute', top: 0, right: 0, width: '60px', height: '60px',
                background: `radial-gradient(circle at top right, ${m.color}18 0%, transparent 70%)`,
              }} />
              <p style={{ fontSize: '11px', color: '#64748b', marginBottom: '6px', fontWeight: 500, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                {m.label}
              </p>
              <p style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '28px', fontWeight: 700, color: m.color, lineHeight: 1, marginBottom: '4px' }}>
                {total}
              </p>
              <p style={{ fontSize: '11px', color: '#475569' }}>total flags</p>
            </div>
          )
        })}
      </div>

      <div style={{ padding: '24px 20px 16px' }}>
        {/* Legend row — sits above the chart, not inside it */}
        <div style={{ display: 'flex', gap: '20px', justifyContent: 'center', marginBottom: '16px', flexWrap: 'wrap' }}>
          {METHODS.map((m) => (
            <span key={m.key} style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12px', color: '#94a3b8' }}>
              <span style={{
                width: '12px', height: '12px', borderRadius: '3px',
                background: `linear-gradient(180deg, ${m.gradTop}, ${m.gradBot})`,
                display: 'inline-block', flexShrink: 0,
              }} />
              {m.label}
            </span>
          ))}
        </div>

        <ResponsiveContainer width="100%" height={280}>
          <BarChart
            data={chartData}
            margin={{ top: 4, right: 8, bottom: 64, left: -10 }}
            barCategoryGap="28%"
            barGap={2}
          >
            <defs>
              {METHODS.map((m) => (
                <linearGradient key={m.gradId} id={m.gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={m.gradTop} stopOpacity="1" />
                  <stop offset="100%" stopColor={m.gradBot} stopOpacity="0.85" />
                </linearGradient>
              ))}
            </defs>

            <CartesianGrid strokeDasharray="3 4" stroke="rgba(99,102,241,0.07)" vertical={false} />

            <XAxis
              dataKey="feature"
              tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'Inter' }}
              axisLine={false}
              tickLine={false}
              angle={-40}
              textAnchor="end"
              height={70}
              interval={0}
            />
            <YAxis
              tick={{ fill: '#475569', fontSize: 10, fontFamily: 'Inter' }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />

            <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(129,140,248,0.06)', radius: 4 }} />

            {METHODS.map((m) => (
              <Bar
                key={m.key}
                dataKey={m.key}
                fill={`url(#${m.gradId})`}
                radius={[4, 4, 0, 0]}
                maxBarSize={16}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Consensus rate table */}
      <div style={{ padding: '0 20px 20px', overflowX: 'auto' }}>
        <div style={{ borderTop: '1px solid rgba(129,140,248,0.1)', paddingTop: '16px' }}>
          <p style={{ fontSize: '11px', color: '#475569', fontWeight: 500, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: '12px' }}>
            Consensus Rate by Feature
          </p>
          <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', paddingBottom: '8px', paddingRight: '16px', color: '#475569', fontWeight: 500, borderBottom: '1px solid rgba(99,102,241,0.1)' }}>
                  Feature
                </th>
                <th style={{ textAlign: 'right', paddingBottom: '8px', color: '#475569', fontWeight: 500, borderBottom: '1px solid rgba(99,102,241,0.1)' }}>
                  Consensus Rate
                </th>
                <th style={{ textAlign: 'right', paddingBottom: '8px', color: '#475569', fontWeight: 500, borderBottom: '1px solid rgba(99,102,241,0.1)' }}>
                  Drifted / Total Runs
                </th>
              </tr>
            </thead>
            <tbody>
              {chartData.map((row) => {
                const rate = row.consensus_rate
                const barColor = rate > 50
                  ? 'linear-gradient(90deg, #ef4444, #f87171)'
                  : rate > 20
                  ? 'linear-gradient(90deg, #f59e0b, #fbbf24)'
                  : 'linear-gradient(90deg, #6366f1, #818cf8)'
                return (
                  <tr
                    key={row.feature}
                    style={{ borderBottom: '1px solid rgba(99,102,241,0.05)', cursor: 'default' }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(129,140,248,0.06)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <td style={{ padding: '8px 16px 8px 0', color: '#cbd5e1' }}>{row.feature}</td>
                    <td style={{ padding: '8px 0', textAlign: 'right' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px' }}>
                        <div style={{ width: '64px', height: '4px', borderRadius: '99px', background: 'rgba(99,102,241,0.12)', overflow: 'hidden' }}>
                          <div style={{ height: '100%', borderRadius: '99px', background: barColor, width: `${Math.min(100, rate)}%` }} />
                        </div>
                        <span style={{ fontFamily: 'JetBrains Mono, monospace', color: '#94a3b8', minWidth: '44px', textAlign: 'right' }}>
                          {rate.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: '8px 0', textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', color: '#64748b' }}>
                      {row.consensus_flags} / {row.total_runs ?? '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
