import { useState, useEffect, useCallback } from 'react'
import ModelHealthStrip from './components/ModelHealthStrip'
import FeatureDriftTable from './components/FeatureDriftTable'
import DriftTrendChart from './components/DriftTrendChart'
import ModelComparisonPanel from './components/ModelComparisonPanel'
import AlertsLog from './components/AlertsLog'
import AboutPage from './components/AboutPage'
import RegisterModelModal from './components/RegisterModelModal'

// Inline SVG logo component — sharp at both 32px and 200px
function Logo({ size = 32 }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 200 200"
      fill="none"
      width={size}
      height={size}
      aria-label="DriftWatch logo"
    >
      <defs>
        <linearGradient id="lArcG" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#8b5cf6" />
        </linearGradient>
        <linearGradient id="lSweepG" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#6366f1" stopOpacity="0.2" />
        </linearGradient>
        <filter id="lGlow">
          <feGaussianBlur stdDeviation="2.5" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <filter id="lDotGlow">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <clipPath id="lClip"><circle cx="100" cy="90" r="68" /></clipPath>
      </defs>
      <circle cx="100" cy="90" r="68" stroke="url(#lArcG)" strokeWidth="2.5" strokeOpacity="0.35" />
      <circle cx="100" cy="90" r="46" stroke="url(#lArcG)" strokeWidth="2" strokeOpacity="0.55" />
      <circle cx="100" cy="90" r="26" stroke="url(#lArcG)" strokeWidth="1.5" strokeOpacity="0.75" />
      <g clipPath="url(#lClip)">
        <path d="M100 90 L148.08 41.92 A68 68 0 0 1 168 90 Z" fill="url(#lSweepG)" opacity="0.22" />
      </g>
      <line x1="100" y1="90" x2="148" y2="42" stroke="url(#lArcG)" strokeWidth="2" strokeLinecap="round" filter="url(#lGlow)" opacity="0.9" />
      <line x1="100" y1="22" x2="100" y2="158" stroke="#6366f1" strokeWidth="0.75" strokeOpacity="0.2" strokeDasharray="3 4" />
      <line x1="32" y1="90" x2="168" y2="90" stroke="#6366f1" strokeWidth="0.75" strokeOpacity="0.2" strokeDasharray="3 4" />
      <circle cx="118.4" cy="71.6" r="4" fill="#8b5cf6" filter="url(#lDotGlow)" opacity="0.95" />
      <circle cx="118.4" cy="71.6" r="2" fill="#ffffff" opacity="0.9" />
      <circle cx="132.5" cy="57.5" r="4.5" fill="#6366f1" filter="url(#lDotGlow)" opacity="0.95" />
      <circle cx="132.5" cy="57.5" r="2.2" fill="#ffffff" opacity="0.85" />
      <circle cx="143.8" cy="46.2" r="3.5" fill="#a78bfa" filter="url(#lDotGlow)" opacity="0.95" />
      <circle cx="143.8" cy="46.2" r="1.75" fill="#ffffff" opacity="0.8" />
      <circle cx="100" cy="90" r="3.5" fill="url(#lArcG)" opacity="0.9" />
      <path d="M 58 162 C 72 148, 88 176, 100 162 C 112 148, 128 176, 142 162" stroke="url(#lArcG)" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
    </svg>
  )
}

function useApi(path, deps = [], base = '/api') {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const fetch_ = useCallback(async () => {
    if (!path) {
      setData(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${base}${path}`)
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
      setData(await res.json())
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, base, ...deps])

  useEffect(() => { fetch_() }, [fetch_])

  return { data, loading, error, refetch: fetch_ }
}

export default function App() {
  const [page, setPage]           = useState('dashboard')
  const [mode, setMode]           = useState('demo')   // 'demo' | 'live'
  const [showRegister, setShowRegister] = useState(false)

  const apiBase = mode === 'demo' ? '/mock' : '/api'

  const { data: models,    loading: modelsLoading, refetch: refetchModels } = useApi('/models', [], apiBase)
  const { data: alerts }   = useApi('/alerts?page_size=50', [], apiBase)
  const { data: anomalies }= useApi('/anomalies/comparison', [], apiBase)

  const [selectedModelId, setSelectedModelId] = useState(null)
  const { data: latestRun, loading: runLoading } = useApi(
    selectedModelId ? `/models/${selectedModelId}/runs/latest` : null,
    [selectedModelId],
    apiBase,
  )

  // Reset selection when mode changes so we don't show stale model from other backend
  useEffect(() => { setSelectedModelId(null) }, [mode])

  // Auto-select first model once loaded
  useEffect(() => {
    if (models?.length && !selectedModelId) {
      setSelectedModelId(models[0].model_id)
    }
  }, [models, selectedModelId])

  const selectedModel = models?.find((m) => m.model_id === selectedModelId)

  const isDemo = mode === 'demo'

  return (
    <div className="min-h-screen" style={{ background: 'linear-gradient(160deg, #0a0f1e 0%, #0f1729 40%, #111827 100%)' }}>
      {/* Header */}
      <header
        className="sticky top-0 z-50 border-b"
        style={{
          background: 'rgba(10, 15, 30, 0.85)',
          backdropFilter: 'blur(12px)',
          borderColor: 'rgba(99, 102, 241, 0.15)',
        }}
      >
        <div className="max-w-screen-2xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Logo size={36} />
            <div>
              <span
                className="text-xl font-semibold tracking-tight"
                style={{ background: 'linear-gradient(135deg, #818cf8, #a78bfa)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}
              >
                DriftWatch
              </span>
              <p className="text-xs" style={{ color: '#64748b', marginTop: '-2px' }}>
                ML Observability Platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Page nav */}
            <nav className="flex items-center gap-1 p-1 rounded-lg" style={{ background: 'rgba(15,22,42,0.7)', border: '1px solid rgba(99,102,241,0.15)' }}>
              {[{ id: 'dashboard', label: 'Dashboard' }, { id: 'about', label: 'Docs' }].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setPage(tab.id)}
                  className="px-4 py-1.5 rounded-md text-xs font-medium transition-all duration-200"
                  style={{
                    background: page === tab.id ? 'linear-gradient(135deg, rgba(99,102,241,0.3), rgba(139,92,246,0.2))' : 'transparent',
                    color: page === tab.id ? '#a5b4fc' : '#64748b',
                    border: page === tab.id ? '1px solid rgba(99,102,241,0.3)' : '1px solid transparent',
                    cursor: 'pointer',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </nav>

            {/* Demo / Live toggle */}
            <div
              className="flex items-center p-1 rounded-lg"
              style={{ background: 'rgba(15,22,42,0.7)', border: '1px solid rgba(99,102,241,0.15)' }}
            >
              {[
                { id: 'demo', label: 'Demo', dot: '#fbbf24', activeBg: 'rgba(245,158,11,0.15)', activeBorder: 'rgba(251,191,36,0.35)', activeColor: '#fbbf24' },
                { id: 'live', label: 'Live',  dot: '#34d399', activeBg: 'rgba(16,185,129,0.12)', activeBorder: 'rgba(52,211,153,0.35)', activeColor: '#34d399' },
              ].map((m) => {
                const active = mode === m.id
                return (
                  <button
                    key={m.id}
                    onClick={() => setMode(m.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-200"
                    style={{
                      background: active ? m.activeBg : 'transparent',
                      border: active ? `1px solid ${m.activeBorder}` : '1px solid transparent',
                      color: active ? m.activeColor : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ background: active ? m.dot : '#334155', ...(active && { boxShadow: `0 0 6px ${m.dot}` }) }}
                    />
                    {m.label}
                  </button>
                )
              })}
            </div>

            <span className="text-xs" style={{ color: '#475569' }}>
              {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </span>
          </div>
        </div>

        {/* Mode banner */}
        <div style={{
          background: isDemo
            ? 'linear-gradient(90deg, rgba(245,158,11,0.08) 0%, rgba(251,191,36,0.04) 100%)'
            : 'linear-gradient(90deg, rgba(16,185,129,0.07) 0%, rgba(52,211,153,0.03) 100%)',
          borderTop: `1px solid ${isDemo ? 'rgba(251,191,36,0.12)' : 'rgba(52,211,153,0.12)'}`,
          padding: '6px 24px',
          textAlign: 'center',
          fontSize: '12px',
        }}>
          {isDemo ? (
            <>
              <span style={{ color: '#fbbf24', fontWeight: 600 }}>Demo mode</span>
              <span style={{ color: '#78716c' }}>{' '} — showing seeded data from the mock server (port 8001). Switch to{' '}</span>
              <button onClick={() => setMode('live')} style={{ color: '#fbbf24', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, padding: 0, fontSize: '12px', textDecoration: 'underline' }}>
                Live
              </button>
              <span style={{ color: '#78716c' }}>{' '}to connect to your real backend.</span>
            </>
          ) : (
            <>
              <span style={{ color: '#34d399', fontWeight: 600 }}>Live mode</span>
              <span style={{ color: '#78716c' }}>{' '} — connected to your real backend on port 8000. Switch to{' '}</span>
              <button onClick={() => setMode('demo')} style={{ color: '#34d399', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, padding: 0, fontSize: '12px', textDecoration: 'underline' }}>
                Demo
              </button>
              <span style={{ color: '#78716c' }}>{' '}to explore with seeded data.</span>
            </>
          )}
        </div>
      </header>

      {page === 'about' && (
        <main className="max-w-screen-xl mx-auto px-6 py-8">
          <AboutPage />
        </main>
      )}

      <main className={`max-w-screen-2xl mx-auto px-6 py-8 space-y-8 ${page !== 'dashboard' ? 'hidden' : ''}`}>
        {/* Panel 1: Model Health Strip */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <SectionHeader
              title="Model Health"
              subtitle="Real-time health status across all registered models"
              noMargin
            />
            <button
              onClick={() => setShowRegister(true)}
              disabled={isDemo}
              title={isDemo ? 'Switch to Live mode to register a real model' : 'Register a new model'}
              style={{
                display: 'flex', alignItems: 'center', gap: '7px',
                padding: '8px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
                background: isDemo ? 'rgba(30,38,70,0.4)' : 'linear-gradient(135deg, rgba(99,102,241,0.25), rgba(139,92,246,0.18))',
                border: `1px solid ${isDemo ? 'rgba(99,102,241,0.1)' : 'rgba(129,140,248,0.35)'}`,
                color: isDemo ? '#334155' : '#a5b4fc',
                cursor: isDemo ? 'not-allowed' : 'pointer',
                boxShadow: isDemo ? 'none' : '0 2px 12px rgba(99,102,241,0.2)',
                transition: 'all 0.2s',
              }}
              onMouseEnter={(e) => { if (!isDemo) e.currentTarget.style.boxShadow = '0 4px 20px rgba(99,102,241,0.4)' }}
              onMouseLeave={(e) => { if (!isDemo) e.currentTarget.style.boxShadow = '0 2px 12px rgba(99,102,241,0.2)' }}
            >
              <span style={{ fontSize: '16px', lineHeight: 1 }}>+</span>
              Register Model
            </button>
          </div>
          {modelsLoading ? (
            <SkeletonRow count={2} />
          ) : (
            <ModelHealthStrip
              models={models || []}
              selectedModelId={selectedModelId}
              onSelectModel={setSelectedModelId}
              apiBase={apiBase}
            />
          )}
        </section>

        {/* Panels 2 + 3 side-by-side */}
        {selectedModel && (
          <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
            <div className="xl:col-span-3">
              <SectionHeader
                title="Feature Drift Analysis"
                subtitle={`All four methods — ${selectedModel.model_name}`}
              />
              <FeatureDriftTable
                featureResults={latestRun?.feature_results || []}
                loading={runLoading}
              />
            </div>
            <div className="xl:col-span-2">
              <SectionHeader
                title="Drift Trend"
                subtitle="JS divergence over last 30 days"
              />
              <DriftTrendChart
                modelId={selectedModelId}
                featureNames={selectedModel.feature_names}
                apiBase={apiBase}
              />
            </div>
          </div>
        )}

        {/* Panel 4: Model comparison */}
        <section>
          <SectionHeader
            title="Detection Method Comparison"
            subtitle="Per-feature flag counts across PSI, KS, JS, and Wasserstein"
          />
          <ModelComparisonPanel data={anomalies || []} />
        </section>

        {/* Panel 5: Alerts log */}
        <section>
          <SectionHeader
            title="Alerts Log"
            subtitle="Drift events and prediction anomalies"
          />
          <AlertsLog alerts={alerts?.alerts || []} models={models || []} />
        </section>
      </main>

      {showRegister && !isDemo && (
        <RegisterModelModal
          apiBase={apiBase}
          onClose={() => setShowRegister(false)}
          onSuccess={(newModel) => {
            setShowRegister(false)
            refetchModels()
            setSelectedModelId(newModel.model_id)
          }}
        />
      )}

      <footer
        className="mt-12 border-t py-6 text-center text-xs"
        style={{ borderColor: 'rgba(99, 102, 241, 0.1)', color: '#475569' }}
      >
        DriftWatch — ML Model Observability Platform &nbsp;·&nbsp; Built on AWS Free Tier &nbsp;·&nbsp; Built by{' '}
        <a
          href="https://skmmt.rootexception.com/"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: '#818cf8', textDecoration: 'none' }}
          onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
          onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
        >
          SKMMT
        </a>
      </footer>
    </div>
  )
}

function SectionHeader({ title, subtitle, noMargin }) {
  return (
    <div className={noMargin ? '' : 'mb-4'}>
      <h2 className="text-base font-semibold" style={{ color: '#e2e8f0' }}>{title}</h2>
      {subtitle && <p className="text-xs mt-0.5" style={{ color: '#64748b' }}>{subtitle}</p>}
    </div>
  )
}

function SkeletonRow({ count = 1 }) {
  return (
    <div className="flex gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="flex-1 h-28 rounded-xl animate-pulse"
          style={{ background: 'rgba(22, 31, 56, 0.6)', border: '1px solid rgba(99, 102, 241, 0.1)' }}
        />
      ))}
    </div>
  )
}
