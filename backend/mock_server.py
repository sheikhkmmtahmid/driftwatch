"""
DriftWatch mock server — standalone FastAPI app for local dev and HuggingFace deployment.

No AWS credentials, no database, no environment variables required.
Seeded RNG (seed=42) for deterministic, reproducible output.

Two models:
  1. fraud_detector   — classification (fraud detection)
  2. cost_predictor   — regression (cost prediction)

30 days of monitoring history per model with injected drift events:
  - Gradual feature drift starting day 15
  - Sudden prediction drift spike on day 22
  - Recovery by day 28
"""

from __future__ import annotations

import math
import random
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# ── Seeded RNG ────────────────────────────────────────────────────────────────

rng = random.Random(42)


def _rng_float(lo: float, hi: float) -> float:
    return rng.uniform(lo, hi)


def _rng_gauss(mu: float, sigma: float) -> float:
    return rng.gauss(mu, sigma)


# ── Deterministic ID generation ───────────────────────────────────────────────

def _stable_uuid(seed_str: str) -> str:
    """Derive a stable UUID from a string so IDs don't change across restarts."""
    r = random.Random(seed_str)
    return str(uuid.UUID(int=r.getrandbits(128), version=4))


# ── Static model definitions ──────────────────────────────────────────────────

TODAY = datetime.now(timezone.utc).replace(hour=8, minute=0, second=0, microsecond=0)

FRAUD_MODEL_ID = _stable_uuid("fraud_detector")
COST_MODEL_ID = _stable_uuid("cost_predictor")

MODELS = {
    FRAUD_MODEL_ID: {
        "model_id": FRAUD_MODEL_ID,
        "model_name": "fraud_detector",
        "model_type": "classification",
        "feature_names": [
            "transaction_amount",
            "merchant_category",
            "hour_of_day",
            "days_since_last_txn",
            "card_velocity_7d",
            "distance_from_home_km",
        ],
        "reference_dataset_s3_key": "reference/fraud_detector_v1.csv",
        "created_at": (TODAY - timedelta(days=60)).isoformat(),
    },
    COST_MODEL_ID: {
        "model_id": COST_MODEL_ID,
        "model_name": "cost_predictor",
        "model_type": "regression",
        "feature_names": [
            "unit_count",
            "material_grade",
            "supplier_lead_days",
            "defect_rate_pct",
            "transport_distance_km",
            "energy_kwh",
        ],
        "reference_dataset_s3_key": "reference/cost_predictor_v1.csv",
        "created_at": (TODAY - timedelta(days=45)).isoformat(),
    },
}


# ── Drift profile helper ──────────────────────────────────────────────────────

def _drift_factor(day: int) -> float:
    """
    Returns a multiplier [0, 1] that encodes the injected drift narrative:
      - Days 0–14:  stable (near zero drift)
      - Days 15–21: gradual rise
      - Day 22:     spike
      - Days 23–27: elevated, slowly recovering
      - Days 28+:   back to low drift
    """
    if day < 15:
        return _rng_float(0.0, 0.04)
    if day < 22:
        t = (day - 15) / 7.0
        return 0.05 + t * 0.35 + _rng_float(-0.02, 0.02)
    if day == 22:
        return _rng_float(0.65, 0.80)
    if day < 28:
        t = (day - 22) / 6.0
        return 0.65 * (1 - t) + 0.05 * t + _rng_float(-0.02, 0.02)
    return _rng_float(0.0, 0.06)


def _feature_drift_scores(
    feature_name: str,
    day: int,
    base_psi: float = 0.02,
    base_js: float = 0.01,
) -> dict[str, Any]:
    """Generate all four drift scores for a feature, scaled by the day's drift factor."""
    factor = _drift_factor(day)

    psi = max(0.0, base_psi + factor * 0.55 + _rng_float(-0.005, 0.005))
    ks_stat = max(0.0, 0.05 + factor * 0.7 + _rng_float(-0.01, 0.01))
    # KS p-value drops as drift increases
    ks_p = max(1e-6, 0.8 * math.exp(-factor * 10) + _rng_float(-0.01, 0.01))
    js = max(0.0, base_js + factor * 0.45 + _rng_float(-0.005, 0.005))
    wass = max(0.0, 0.05 + factor * 0.6 + _rng_float(-0.01, 0.01))

    methods_flagged = sum([
        psi > 0.2,
        ks_p < 0.05,
        js > 0.1,
        wass > 0.2,
    ])
    consensus = methods_flagged >= 2

    return {
        "result_id": _stable_uuid(f"{feature_name}:{day}:result"),
        "feature_name": feature_name,
        "psi_score": round(psi, 6),
        "ks_statistic": round(ks_stat, 6),
        "ks_p_value": round(ks_p, 6),
        "js_divergence": round(js, 6),
        "wasserstein_normalised": round(wass, 6),
        "methods_flagged": methods_flagged,
        "consensus_drift": consensus,
        "reference_mean": round(_rng_gauss(5.0, 0.1), 4),
        "reference_std": round(abs(_rng_gauss(1.5, 0.05)), 4),
        "current_mean": round(_rng_gauss(5.0 + factor * 2.0, 0.15), 4),
        "current_std": round(abs(_rng_gauss(1.5 + factor * 0.5, 0.08)), 4),
    }


def _prediction_drift_results(model_type: str, day: int, run_id: str) -> list[dict]:
    factor = _drift_factor(day)
    # Prediction spike is sharper than feature drift — centred on day 22
    pred_factor = factor * 1.4 if day == 22 else factor * 0.6

    if model_type == "classification":
        ref_rate = 0.08
        cur_rate = max(0.0, min(1.0, ref_rate + pred_factor * 0.35))
        delta_pct = (cur_rate - ref_rate) / ref_rate * 100 if ref_rate else 0.0
        return [{
            "pred_result_id": _stable_uuid(f"{run_id}:pred:flagging_rate"),
            "model_type": "classification",
            "metric_name": "flagging_rate",
            "reference_value": round(ref_rate, 6),
            "current_value": round(cur_rate, 6),
            "delta_pct": round(delta_pct, 4),
            "flagged": abs(delta_pct) > 20.0,
        }]
    else:
        ref_mean = 4250.0
        cur_mean = ref_mean + pred_factor * 1200
        mean_delta = (cur_mean - ref_mean) / ref_mean * 100

        ref_std = 620.0
        cur_std = ref_std + pred_factor * 380
        std_delta = (cur_std - ref_std) / ref_std * 100

        return [
            {
                "pred_result_id": _stable_uuid(f"{run_id}:pred:mean"),
                "model_type": "regression",
                "metric_name": "predicted_value_mean",
                "reference_value": round(ref_mean, 4),
                "current_value": round(cur_mean, 4),
                "delta_pct": round(mean_delta, 4),
                "flagged": abs(mean_delta) > 15.0,
            },
            {
                "pred_result_id": _stable_uuid(f"{run_id}:pred:std"),
                "model_type": "regression",
                "metric_name": "predicted_value_std",
                "reference_value": round(ref_std, 4),
                "current_value": round(cur_std, 4),
                "delta_pct": round(std_delta, 4),
                "flagged": abs(std_delta) > 25.0,
            },
        ]


def _build_run(model_id: str, model: dict, day: int) -> dict:
    run_id = _stable_uuid(f"{model_id}:run:{day}")
    run_ts = TODAY - timedelta(days=29 - day)

    feature_results = [
        _feature_drift_scores(f, day) for f in model["feature_names"]
    ]
    drifted = sum(1 for f in feature_results if f["consensus_drift"])

    pred_results = _prediction_drift_results(model["model_type"], day, run_id)
    pred_drift = any(p["flagged"] for p in pred_results)

    drift_rate = drifted / len(feature_results) if feature_results else 0.0
    if drift_rate >= 0.5 or pred_drift:
        health = "critical"
    elif drift_rate >= 0.2:
        health = "degraded"
    else:
        health = "healthy"

    return {
        "run_id": run_id,
        "model_id": model_id,
        "run_timestamp": run_ts.isoformat(),
        "status": "completed",
        "total_features": len(feature_results),
        "drifted_features": drifted,
        "prediction_drift_detected": pred_drift,
        "overall_health": health,
        "feature_results": feature_results,
        "prediction_results": pred_results,
    }


# ── Pre-compute all runs at startup ───────────────────────────────────────────
# This makes all list/latest endpoints O(1) lookups rather than O(n) re-generation

_RUNS: dict[str, list[dict]] = {}
for _model_id, _model in MODELS.items():
    _RUNS[_model_id] = [_build_run(_model_id, _model, d) for d in range(30)]


def _alerts_from_runs(model_id: str, model: dict) -> list[dict]:
    alerts = []
    for run in _RUNS[model_id]:
        for fr in run["feature_results"]:
            if fr["consensus_drift"]:
                sev = "critical" if (fr["psi_score"] > 0.2 or fr["methods_flagged"] >= 3) else "warning"
                alerts.append({
                    "alert_id": _stable_uuid(f"{run['run_id']}:{fr['feature_name']}:alert"),
                    "run_id": run["run_id"],
                    "model_id": model_id,
                    "model_name": model["model_name"],
                    "alert_type": "feature_drift",
                    "severity": sev,
                    "message": (
                        f"Feature '{fr['feature_name']}' drifted ({fr['methods_flagged']}/4 methods): "
                        f"PSI={fr['psi_score']:.4f}, JS={fr['js_divergence']:.4f}"
                    ),
                    "sent_at": run["run_timestamp"],
                })
        for pr in run["prediction_results"]:
            if pr["flagged"]:
                alerts.append({
                    "alert_id": _stable_uuid(f"{run['run_id']}:{pr['metric_name']}:alert"),
                    "run_id": run["run_id"],
                    "model_id": model_id,
                    "model_name": model["model_name"],
                    "alert_type": "prediction_drift",
                    "severity": "warning",
                    "message": (
                        f"Prediction drift on '{pr['metric_name']}': "
                        f"ref={pr['reference_value']:.4f}, cur={pr['current_value']:.4f}, "
                        f"Δ={pr['delta_pct']:+.1f}%"
                    ),
                    "sent_at": run["run_timestamp"],
                })
    return sorted(alerts, key=lambda a: a["sent_at"], reverse=True)


_ALERTS: list[dict] = []
for _model_id, _model in MODELS.items():
    _ALERTS.extend(_alerts_from_runs(_model_id, _model))
_ALERTS.sort(key=lambda a: a["sent_at"], reverse=True)


# ── App ───────────────────────────────────────────────────────────────────────

app = FastAPI(
    title="DriftWatch Mock",
    description="Local dev / HuggingFace demo server — no AWS, no database",
    version="1.0.0-mock",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"status": "ok", "mode": "mock", "timestamp": datetime.utcnow().isoformat()}


@app.get("/models")
def list_models():
    return list(MODELS.values())


@app.post("/models", status_code=201)
def register_model(body: dict):
    return {"detail": "Mock server: model registration is read-only. Pre-seeded models are available."}


@app.get("/models/{model_id}/runs")
def list_runs(
    model_id: str,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    if model_id not in MODELS:
        raise HTTPException(status_code=404, detail="Model not found")
    all_runs = _RUNS[model_id]
    total = len(all_runs)
    offset = (page - 1) * page_size
    page_runs = list(reversed(all_runs))[offset: offset + page_size]
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "runs": [{k: v for k, v in r.items() if k not in ("feature_results", "prediction_results")} for r in page_runs],
    }


@app.get("/models/{model_id}/runs/latest")
def latest_run(model_id: str):
    if model_id not in MODELS:
        raise HTTPException(status_code=404, detail="Model not found")
    return _RUNS[model_id][-1]


@app.get("/models/{model_id}/features/{feature_name}/history")
def feature_history(
    model_id: str,
    feature_name: str,
    limit: int = Query(30, ge=1, le=90),
):
    if model_id not in MODELS:
        raise HTTPException(status_code=404, detail="Model not found")
    history = []
    for run in _RUNS[model_id][-limit:]:
        fr = next((f for f in run["feature_results"] if f["feature_name"] == feature_name), None)
        if fr:
            history.append({
                "run_timestamp": run["run_timestamp"],
                "psi_score": fr["psi_score"],
                "ks_statistic": fr["ks_statistic"],
                "ks_p_value": fr["ks_p_value"],
                "js_divergence": fr["js_divergence"],
                "wasserstein_normalised": fr["wasserstein_normalised"],
                "consensus_drift": fr["consensus_drift"],
            })
    return history


@app.get("/models/{model_id}/summary")
def model_summary(model_id: str):
    if model_id not in MODELS:
        raise HTTPException(status_code=404, detail="Model not found")
    model = MODELS[model_id]
    runs = _RUNS[model_id]
    latest = runs[-1]

    runs_with_drift = sum(1 for r in runs if r["drifted_features"] > 0)
    drift_rate = runs_with_drift / len(runs) * 100

    # Aggregate JS divergence per feature
    js_by_feature: dict[str, list[float]] = {}
    for run in runs:
        for fr in run["feature_results"]:
            js_by_feature.setdefault(fr["feature_name"], []).append(fr["js_divergence"])

    most_drifted = sorted(
        [
            {
                "feature_name": fname,
                "avg_js": round(sum(vals) / len(vals), 4),
                "drift_count": sum(1 for v in vals if v > 0.1),
            }
            for fname, vals in js_by_feature.items()
        ],
        key=lambda x: x["avg_js"],
        reverse=True,
    )[:5]

    return {
        "model_id": model_id,
        "model_name": model["model_name"],
        "model_type": model["model_type"],
        "overall_health": latest["overall_health"],
        "total_runs_30d": len(runs),
        "drift_rate_30d_pct": round(drift_rate, 2),
        "last_run_timestamp": latest["run_timestamp"],
        "most_drifted_features": most_drifted,
        "drifted_features_latest": latest["drifted_features"],
        "total_features_latest": latest["total_features"],
    }


class MonitorRequest(BaseModel):
    model_id: str
    current_data: list[dict[str, Any]] = Field(..., min_length=1)
    prediction_column: str | None = "prediction"
    reference_predictions: list[float] | None = None


@app.post("/monitor")
def trigger_monitoring_run(req: MonitorRequest):
    if req.model_id not in MODELS:
        raise HTTPException(status_code=404, detail="Model not found")
    # Return the latest pre-computed run as a realistic immediate response
    return _RUNS[req.model_id][-1]


@app.get("/alerts")
def list_alerts(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    model_id: str | None = None,
):
    filtered = _ALERTS if not model_id else [a for a in _ALERTS if a["model_id"] == model_id]
    total = len(filtered)
    offset = (page - 1) * page_size
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "alerts": filtered[offset: offset + page_size],
    }


@app.get("/anomalies/comparison")
def anomalies_comparison():
    feature_stats: dict[str, dict] = {}

    for model_id, runs in _RUNS.items():
        for run in runs:
            for fr in run["feature_results"]:
                name = fr["feature_name"]
                if name not in feature_stats:
                    feature_stats[name] = {
                        "feature_name": name,
                        "total_runs": 0,
                        "psi_flags": 0,
                        "ks_flags": 0,
                        "js_flags": 0,
                        "wasserstein_flags": 0,
                        "consensus_flags": 0,
                    }
                s = feature_stats[name]
                s["total_runs"] += 1
                if fr["psi_score"] > 0.2:
                    s["psi_flags"] += 1
                if fr["ks_p_value"] < 0.05:
                    s["ks_flags"] += 1
                if fr["js_divergence"] > 0.1:
                    s["js_flags"] += 1
                if fr["wasserstein_normalised"] > 0.2:
                    s["wasserstein_flags"] += 1
                if fr["consensus_drift"]:
                    s["consensus_flags"] += 1

    result = []
    for s in feature_stats.values():
        s["consensus_rate"] = round(
            s["consensus_flags"] / s["total_runs"] * 100 if s["total_runs"] else 0.0, 2
        )
        result.append(s)

    return sorted(result, key=lambda x: x["consensus_flags"], reverse=True)
