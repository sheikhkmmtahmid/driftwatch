import { useState } from 'react'

const SEVERITY_CONFIG = {
  warning: {
    color: '#fbbf24',
    bg: 'rgba(245,158,11,0.1)',
    border: 'rgba(245,158,11,0.25)',
    label: 'Warning',
    icon: '⚠',
  },
  critical: {
    color: '#f87171',
    bg: 'rgba(239,68,68,0.1)',
    border: 'rgba(239,68,68,0.25)',
    label: 'Critical',
    icon: '✕',
  },
}

const ALERT_TYPE_LABELS = {
  feature_drift: 'Feature Drift',
  prediction_drift: 'Prediction Drift',
  critical_health: 'Critical Health',
}

function AlertRow({ alert }) {
  const cfg = SEVERITY_CONFIG[alert.severity] || SEVERITY_CONFIG.warning
  const ts = new Date(alert.sent_at)
  const relTime = formatRelativeTime(ts)
  const absTime = ts.toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })

  return (
    <div
      className="flex items-start gap-4 px-4 py-3.5 transition-all duration-150"
      style={{ borderBottom: '1px solid rgba(99,102,241,0.06)' }}
      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(99,102,241,0.05)')}
      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
    >
      {/* Severity indicator */}
      <div
        className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold mt-0.5"
        style={{ background: cfg.bg, border: `1px solid ${cfg.border}`, color: cfg.color }}
        title={cfg.label}
      >
        {cfg.icon}
      </div>

      {/* Main content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap mb-1">
          {/* Severity badge */}
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium"
            style={{ background: cfg.bg, border: `1px solid ${cfg.border}`, color: cfg.color }}
          >
            {cfg.label}
          </span>

          {/* Alert type */}
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-full text-xs"
            style={{
              background: 'rgba(99,102,241,0.1)',
              border: '1px solid rgba(99,102,241,0.2)',
              color: '#818cf8',
            }}
          >
            {ALERT_TYPE_LABELS[alert.alert_type] || alert.alert_type}
          </span>

          {/* Model name */}
          <span className="text-xs font-medium" style={{ color: '#cbd5e1' }}>
            {alert.model_name}
          </span>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: '#94a3b8' }}>
          {alert.message}
        </p>
      </div>

      {/* Timestamp */}
      <div className="flex-shrink-0 text-right" title={absTime}>
        <p className="text-xs" style={{ color: '#475569' }}>{relTime}</p>
        <p className="text-xs mt-0.5" style={{ color: '#334155' }}>{absTime}</p>
      </div>
    </div>
  )
}

function formatRelativeTime(date) {
  const diffMs = Date.now() - date.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  return `${diffDay}d ago`
}

const FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'critical', label: 'Critical' },
  { value: 'warning', label: 'Warning' },
]

export default function AlertsLog({ alerts, models }) {
  const [severityFilter, setSeverityFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')

  const alertTypes = ['all', ...Array.from(new Set(alerts.map((a) => a.alert_type)))]

  const filtered = alerts.filter((a) => {
    if (severityFilter !== 'all' && a.severity !== severityFilter) return false
    if (typeFilter !== 'all' && a.alert_type !== typeFilter) return false
    return true
  })

  const criticalCount = alerts.filter((a) => a.severity === 'critical').length
  const warningCount = alerts.filter((a) => a.severity === 'warning').length

  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{
        background: 'rgba(22,31,56,0.7)',
        border: '1px solid rgba(99,102,241,0.15)',
        backdropFilter: 'blur(8px)',
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between gap-4 px-4 py-3"
        style={{ borderBottom: '1px solid rgba(99,102,241,0.1)', background: 'rgba(15,23,41,0.4)' }}
      >
        <div className="flex items-center gap-3">
          {/* Summary chips */}
          {criticalCount > 0 && (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium"
              style={{ background: 'rgba(239,68,68,0.12)', color: '#f87171', border: '1px solid rgba(239,68,68,0.25)' }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
              {criticalCount} critical
            </span>
          )}
          {warningCount > 0 && (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium"
              style={{ background: 'rgba(245,158,11,0.1)', color: '#fbbf24', border: '1px solid rgba(245,158,11,0.25)' }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              {warningCount} warning
            </span>
          )}
          {!alerts.length && (
            <span className="text-xs" style={{ color: '#475569' }}>No alerts</span>
          )}
        </div>

        {/* Filters */}
        <div className="flex items-center gap-2">
          <FilterSelect
            value={severityFilter}
            onChange={setSeverityFilter}
            options={FILTER_OPTIONS}
            label="Severity"
          />
          <FilterSelect
            value={typeFilter}
            onChange={setTypeFilter}
            options={alertTypes.map((t) => ({ value: t, label: ALERT_TYPE_LABELS[t] || t.replace(/_/g, ' ') }))}
            label="Type"
          />
        </div>
      </div>

      {/* Alert rows */}
      <div className="max-h-96 overflow-y-auto">
        {filtered.length === 0 ? (
          <div
            className="flex items-center justify-center h-32 text-sm"
            style={{ color: '#475569' }}
          >
            {alerts.length ? 'No alerts match the current filter.' : 'All clear — no drift alerts fired.'}
          </div>
        ) : (
          filtered.map((alert) => (
            <AlertRow key={alert.alert_id} alert={alert} />
          ))
        )}
      </div>

      {filtered.length > 0 && (
        <div
          className="px-4 py-2 text-xs"
          style={{ borderTop: '1px solid rgba(99,102,241,0.06)', color: '#475569' }}
        >
          Showing {filtered.length} of {alerts.length} alerts
        </div>
      )}
    </div>
  )
}

function FilterSelect({ value, onChange, options, label }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="text-xs rounded-lg px-2.5 py-1.5 outline-none transition-colors duration-150"
      style={{
        background: 'rgba(15,23,41,0.7)',
        border: '1px solid rgba(99,102,241,0.2)',
        color: '#94a3b8',
        cursor: 'pointer',
      }}
      onFocus={(e) => (e.target.style.borderColor = 'rgba(99,102,241,0.5)')}
      onBlur={(e) => (e.target.style.borderColor = 'rgba(99,102,241,0.2)')}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value} style={{ background: '#0f1729' }}>
          {opt.label}
        </option>
      ))}
    </select>
  )
}
