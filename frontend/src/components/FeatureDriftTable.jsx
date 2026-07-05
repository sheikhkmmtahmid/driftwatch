import { useState, useMemo } from 'react'

// Thresholds matching the backend
const PSI_MODERATE = 0.1
const PSI_SIGNIFICANT = 0.2
const KS_P_THRESHOLD = 0.05
const JS_THRESHOLD = 0.1
const WASS_THRESHOLD = 0.2

function scoreLevel(value, moderate, critical) {
  if (value >= critical) return 'critical'
  if (value >= moderate) return 'moderate'
  return 'stable'
}

function ksPLevel(p) {
  if (p < 0.01) return 'critical'
  if (p < KS_P_THRESHOLD) return 'moderate'
  return 'stable'
}

const LEVEL_STYLES = {
  stable: { color: '#34d399', bg: 'rgba(16,185,129,0.08)' },
  moderate: { color: '#fbbf24', bg: 'rgba(245,158,11,0.08)' },
  critical: { color: '#f87171', bg: 'rgba(239,68,68,0.08)' },
}

function ScoreCell({ value, level, fmt = (v) => v.toFixed(4) }) {
  const style = LEVEL_STYLES[level]
  return (
    <td
      className="px-3 py-2.5 text-xs text-right transition-colors duration-150"
      style={{ fontFamily: 'JetBrains Mono, monospace', color: style.color, background: style.bg }}
    >
      {fmt(value)}
    </td>
  )
}

function MethodsBadge({ count }) {
  const color = count >= 3 ? '#f87171' : count === 2 ? '#fbbf24' : '#64748b'
  const bg = count >= 3 ? 'rgba(239,68,68,0.12)' : count === 2 ? 'rgba(245,158,11,0.1)' : 'rgba(100,116,139,0.1)'
  return (
    <td className="px-3 py-2.5 text-center">
      <span
        className="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold"
        style={{ color, background: bg, fontFamily: 'JetBrains Mono, monospace' }}
      >
        {count}
      </span>
    </td>
  )
}

function ConsensusBadge({ drifted }) {
  return (
    <td className="px-3 py-2.5 text-center">
      {drifted ? (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
          style={{ background: 'rgba(239,68,68,0.12)', color: '#f87171', border: '1px solid rgba(239,68,68,0.25)' }}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
          Drifted
        </span>
      ) : (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
          style={{ background: 'rgba(16,185,129,0.1)', color: '#34d399', border: '1px solid rgba(16,185,129,0.2)' }}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          Stable
        </span>
      )}
    </td>
  )
}

const SORT_KEYS = {
  feature: (r) => r.feature_name,
  psi: (r) => r.psi_score,
  ks_p: (r) => r.ks_p_value,
  js: (r) => r.js_divergence,
  wass: (r) => r.wasserstein_normalised,
  methods: (r) => r.methods_flagged,
}

export default function FeatureDriftTable({ featureResults, loading }) {
  const [sortKey, setSortKey] = useState('methods')
  const [sortDir, setSortDir] = useState('desc')

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('desc')
    }
  }

  const sorted = useMemo(() => {
    const rows = [...(featureResults || [])]
    const getter = SORT_KEYS[sortKey] || SORT_KEYS.methods
    rows.sort((a, b) => {
      const av = getter(a)
      const bv = getter(b)
      return typeof av === 'string'
        ? sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av)
        : sortDir === 'asc' ? av - bv : bv - av
    })
    return rows
  }, [featureResults, sortKey, sortDir])

  const SortIcon = ({ col }) => {
    if (sortKey !== col) return <span style={{ color: '#334155' }}>⇅</span>
    return <span style={{ color: '#6366f1' }}>{sortDir === 'asc' ? '↑' : '↓'}</span>
  }

  const headerCell = (label, key, align = 'right') => (
    <th
      className={`px-3 py-3 text-xs font-medium cursor-pointer select-none whitespace-nowrap text-${align}`}
      style={{ color: '#64748b', borderBottom: '1px solid rgba(99,102,241,0.1)' }}
      onClick={() => handleSort(key)}
    >
      {label} <SortIcon col={key} />
    </th>
  )

  if (loading) {
    return (
      <div
        className="rounded-xl overflow-hidden"
        style={{ background: 'rgba(22,31,56,0.7)', border: '1px solid rgba(99,102,241,0.15)' }}
      >
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-10 mx-4 my-2 rounded-lg animate-pulse"
            style={{ background: 'rgba(99,102,241,0.06)', animationDelay: `${i * 0.05}s` }}
          />
        ))}
      </div>
    )
  }

  if (!featureResults?.length) {
    return (
      <div
        className="flex items-center justify-center h-40 rounded-xl text-sm"
        style={{ background: 'rgba(22,31,56,0.5)', border: '1px solid rgba(99,102,241,0.1)', color: '#475569' }}
      >
        No feature drift data available for this run.
      </div>
    )
  }

  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{ background: 'rgba(22,31,56,0.7)', border: '1px solid rgba(99,102,241,0.15)', backdropFilter: 'blur(8px)' }}
    >
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr style={{ background: 'rgba(15,23,41,0.5)' }}>
              {headerCell('Feature', 'feature', 'left')}
              {headerCell('PSI', 'psi')}
              {headerCell('KS p-val', 'ks_p')}
              {headerCell('JS Div', 'js')}
              {headerCell('WD Norm', 'wass')}
              <th
                className="px-3 py-3 text-xs font-medium text-center"
                style={{ color: '#64748b', borderBottom: '1px solid rgba(99,102,241,0.1)' }}
              >
                Methods
              </th>
              <th
                className="px-3 py-3 text-xs font-medium text-center"
                style={{ color: '#64748b', borderBottom: '1px solid rgba(99,102,241,0.1)' }}
              >
                Consensus
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((row, idx) => (
              <tr
                key={row.feature_name}
                className="transition-colors duration-150"
                style={{
                  borderBottom: '1px solid rgba(99,102,241,0.06)',
                  background: idx % 2 === 0 ? 'transparent' : 'rgba(99,102,241,0.02)',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(99,102,241,0.07)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = idx % 2 === 0 ? 'transparent' : 'rgba(99,102,241,0.02)')}
              >
                <td className="px-3 py-2.5 text-xs font-medium" style={{ color: '#cbd5e1' }}>
                  {row.feature_name}
                </td>
                <ScoreCell
                  value={row.psi_score}
                  level={scoreLevel(row.psi_score, PSI_MODERATE, PSI_SIGNIFICANT)}
                />
                <ScoreCell
                  value={row.ks_p_value}
                  level={ksPLevel(row.ks_p_value)}
                  fmt={(v) => v.toExponential(2)}
                />
                <ScoreCell
                  value={row.js_divergence}
                  level={scoreLevel(row.js_divergence, JS_THRESHOLD * 0.6, JS_THRESHOLD)}
                />
                <ScoreCell
                  value={row.wasserstein_normalised}
                  level={scoreLevel(row.wasserstein_normalised, WASS_THRESHOLD * 0.6, WASS_THRESHOLD)}
                />
                <MethodsBadge count={row.methods_flagged} />
                <ConsensusBadge drifted={row.consensus_drift} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Legend */}
      <div
        className="flex gap-4 px-4 py-2.5 text-xs"
        style={{ borderTop: '1px solid rgba(99,102,241,0.08)', color: '#475569' }}
      >
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-sm" style={{ background: 'rgba(16,185,129,0.3)' }} />
          Stable
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-sm" style={{ background: 'rgba(245,158,11,0.3)' }} />
          Moderate
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-sm" style={{ background: 'rgba(239,68,68,0.3)' }} />
          Significant
        </span>
        <span className="ml-auto">Consensus = ≥2 methods agree</span>
      </div>
    </div>
  )
}
