import { useState, useEffect } from 'react'

const HEALTH_CONFIG = {
  healthy: { label: 'Healthy', color: '#34d399', bg: 'rgba(16,185,129,0.1)', border: 'rgba(16,185,129,0.25)', dot: 'bg-emerald-400' },
  degraded: { label: 'Degraded', color: '#fbbf24', bg: 'rgba(245,158,11,0.1)', border: 'rgba(245,158,11,0.25)', dot: 'bg-amber-400' },
  critical: { label: 'Critical', color: '#f87171', bg: 'rgba(239,68,68,0.1)', border: 'rgba(239,68,68,0.25)', dot: 'bg-rose-400' },
}

function ModelCard({ model, isSelected, onClick, apiBase }) {
  const [summary, setSummary] = useState(null)

  useEffect(() => {
    fetch(`${apiBase}/models/${model.model_id}/summary`)
      .then((r) => r.json())
      .then(setSummary)
      .catch(() => {})
  }, [model.model_id, apiBase])

  const health = summary?.overall_health || 'healthy'
  const cfg = HEALTH_CONFIG[health] || HEALTH_CONFIG.healthy

  return (
    <button
      onClick={onClick}
      className="text-left w-full transition-all duration-200"
      style={{
        background: isSelected
          ? 'linear-gradient(135deg, rgba(99,102,241,0.18) 0%, rgba(139,92,246,0.12) 100%)'
          : 'rgba(22, 31, 56, 0.7)',
        border: `1px solid ${isSelected ? 'rgba(99,102,241,0.45)' : 'rgba(99,102,241,0.15)'}`,
        borderRadius: '12px',
        padding: '16px 20px',
        backdropFilter: 'blur(8px)',
        boxShadow: isSelected ? '0 0 0 1px rgba(99,102,241,0.25), 0 4px 24px rgba(99,102,241,0.1)' : 'none',
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1.5">
            <span
              className="text-sm font-semibold truncate"
              style={{ color: '#e2e8f0', maxWidth: '160px' }}
            >
              {model.model_name}
            </span>
            <span
              className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium shrink-0"
              style={{
                background: model.model_type === 'classification'
                  ? 'rgba(99,102,241,0.15)'
                  : 'rgba(139,92,246,0.15)',
                color: model.model_type === 'classification' ? '#818cf8' : '#a78bfa',
                border: `1px solid ${model.model_type === 'classification' ? 'rgba(99,102,241,0.3)' : 'rgba(139,92,246,0.3)'}`,
              }}
            >
              {model.model_type}
            </span>
          </div>

          {/* Health badge */}
          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium"
            style={{ background: cfg.bg, border: `1px solid ${cfg.border}`, color: cfg.color }}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} shrink-0`} style={{ background: cfg.color }} />
            {cfg.label}
          </div>
        </div>

        {/* Drift count */}
        <div className="text-right shrink-0">
          {summary ? (
            <>
              <div
                className="text-2xl font-semibold"
                style={{
                  fontFamily: 'JetBrains Mono, monospace',
                  color: summary.overall_health === 'healthy' ? '#34d399'
                    : summary.overall_health === 'critical' ? '#f87171' : '#fbbf24',
                }}
              >
                {summary.drifted_features_latest ?? 0}
                <span className="text-sm font-normal" style={{ color: '#64748b' }}>
                  /{summary.total_features_latest ?? model.feature_names.length}
                </span>
              </div>
              <div className="text-xs mt-0.5" style={{ color: '#64748b' }}>features drifted</div>
              <div className="text-xs mt-2" style={{ color: '#475569' }}>
                {summary.last_run_timestamp
                  ? new Date(summary.last_run_timestamp).toLocaleString('en-US', {
                      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
                    })
                  : '—'}
              </div>
            </>
          ) : (
            <div className="w-16 h-8 rounded animate-pulse" style={{ background: 'rgba(99,102,241,0.1)' }} />
          )}
        </div>
      </div>

      {/* Drift rate bar */}
      {summary && (
        <div className="mt-3">
          <div className="flex justify-between text-xs mb-1" style={{ color: '#475569' }}>
            <span>30-day drift rate</span>
            <span style={{ fontFamily: 'JetBrains Mono, monospace', color: '#94a3b8' }}>
              {summary.drift_rate_30d_pct?.toFixed(1)}%
            </span>
          </div>
          <div className="h-1 rounded-full overflow-hidden" style={{ background: 'rgba(99,102,241,0.1)' }}>
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${Math.min(100, summary.drift_rate_30d_pct || 0)}%`,
                background: summary.overall_health === 'healthy'
                  ? 'linear-gradient(90deg, #10b981, #34d399)'
                  : summary.overall_health === 'critical'
                  ? 'linear-gradient(90deg, #ef4444, #f87171)'
                  : 'linear-gradient(90deg, #f59e0b, #fbbf24)',
              }}
            />
          </div>
        </div>
      )}
    </button>
  )
}

export default function ModelHealthStrip({ models, selectedModelId, onSelectModel, apiBase = '/api' }) {
  if (!models.length) {
    return (
      <div
        className="flex items-center justify-center h-28 rounded-xl text-sm"
        style={{ background: 'rgba(22,31,56,0.5)', border: '1px solid rgba(99,102,241,0.1)', color: '#475569' }}
      >
        No models registered yet. POST to /models to register your first model.
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {models.map((m) => (
        <ModelCard
          key={m.model_id}
          model={m}
          isSelected={m.model_id === selectedModelId}
          onClick={() => onSelectModel(m.model_id)}
          apiBase={apiBase}
        />
      ))}
    </div>
  )
}
