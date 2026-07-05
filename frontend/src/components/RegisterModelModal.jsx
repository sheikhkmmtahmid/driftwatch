import { useState, useCallback, useRef } from 'react'


function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/)
  if (lines.length < 2) return { headers: [], rows: [] }

  const splitLine = (line) => {
    const result = []
    let cur = ''
    let inQuotes = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === '"') { inQuotes = !inQuotes; continue }
      if (ch === ',' && !inQuotes) { result.push(cur.trim()); cur = ''; continue }
      cur += ch
    }
    result.push(cur.trim())
    return result
  }

  const headers = splitLine(lines[0])
  const rows = lines.slice(1)
    .map((line) => {
      const vals = splitLine(line)
      return headers.reduce((obj, h, i) => {
        const raw = vals[i] ?? ''
        const num = parseFloat(raw)
        obj[h] = raw === '' ? null : isNaN(num) ? raw : num
        return obj
      }, {})
    })
    .filter((row) => Object.values(row).some((v) => v !== null && v !== ''))

  return { headers, rows }
}

export default function RegisterModelModal({ onClose, onSuccess, apiBase = '/api' }) {
  const [modelName, setModelName]           = useState('')
  const [modelType, setModelType]           = useState('classification')
  const [csvData, setCsvData]               = useState(null)
  const [selectedFeatures, setSelectedFeatures] = useState([])
  const [isDragging, setIsDragging]         = useState(false)
  const [isLoading, setIsLoading]           = useState(false)
  const [error, setError]                   = useState(null)
  const fileRef = useRef(null)

  const handleFile = useCallback((file) => {
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Please upload a .csv file.')
      return
    }
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const { headers, rows } = parseCSV(e.target.result)
        if (headers.length === 0 || rows.length === 0) {
          setError('CSV appears empty or could not be parsed.')
          return
        }
        setCsvData({ headers, rows, fileName: file.name })
        setSelectedFeatures(headers)
        setError(null)
      } catch {
        setError('Failed to parse the CSV. Make sure it is comma-delimited with a header row.')
      }
    }
    reader.readAsText(file)
  }, [])

  const handleDrop = useCallback((e) => {
    e.preventDefault()
    setIsDragging(false)
    handleFile(e.dataTransfer.files[0])
  }, [handleFile])

  const toggleFeature = (col) => {
    setSelectedFeatures((prev) =>
      prev.includes(col) ? prev.filter((f) => f !== col) : [...prev, col]
    )
  }

  const handleSubmit = async () => {
    if (!modelName.trim())            { setError('Model name is required.'); return }
    if (!csvData)                     { setError('Upload a reference CSV first.'); return }
    if (selectedFeatures.length === 0){ setError('Select at least one feature column.'); return }

    setIsLoading(true)
    setError(null)

    const referenceData = csvData.rows.map((row) =>
      selectedFeatures.reduce((obj, f) => { obj[f] = row[f]; return obj }, {})
    )

    try {
      const res = await fetch(`${apiBase}/models`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model_name:     modelName.trim(),
          model_type:     modelType,
          feature_names:  selectedFeatures,
          reference_data: referenceData,
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.detail || `${res.status} ${res.statusText}`)
      onSuccess(body)
    } catch (e) {
      setError(e.message)
    } finally {
      setIsLoading(false)
    }
  }

  const canSubmit = modelName.trim() && csvData && selectedFeatures.length > 0 && !isLoading

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      style={{
        position: 'fixed', inset: 0, zIndex: 200,
        background: 'rgba(4,7,18,0.82)', backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px',
      }}
    >
      <div style={{
        width: '100%', maxWidth: '580px', maxHeight: '92vh', overflowY: 'auto',
        borderRadius: '18px',
        background: 'linear-gradient(160deg, rgba(12,17,38,0.99) 0%, rgba(17,23,50,0.99) 100%)',
        border: '1px solid rgba(129,140,248,0.28)',
        boxShadow: '0 32px 96px rgba(0,0,0,0.7), 0 0 0 1px rgba(129,140,248,0.06)',
        padding: '28px 28px 24px',
      }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '26px' }}>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#e2e8f0', margin: 0, letterSpacing: '-0.01em' }}>
              Register a Model
            </h2>
            <p style={{ fontSize: '13px', color: '#475569', marginTop: '4px' }}>
              Upload your reference CSV and DriftWatch will monitor it from here on.
            </p>
          </div>
          <button
            onClick={onClose}
            style={{
              flexShrink: 0, width: '30px', height: '30px', borderRadius: '7px', cursor: 'pointer',
              background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.15)',
              color: '#64748b', fontSize: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            ✕
          </button>
        </div>

        {/* Model name */}
        <Field label="Model Name">
          <input
            type="text"
            value={modelName}
            onChange={(e) => setModelName(e.target.value)}
            placeholder="e.g. spam_lens_v1"
            onKeyDown={(e) => e.key === 'Enter' && canSubmit && handleSubmit()}
            style={{
              width: '100%', padding: '10px 12px', borderRadius: '8px', fontSize: '13px',
              background: 'rgba(12,17,38,0.8)', border: '1px solid rgba(99,102,241,0.2)',
              color: '#e2e8f0', outline: 'none', boxSizing: 'border-box',
              fontFamily: 'JetBrains Mono, monospace',
              transition: 'border-color 0.2s',
            }}
            onFocus={(e) => (e.target.style.borderColor = 'rgba(129,140,248,0.5)')}
            onBlur={(e) => (e.target.style.borderColor = 'rgba(99,102,241,0.2)')}
          />
        </Field>

        {/* Model type */}
        <Field label="Model Type">
          <div style={{ display: 'flex', gap: '8px' }}>
            {['classification', 'regression'].map((t) => {
              const active = modelType === t
              return (
                <button
                  key={t}
                  onClick={() => setModelType(t)}
                  style={{
                    flex: 1, padding: '9px 0', borderRadius: '8px', fontSize: '13px',
                    fontWeight: active ? 600 : 400, cursor: 'pointer', border: '1px solid',
                    borderColor: active ? 'rgba(129,140,248,0.45)' : 'rgba(99,102,241,0.14)',
                    background: active
                      ? 'linear-gradient(135deg, rgba(99,102,241,0.22), rgba(139,92,246,0.14))'
                      : 'rgba(12,17,38,0.5)',
                    color: active ? '#a5b4fc' : '#64748b',
                    textTransform: 'capitalize', transition: 'all 0.18s',
                  }}
                >
                  {t}
                </button>
              )
            })}
          </div>
        </Field>

        {/* CSV drop zone */}
        <Field label="Reference Data">
          <div
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            style={{
              borderRadius: '10px', padding: '28px 20px', textAlign: 'center', cursor: 'pointer',
              border: `2px dashed ${isDragging ? 'rgba(129,140,248,0.7)' : csvData ? 'rgba(52,211,153,0.45)' : 'rgba(99,102,241,0.22)'}`,
              background: isDragging
                ? 'rgba(99,102,241,0.09)'
                : csvData
                ? 'rgba(16,185,129,0.05)'
                : 'rgba(12,17,38,0.4)',
              transition: 'all 0.2s',
            }}
          >
            <input ref={fileRef} type="file" accept=".csv" style={{ display: 'none' }}
              onChange={(e) => handleFile(e.target.files[0])} />
            {csvData ? (
              <>
                <div style={{ fontSize: '24px', marginBottom: '6px' }}>✓</div>
                <p style={{ fontSize: '13px', color: '#34d399', fontWeight: 600, margin: 0 }}>
                  {csvData.fileName}
                </p>
                <p style={{ fontSize: '12px', color: '#475569', marginTop: '4px' }}>
                  {csvData.rows.length.toLocaleString()} rows · {csvData.headers.length} columns detected · click to replace
                </p>
              </>
            ) : (
              <>
                <div style={{ fontSize: '30px', marginBottom: '8px', opacity: 0.35 }}>📂</div>
                <p style={{ fontSize: '13px', color: '#64748b', margin: 0 }}>
                  Drop your CSV here or{' '}
                  <span style={{ color: '#818cf8', fontWeight: 500 }}>click to browse</span>
                </p>
                <p style={{ fontSize: '11px', color: '#3b4a6a', marginTop: '5px' }}>
                  Use your training set or the first few weeks of production data
                </p>
              </>
            )}
          </div>
        </Field>

        {/* Column selector */}
        {csvData && (
          <Field
            label={`Feature Columns — ${selectedFeatures.length} of ${csvData.headers.length} selected`}
            action={
              <div style={{ display: 'flex', gap: '12px' }}>
                <Pill onClick={() => setSelectedFeatures(csvData.headers)}>Select all</Pill>
                <Pill onClick={() => setSelectedFeatures([])}>Clear</Pill>
              </div>
            }
          >
            <div style={{
              display: 'flex', flexWrap: 'wrap', gap: '7px',
              maxHeight: '148px', overflowY: 'auto', padding: '12px',
              borderRadius: '8px', background: 'rgba(8,12,28,0.55)',
              border: '1px solid rgba(99,102,241,0.12)',
            }}>
              {csvData.headers.map((col) => {
                const on = selectedFeatures.includes(col)
                return (
                  <button
                    key={col}
                    onClick={() => toggleFeature(col)}
                    style={{
                      padding: '4px 11px', borderRadius: '6px', fontSize: '11px',
                      fontFamily: 'JetBrains Mono, monospace', cursor: 'pointer',
                      fontWeight: on ? 600 : 400, transition: 'all 0.15s',
                      border: `1px solid ${on ? 'rgba(129,140,248,0.4)' : 'rgba(99,102,241,0.1)'}`,
                      background: on ? 'rgba(99,102,241,0.16)' : 'rgba(12,17,38,0.6)',
                      color: on ? '#a5b4fc' : '#475569',
                    }}
                  >
                    {col}
                  </button>
                )
              })}
            </div>
            <p style={{ fontSize: '11px', color: '#3b4a6a', marginTop: '7px' }}>
              Deselect ID columns, target labels, timestamps, and any columns that are not model input features.
            </p>
          </Field>
        )}

        {/* Error */}
        {error && (
          <div style={{
            padding: '11px 14px', borderRadius: '8px', marginBottom: '16px',
            background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
            fontSize: '13px', color: '#f87171', lineHeight: 1.5,
          }}>
            {error}
          </div>
        )}

        {/* Actions */}
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '4px' }}>
          <button
            onClick={onClose}
            style={{
              padding: '9px 18px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer',
              background: 'transparent', border: '1px solid rgba(99,102,241,0.18)', color: '#64748b',
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            style={{
              padding: '9px 24px', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
              cursor: canSubmit ? 'pointer' : 'not-allowed',
              background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
              border: 'none', color: '#fff',
              opacity: canSubmit ? 1 : 0.45,
              boxShadow: canSubmit ? '0 4px 18px rgba(99,102,241,0.4)' : 'none',
              transition: 'opacity 0.2s, box-shadow 0.2s',
            }}
          >
            {isLoading ? 'Registering...' : 'Register Model'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Field({ label, children, action }) {
  return (
    <div style={{ marginBottom: '18px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '7px' }}>
        <label style={{ fontSize: '12px', fontWeight: 500, color: '#94a3b8', letterSpacing: '0.02em' }}>
          {label}
        </label>
        {action}
      </div>
      {children}
    </div>
  )
}

function Pill({ onClick, children }) {
  return (
    <button
      onClick={onClick}
      style={{
        fontSize: '11px', color: '#818cf8', background: 'none', border: 'none',
        cursor: 'pointer', padding: 0, fontWeight: 500,
      }}
    >
      {children}
    </button>
  )
}
