const METHODS = [
  {
    name: 'PSI',
    full: 'Population Stability Index',
    color: '#818cf8',
    border: 'rgba(129,140,248,0.3)',
    bg: 'rgba(99,102,241,0.06)',
    threshold: '> 0.2 flags drift',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
        <rect x="2" y="14" width="4" height="6" rx="1" fill="#818cf8" />
        <rect x="9" y="8" width="4" height="12" rx="1" fill="#818cf8" opacity="0.7" />
        <rect x="16" y="4" width="4" height="16" rx="1" fill="#818cf8" opacity="0.5" />
      </svg>
    ),
    summary: 'Borrowed from credit risk modelling, PSI compares the bucket-level frequency of two distributions. It is fast, interpretable, and battle-tested across decades of financial data monitoring.',
    detail: 'PSI divides each feature into ten equal-width buckets, computes the proportion of samples in each bucket for both the reference and current datasets, then sums the weighted log-ratio of those proportions. Values below 0.1 indicate a stable population. Between 0.1 and 0.2 signals moderate shift worth watching. Above 0.2 means the distribution has changed significantly enough to question model performance.',
  },
  {
    name: 'KS Test',
    full: 'Kolmogorov-Smirnov Test',
    color: '#f472b6',
    border: 'rgba(244,114,182,0.3)',
    bg: 'rgba(236,72,153,0.06)',
    threshold: 'p-value < 0.05 flags drift',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
        <path d="M2 18 C6 18 6 4 11 4 C16 4 16 18 20 18" stroke="#f472b6" strokeWidth="2" strokeLinecap="round" fill="none" />
        <path d="M2 18 C6 12 10 12 11 12" stroke="#f9a8d4" strokeWidth="1.5" strokeLinecap="round" fill="none" strokeDasharray="2 2" />
        <line x1="11" y1="4" x2="11" y2="18" stroke="#f9a8d4" strokeWidth="1" strokeDasharray="2 2" />
      </svg>
    ),
    summary: 'The KS test makes no assumptions about the shape of your data. It measures the largest vertical gap between two cumulative distribution functions, which makes it sensitive to shifts in any part of the distribution.',
    detail: 'DriftWatch runs scipy\'s two-sample KS test on each feature, comparing the reference sample against the current window. The test produces a statistic (the maximum CDF distance) and a p-value. DriftWatch uses the p-value threshold of 0.05. If the probability of observing this much difference by chance is less than 5%, the feature is flagged. Because the KS test is non-parametric, it works reliably on skewed, multimodal, and sparse features alike.',
  },
  {
    name: 'JS Divergence',
    full: 'Jensen-Shannon Divergence',
    color: '#fbbf24',
    border: 'rgba(251,191,36,0.3)',
    bg: 'rgba(217,119,6,0.06)',
    threshold: '> 0.1 flags drift',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
        <circle cx="7" cy="11" r="5" stroke="#fbbf24" strokeWidth="1.5" fill="none" opacity="0.6" />
        <circle cx="15" cy="11" r="5" stroke="#fbbf24" strokeWidth="1.5" fill="none" />
        <path d="M10 8 Q11 11 10 14" stroke="#fde68a" strokeWidth="1.5" strokeLinecap="round" fill="none" />
        <path d="M12 8 Q11 11 12 14" stroke="#fde68a" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      </svg>
    ),
    summary: 'Jensen-Shannon Divergence is an information-theoretic measure derived from KL divergence. Unlike its parent, it is symmetric and always produces a finite result, making it robust to zero-count bins in either distribution.',
    detail: 'DriftWatch bins both distributions, smooths zero-count bins with a small epsilon (0.0001) to avoid logarithm singularities, then computes JS divergence in base-2 space so the result is bounded between 0 and 1. A value of 0 means the two distributions are identical. A value of 1 means they share no probability mass at all. Anything above 0.1 is flagged as drift. Because JS divergence captures information overlap rather than just distance, it is particularly sensitive to shape changes like bimodality appearing in production data.',
  },
  {
    name: 'Wasserstein',
    full: 'Wasserstein Distance',
    color: '#34d399',
    border: 'rgba(52,211,153,0.3)',
    bg: 'rgba(5,150,105,0.06)',
    threshold: 'normalised > 0.2 flags drift',
    icon: (
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
        <path d="M3 16 L8 8 L11 13 L14 6 L19 16" stroke="#34d399" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M3 16 L19 16" stroke="#6ee7b7" strokeWidth="1" strokeLinecap="round" opacity="0.5" />
        <circle cx="11" cy="13" r="2" fill="#34d399" />
      </svg>
    ),
    summary: 'Wasserstein Distance (also called Earth Mover\'s Distance) calculates the minimum "work" required to transform one probability distribution into another. It is especially sensitive to mean shifts and tail behaviour.',
    detail: 'DriftWatch calls scipy\'s wasserstein_distance function on the raw feature values (not binned), which gives it access to the full continuous shape of both distributions. The raw distance is then normalised by the standard deviation of the reference distribution, making it scale-invariant across features with very different value ranges. A normalised Wasserstein distance above 0.2 triggers a flag. This method tends to catch gradual mean drift that other methods miss until the shift becomes large.',
  },
]

function CodeBlock({ children, label }) {
  return (
    <div style={{ borderRadius: '10px', overflow: 'hidden', border: '1px solid rgba(129,140,248,0.15)' }}>
      {label && (
        <div style={{ background: 'rgba(15,20,40,0.8)', padding: '8px 14px', borderBottom: '1px solid rgba(129,140,248,0.1)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#f87171', display: 'inline-block' }} />
          <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#fbbf24', display: 'inline-block' }} />
          <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#34d399', display: 'inline-block' }} />
          <span style={{ marginLeft: '6px', fontSize: '11px', color: '#64748b', fontFamily: 'JetBrains Mono, monospace' }}>{label}</span>
        </div>
      )}
      <pre style={{
        background: 'rgba(8,12,28,0.9)',
        padding: '16px 18px',
        margin: 0,
        fontSize: '12px',
        lineHeight: '1.7',
        color: '#cbd5e1',
        fontFamily: 'JetBrains Mono, monospace',
        overflowX: 'auto',
        whiteSpace: 'pre',
      }}>
        {children}
      </pre>
    </div>
  )
}

function SectionTitle({ number, title, subtitle }) {
  return (
    <div style={{ marginBottom: '32px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '8px' }}>
        <span style={{
          width: '32px', height: '32px', borderRadius: '8px', flexShrink: 0,
          background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '13px', fontWeight: 700, color: '#fff',
          fontFamily: 'JetBrains Mono, monospace',
        }}>
          {number}
        </span>
        <h2 style={{ fontSize: '22px', fontWeight: 700, color: '#e2e8f0', margin: 0 }}>{title}</h2>
      </div>
      {subtitle && <p style={{ fontSize: '14px', color: '#64748b', marginLeft: '46px' }}>{subtitle}</p>}
    </div>
  )
}

function Card({ children, style }) {
  return (
    <div style={{
      borderRadius: '14px',
      background: 'linear-gradient(160deg, rgba(18,24,48,0.85) 0%, rgba(22,31,56,0.75) 100%)',
      border: '1px solid rgba(129,140,248,0.14)',
      backdropFilter: 'blur(10px)',
      boxShadow: '0 4px 32px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.03)',
      ...style,
    }}>
      {children}
    </div>
  )
}

export default function AboutPage() {
  return (
    <div style={{ color: '#e2e8f0' }}>
      {/* Hero */}
      <section style={{
        padding: '64px 0 72px',
        position: 'relative',
        overflow: 'hidden',
        borderBottom: '1px solid rgba(129,140,248,0.1)',
        marginBottom: '64px',
      }}>
        <div style={{
          position: 'absolute', inset: 0,
          background: 'radial-gradient(ellipse 80% 60% at 50% -20%, rgba(99,102,241,0.12) 0%, transparent 70%)',
          pointerEvents: 'none',
        }} />
        <div style={{ textAlign: 'center', position: 'relative' }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: '8px',
            background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.25)',
            borderRadius: '99px', padding: '5px 14px', marginBottom: '24px',
            fontSize: '12px', color: '#818cf8', fontWeight: 500,
          }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#818cf8', display: 'inline-block' }} />
            Open Source ML Observability
          </div>
          <h1 style={{
            fontSize: '52px', fontWeight: 800, lineHeight: 1.1,
            background: 'linear-gradient(135deg, #e2e8f0 0%, #818cf8 50%, #a78bfa 100%)',
            WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
            marginBottom: '20px', letterSpacing: '-0.02em',
          }}>
            DriftWatch
          </h1>
          <p style={{ fontSize: '18px', color: '#94a3b8', maxWidth: '580px', margin: '0 auto 32px', lineHeight: 1.7 }}>
            A production ML observability platform that monitors your deployed models for
            data drift, prediction drift, and feature health degradation, in real time.
          </p>
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
            {['4 detection methods', 'Consensus flagging', 'AWS native', 'REST API'].map((tag) => (
              <span key={tag} style={{
                padding: '6px 14px', borderRadius: '99px', fontSize: '12px', fontWeight: 500,
                background: 'rgba(30,38,70,0.8)', border: '1px solid rgba(99,102,241,0.2)', color: '#94a3b8',
              }}>
                {tag}
              </span>
            ))}
          </div>
        </div>
      </section>

      <div style={{ maxWidth: '900px', margin: '0 auto', padding: '0 24px' }}>

        {/* The problem */}
        <section style={{ marginBottom: '72px' }}>
          <SectionTitle number="01" title="The Problem with Deployed Models" />
          <Card style={{ padding: '32px' }}>
            <p style={{ fontSize: '15px', lineHeight: 1.8, color: '#cbd5e1', marginBottom: '16px' }}>
              A model that hits 94% accuracy on your validation set can quietly slide to 80% in
              production within weeks. It happens because the real world keeps moving. Customer
              behaviour shifts. Upstream pipelines change their schema. Seasonal patterns come
              and go. New market conditions reshape what the data looks like.
            </p>
            <p style={{ fontSize: '15px', lineHeight: 1.8, color: '#cbd5e1', marginBottom: '16px' }}>
              None of those changes trigger an alarm on their own. Your model just starts
              making worse predictions, and unless someone is watching the right metrics,
              nobody notices until the damage shows up in business outcomes weeks later.
            </p>
            <p style={{ fontSize: '15px', lineHeight: 1.8, color: '#cbd5e1', margin: 0 }}>
              DriftWatch is the watchdog. It continuously compares the data your model receives
              today against the distribution it was trained on, using four independent statistical
              tests. When enough of those tests agree that something has changed, it raises an
              alert before your accuracy has time to degrade.
            </p>
          </Card>
        </section>

        {/* Detection methods */}
        <section style={{ marginBottom: '72px' }}>
          <SectionTitle
            number="02"
            title="Detection Methods"
            subtitle="DriftWatch runs four independent tests on every monitored feature. Each catches different types of distributional change."
          />
          <div style={{ display: 'grid', gap: '16px' }}>
            {METHODS.map((m) => (
              <Card key={m.name} style={{ padding: '24px 28px', borderColor: m.border }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px' }}>
                  <div style={{
                    width: '44px', height: '44px', borderRadius: '10px', flexShrink: 0,
                    background: m.bg, border: `1px solid ${m.border}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    {m.icon}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px', flexWrap: 'wrap' }}>
                      <h3 style={{ fontSize: '16px', fontWeight: 700, color: m.color, margin: 0 }}>{m.name}</h3>
                      <span style={{ fontSize: '13px', color: '#64748b' }}>{m.full}</span>
                      <span style={{
                        marginLeft: 'auto', padding: '2px 10px', borderRadius: '99px',
                        background: m.bg, border: `1px solid ${m.border}`,
                        fontSize: '11px', color: m.color, fontFamily: 'JetBrains Mono, monospace', fontWeight: 600, flexShrink: 0,
                      }}>
                        {m.threshold}
                      </span>
                    </div>
                    <p style={{ fontSize: '13px', color: '#94a3b8', lineHeight: 1.7, marginBottom: '10px' }}>{m.summary}</p>
                    <p style={{ fontSize: '13px', color: '#64748b', lineHeight: 1.7, margin: 0 }}>{m.detail}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* Consensus flagging */}
        <section style={{ marginBottom: '72px' }}>
          <SectionTitle number="03" title="Consensus Flagging" />
          <Card style={{ padding: '28px 32px' }}>
            <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
              <div style={{
                flexShrink: 0, width: '48px', height: '48px', borderRadius: '12px',
                background: 'rgba(99,102,241,0.12)', border: '1px solid rgba(99,102,241,0.3)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '22px', fontWeight: 800, color: '#818cf8',
                fontFamily: 'JetBrains Mono, monospace',
              }}>
                2/4
              </div>
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#e2e8f0', marginBottom: '12px' }}>
                  A feature is only flagged when at least two methods agree
                </h3>
                <p style={{ fontSize: '14px', color: '#94a3b8', lineHeight: 1.75, marginBottom: '12px' }}>
                  Running four statistical tests on the same feature raises the risk of false positives.
                  Each test has its own sensitivities and edge cases. PSI might be thrown off by a shift
                  in bucket boundaries. The KS test might react to an outlier-heavy sample. JS divergence
                  might pick up noise in a low-count feature. Relying on any single test would mean
                  more alerts than your team can act on.
                </p>
                <p style={{ fontSize: '14px', color: '#94a3b8', lineHeight: 1.75, margin: 0 }}>
                  DriftWatch requires a minimum of two methods to independently flag the same feature
                  before escalating it as drifted. This consensus rule cuts down on noise while still
                  being sensitive enough to catch genuine drift early, because real distributional
                  shifts tend to show up across multiple tests at once.
                </p>
              </div>
            </div>

            {/* Health state legend */}
            <div style={{ marginTop: '24px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
              {[
                { label: 'Healthy', desc: '0 features with consensus drift', color: '#34d399', bg: 'rgba(16,185,129,0.08)', border: 'rgba(16,185,129,0.25)' },
                { label: 'Degraded', desc: '1 to 30% of features drifted', color: '#fbbf24', bg: 'rgba(245,158,11,0.08)', border: 'rgba(245,158,11,0.25)' },
                { label: 'Critical', desc: 'More than 30% of features drifted', color: '#f87171', bg: 'rgba(239,68,68,0.08)', border: 'rgba(239,68,68,0.25)' },
              ].map((s) => (
                <div key={s.label} style={{ padding: '14px 16px', borderRadius: '10px', background: s.bg, border: `1px solid ${s.border}` }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '5px' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: s.color, flexShrink: 0 }} />
                    <span style={{ fontSize: '13px', fontWeight: 600, color: s.color }}>{s.label}</span>
                  </div>
                  <p style={{ fontSize: '12px', color: '#64748b', margin: 0 }}>{s.desc}</p>
                </div>
              ))}
            </div>
          </Card>
        </section>

        {/* API Reference */}
        <section style={{ marginBottom: '72px' }}>
          <SectionTitle
            number="04"
            title="API Reference"
            subtitle="DriftWatch is fully API-driven. Every operation is a plain HTTP request. No SDK required."
          />

          <div style={{ display: 'grid', gap: '24px' }}>

            {/* Register a model */}
            <Card style={{ padding: '24px 28px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                <span style={{ padding: '2px 8px', borderRadius: '5px', background: 'rgba(99,102,241,0.15)', color: '#818cf8', fontSize: '11px', fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>POST</span>
                <code style={{ fontSize: '13px', color: '#e2e8f0', fontFamily: 'JetBrains Mono, monospace' }}>/models</code>
              </div>
              <p style={{ fontSize: '13px', color: '#64748b', marginBottom: '16px' }}>
                Register a new model. You supply the model name, type, feature list, and a reference
                dataset. That reference dataset becomes the baseline every future monitoring run
                compares against.
              </p>
              <CodeBlock label="request body">
{`{
  "model_name": "fraud_detector_v3",
  "model_type": "classification",
  "feature_names": ["transaction_amount", "hour_of_day", "days_since_last_txn",
                    "card_velocity_7d", "distance_from_home_km"],
  "reference_data": [
    { "transaction_amount": 142.50, "hour_of_day": 14, "days_since_last_txn": 3,
      "card_velocity_7d": 5, "distance_from_home_km": 2.1 },
    ...
  ]
}`}
              </CodeBlock>
              <div style={{ marginTop: '12px' }}>
                <CodeBlock label="response">
{`{
  "model_id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "model_name": "fraud_detector_v3",
  "model_type": "classification",
  "feature_names": ["transaction_amount", "hour_of_day", ...],
  "created_at": "2026-01-15T09:23:11Z"
}`}
                </CodeBlock>
              </div>
            </Card>

            {/* Trigger a monitoring run */}
            <Card style={{ padding: '24px 28px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                <span style={{ padding: '2px 8px', borderRadius: '5px', background: 'rgba(99,102,241,0.15)', color: '#818cf8', fontSize: '11px', fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>POST</span>
                <code style={{ fontSize: '13px', color: '#e2e8f0', fontFamily: 'JetBrains Mono, monospace' }}>/monitor</code>
              </div>
              <p style={{ fontSize: '13px', color: '#64748b', marginBottom: '16px' }}>
                Push a window of current data to trigger a monitoring run. DriftWatch runs all four
                tests on every feature, computes consensus, writes the results to the database,
                and fires an alert to SNS if the model health degrades. The response includes
                per-feature scores for all four methods so you can examine them in your own systems.
              </p>
              <CodeBlock label="request body">
{`{
  "model_id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "current_data": [
    { "transaction_amount": 890.00, "hour_of_day": 2, "days_since_last_txn": 31,
      "card_velocity_7d": 18, "distance_from_home_km": 340.5, "prediction": 1 },
    ...
  ]
}`}
              </CodeBlock>
              <div style={{ marginTop: '12px' }}>
                <CodeBlock label="response">
{`{
  "run_id": "f9e8d7c6-b5a4-3210-fedc-ba9876543210",
  "model_id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "overall_health": "critical",
  "drifted_features": 3,
  "total_features": 5,
  "feature_results": [
    {
      "feature_name": "transaction_amount",
      "psi_score": 0.38,
      "ks_p_value": 0.001,
      "js_divergence": 0.24,
      "wasserstein_normalised": 0.51,
      "methods_flagged": 4,
      "consensus_drift": true
    },
    ...
  ]
}`}
                </CodeBlock>
              </div>
            </Card>

            {/* Other key endpoints */}
            <Card style={{ padding: '24px 28px' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#e2e8f0', marginBottom: '16px' }}>Other Endpoints</h3>
              <div style={{ display: 'grid', gap: '10px' }}>
                {[
                  { method: 'GET', path: '/models', desc: 'List all registered models with metadata and feature names.' },
                  { method: 'GET', path: '/models/{id}/runs/latest', desc: 'Retrieve the most recent monitoring run for a model, including full per-feature drift scores.' },
                  { method: 'GET', path: '/models/{id}/features/{name}/history', desc: 'Time-series of JS divergence scores for a specific feature over up to 30 past runs. Used to power the Drift Trend chart.' },
                  { method: 'GET', path: '/models/{id}/summary', desc: 'High-level health summary: overall status, drift rate over the last 30 days, drifted feature count in the latest run.' },
                  { method: 'GET', path: '/alerts', desc: 'Paginated log of all alerts fired, with severity, model, feature details, and timestamps.' },
                  { method: 'GET', path: '/anomalies/comparison', desc: 'Aggregate per-feature flag counts across all four methods for all registered models. Powers the Detection Method Comparison panel.' },
                ].map((ep) => (
                  <div key={ep.path} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', padding: '10px 12px', borderRadius: '8px', background: 'rgba(15,20,40,0.5)' }}>
                    <span style={{
                      padding: '2px 7px', borderRadius: '4px', flexShrink: 0,
                      background: ep.method === 'GET' ? 'rgba(52,211,153,0.12)' : 'rgba(99,102,241,0.15)',
                      color: ep.method === 'GET' ? '#34d399' : '#818cf8',
                      fontSize: '10px', fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', marginTop: '1px',
                    }}>
                      {ep.method}
                    </span>
                    <div>
                      <code style={{ fontSize: '12px', color: '#e2e8f0', fontFamily: 'JetBrains Mono, monospace', display: 'block', marginBottom: '3px' }}>{ep.path}</code>
                      <span style={{ fontSize: '12px', color: '#64748b' }}>{ep.desc}</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </section>

        {/* Quick Start */}
        <section style={{ marginBottom: '72px' }}>
          <SectionTitle number="05" title="Integration Guide" subtitle="Get your first model monitored in under five minutes." />
          <div style={{ display: 'grid', gap: '16px' }}>
            {[
              {
                step: 1,
                title: 'Collect a reference dataset',
                body: 'Pull a representative sample of the data your model was trained on, or the first few weeks of production data before any known drift event. This becomes your baseline. Aim for at least 1,000 rows per feature. Store it as a list of row objects (dictionaries with feature names as keys).',
              },
              {
                step: 2,
                title: 'Register your model',
                body: 'Send a single POST request to /models with your model name, type (classification or regression), feature list, and reference data. DriftWatch stores the statistical summary of your reference distribution and returns a model_id you will use in every subsequent call.',
              },
              {
                step: 3,
                title: 'Push monitoring windows on a schedule',
                body: 'Every time you want a fresh drift check, POST a window of recent production data to /monitor. A window of 500 to 2,000 rows works well. You can do this from a cron job, an Airflow task, a dbt on-run-end hook, or directly from your model serving code after every N predictions. Include a "prediction" column if you want prediction drift monitoring alongside feature drift.',
              },
              {
                step: 4,
                title: 'Subscribe to alerts',
                body: 'Configure SNS_TOPIC_ARN in your environment variables. DriftWatch publishes a JSON message to that SNS topic whenever a model transitions to degraded or critical health. Subscribe your Slack webhook, PagerDuty endpoint, or email to that topic. The alert payload includes the model name, the specific features that drifted, severity level, and per-method scores.',
              },
              {
                step: 5,
                title: 'Watch the dashboard',
                body: 'Open the DriftWatch dashboard to see the full picture. The Model Health Strip shows current status across all your models at a glance. The Feature Drift Analysis table shows per-feature scores for all four methods and highlights consensus drift in red. The Drift Trend chart shows how JS divergence has moved over the last 30 days for your most volatile features. The Detection Method Comparison panel shows which methods are doing the most flagging, which helps you understand the nature of the drift.',
              },
            ].map((s) => (
              <Card key={s.step} style={{ padding: '20px 24px' }}>
                <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
                  <span style={{
                    width: '28px', height: '28px', borderRadius: '7px', flexShrink: 0,
                    background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '12px', fontWeight: 700, color: '#fff',
                    fontFamily: 'JetBrains Mono, monospace', marginTop: '2px',
                  }}>
                    {s.step}
                  </span>
                  <div>
                    <h4 style={{ fontSize: '14px', fontWeight: 600, color: '#e2e8f0', marginBottom: '8px' }}>{s.title}</h4>
                    <p style={{ fontSize: '13px', color: '#94a3b8', lineHeight: 1.75, margin: 0 }}>{s.body}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* Who is this for */}
        <section style={{ marginBottom: '72px' }}>
          <SectionTitle number="06" title="Who Should Use DriftWatch" />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
            {[
              {
                role: 'ML Engineers',
                desc: 'You deploy models and own them in production. DriftWatch gives you a single place to know if any model is operating outside its training distribution, without having to build custom monitoring scripts per project.',
              },
              {
                role: 'Data Scientists',
                desc: 'You built the model and understand its sensitivities. DriftWatch lets you define which features matter most and set a reference dataset that reflects your training conditions precisely.',
              },
              {
                role: 'MLOps Teams',
                desc: 'You manage dozens of models across multiple teams. DriftWatch registers them all through a single API, surfaces health status in one dashboard, and routes alerts through SNS to whatever tooling your team already uses.',
              },
              {
                role: 'Platform Teams',
                desc: 'You run the infrastructure. DriftWatch runs on AWS Lambda behind API Gateway, costs nothing when idle, and scales automatically. The EventBridge integration means daily monitoring runs happen with no servers to manage.',
              },
            ].map((p) => (
              <Card key={p.role} style={{ padding: '22px 24px' }}>
                <h4 style={{ fontSize: '14px', fontWeight: 700, color: '#818cf8', marginBottom: '10px' }}>{p.role}</h4>
                <p style={{ fontSize: '13px', color: '#94a3b8', lineHeight: 1.75, margin: 0 }}>{p.desc}</p>
              </Card>
            ))}
          </div>
        </section>

        {/* Architecture */}
        <section style={{ marginBottom: '72px' }}>
          <SectionTitle number="07" title="Architecture" subtitle="DriftWatch is designed for AWS but works locally without any cloud credentials." />
          <Card style={{ padding: '28px 32px' }}>
            <div style={{ display: 'grid', gap: '12px' }}>
              {[
                { layer: 'API Layer', detail: 'FastAPI application deployed on AWS Lambda via Mangum. API Gateway routes all HTTP traffic to the Lambda function. Works identically on a local uvicorn server for development.' },
                { layer: 'Database', detail: 'PostgreSQL on Amazon RDS stores model registrations, monitoring run results, feature drift scores, prediction drift results, and the alert log. SQLAlchemy 2.0 ORM with connection pooling.' },
                { layer: 'Reference Data', detail: 'Reference datasets are stored in Amazon S3 under a structured key prefix (reference/{model_name}/). The Lambda handler reads these on each scheduled monitoring run.' },
                { layer: 'Alerting', detail: 'When a monitoring run produces degraded or critical health, DriftWatch publishes a structured JSON message to an Amazon SNS topic. You subscribe whatever downstream system you want to that topic.' },
                { layer: 'Scheduling', detail: 'An Amazon EventBridge rule triggers a daily monitoring run at 08:00 UTC for every registered model, pulling current data from S3 automatically. A single top-level dispatcher in lambda_handler.py routes EventBridge events to the scheduled monitor and all other traffic to Mangum.' },
                { layer: 'Local Dev', detail: 'mock_server.py starts a standalone FastAPI server on port 8001 with two pre-registered models and 30 days of pre-computed monitoring history. The frontend Vite proxy routes /mock/* to that server and /api/* to the real backend on port 8000. No AWS credentials or database needed.' },
              ].map((item) => (
                <div key={item.layer} style={{ display: 'flex', gap: '16px', padding: '12px 14px', borderRadius: '8px', background: 'rgba(15,20,40,0.5)' }}>
                  <span style={{
                    flexShrink: 0, width: '110px', fontSize: '12px', fontWeight: 600,
                    color: '#818cf8', paddingTop: '1px',
                  }}>
                    {item.layer}
                  </span>
                  <p style={{ fontSize: '13px', color: '#94a3b8', lineHeight: 1.7, margin: 0 }}>{item.detail}</p>
                </div>
              ))}
            </div>
          </Card>
        </section>

      </div>
    </div>
  )
}
