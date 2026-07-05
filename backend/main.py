"""
DriftWatch FastAPI backend.

All AWS calls are gated on environment configuration so the app starts cleanly
in local dev (where only the database is required).
"""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv()

from backend.alerting import (
    determine_alert_type_and_severity,
    send_critical_health_alert,
    send_feature_drift_alert,
    send_prediction_drift_alert,
)
from backend.database import get_session, init_db
from backend.drift_detection import run_drift_detection
from backend.ingestion import (
    fetch_reference_data_from_s3,
    parse_current_payload,
    parse_predictions_from_payload,
)
from backend.models_db import AlertLog, FeatureDriftResult, Model, MonitoringRun, PredictionDriftResult
from backend.prediction_drift import detect_prediction_drift


app = FastAPI(
    title="DriftWatch",
    description="Production ML model observability and drift monitoring platform",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "*").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    init_db()


# ── Pydantic schemas ──────────────────────────────────────────────────────────

class ModelRegisterRequest(BaseModel):
    model_name: str = Field(..., min_length=1, max_length=255)
    model_type: str = Field(..., pattern="^(classification|regression)$")
    feature_names: list[str] = Field(..., min_length=1)
    reference_dataset_s3_key: str | None = None


class MonitorRequest(BaseModel):
    model_id: str
    current_data: list[dict[str, Any]] = Field(..., min_length=1)
    prediction_column: str | None = "prediction"
    reference_predictions: list[float] | None = None
    # Inline reference data — used when S3 is not configured (local dev).
    # If provided, takes precedence over the S3 key stored at registration time.
    reference_data: list[dict[str, Any]] | None = None


# ── Health ────────────────────────────────────────────────────────────────────

@app.get("/health")
def health_check():
    return {"status": "ok", "timestamp": datetime.utcnow().isoformat()}


# ── Models ────────────────────────────────────────────────────────────────────

@app.get("/models")
def list_models():
    with get_session() as session:
        models = session.query(Model).order_by(Model.created_at.desc()).all()
        return [
            {
                "model_id": m.model_id,
                "model_name": m.model_name,
                "model_type": m.model_type,
                "feature_names": m.feature_names,
                "reference_dataset_s3_key": m.reference_dataset_s3_key,
                "created_at": m.created_at.isoformat(),
            }
            for m in models
        ]


@app.post("/models", status_code=201)
def register_model(req: ModelRegisterRequest):
    with get_session() as session:
        existing = session.query(Model).filter(Model.model_name == req.model_name).first()
        if existing:
            raise HTTPException(status_code=409, detail=f"Model '{req.model_name}' already exists")

        model = Model(
            model_id=str(uuid.uuid4()),
            model_name=req.model_name,
            model_type=req.model_type,
            feature_names=req.feature_names,
            reference_dataset_s3_key=req.reference_dataset_s3_key,
            created_at=datetime.utcnow(),
        )
        session.add(model)
        session.flush()
        return {
            "model_id": model.model_id,
            "model_name": model.model_name,
            "model_type": model.model_type,
            "created_at": model.created_at.isoformat(),
        }


# ── Runs ──────────────────────────────────────────────────────────────────────

@app.get("/models/{model_id}/runs")
def list_runs(
    model_id: str,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    with get_session() as session:
        _require_model(session, model_id)
        offset = (page - 1) * page_size
        total = session.query(MonitoringRun).filter(MonitoringRun.model_id == model_id).count()
        runs = (
            session.query(MonitoringRun)
            .filter(MonitoringRun.model_id == model_id)
            .order_by(MonitoringRun.run_timestamp.desc())
            .offset(offset)
            .limit(page_size)
            .all()
        )
        return {
            "total": total,
            "page": page,
            "page_size": page_size,
            "runs": [_serialize_run(r) for r in runs],
        }


@app.get("/models/{model_id}/runs/latest")
def latest_run(model_id: str):
    with get_session() as session:
        _require_model(session, model_id)
        run = (
            session.query(MonitoringRun)
            .filter(
                MonitoringRun.model_id == model_id,
                MonitoringRun.status == "completed",
            )
            .order_by(MonitoringRun.run_timestamp.desc())
            .first()
        )
        if not run:
            raise HTTPException(status_code=404, detail="No completed runs found for this model")

        feature_results = (
            session.query(FeatureDriftResult)
            .filter(FeatureDriftResult.run_id == run.run_id)
            .all()
        )
        pred_results = (
            session.query(PredictionDriftResult)
            .filter(PredictionDriftResult.run_id == run.run_id)
            .all()
        )

        return {
            **_serialize_run(run),
            "feature_results": [_serialize_feature_result(fr) for fr in feature_results],
            "prediction_results": [_serialize_pred_result(pr) for pr in pred_results],
        }


# ── Feature history ───────────────────────────────────────────────────────────

@app.get("/models/{model_id}/features/{feature_name}/history")
def feature_history(
    model_id: str,
    feature_name: str,
    limit: int = Query(30, ge=1, le=90),
):
    with get_session() as session:
        _require_model(session, model_id)
        rows = (
            session.query(FeatureDriftResult, MonitoringRun.run_timestamp)
            .join(MonitoringRun, FeatureDriftResult.run_id == MonitoringRun.run_id)
            .filter(
                MonitoringRun.model_id == model_id,
                FeatureDriftResult.feature_name == feature_name,
                MonitoringRun.status == "completed",
            )
            .order_by(MonitoringRun.run_timestamp.asc())
            .limit(limit)
            .all()
        )
        return [
            {
                "run_timestamp": ts.isoformat(),
                "psi_score": fr.psi_score,
                "ks_statistic": fr.ks_statistic,
                "ks_p_value": fr.ks_p_value,
                "js_divergence": fr.js_divergence,
                "wasserstein_normalised": fr.wasserstein_normalised,
                "consensus_drift": fr.consensus_drift,
            }
            for fr, ts in rows
        ]


# ── Summary ───────────────────────────────────────────────────────────────────

@app.get("/models/{model_id}/summary")
def model_summary(model_id: str):
    with get_session() as session:
        model = _require_model(session, model_id)

        since = datetime.utcnow() - timedelta(days=30)
        recent_runs = (
            session.query(MonitoringRun)
            .filter(
                MonitoringRun.model_id == model_id,
                MonitoringRun.status == "completed",
                MonitoringRun.run_timestamp >= since,
            )
            .all()
        )

        total_runs = len(recent_runs)
        runs_with_drift = sum(1 for r in recent_runs if r.drifted_features > 0)
        drift_rate = runs_with_drift / total_runs * 100 if total_runs else 0.0

        latest = (
            session.query(MonitoringRun)
            .filter(MonitoringRun.model_id == model_id, MonitoringRun.status == "completed")
            .order_by(MonitoringRun.run_timestamp.desc())
            .first()
        )

        # Most drifted features = highest mean JS across recent runs
        if recent_runs:
            run_ids = [r.run_id for r in recent_runs]
            from sqlalchemy import func
            top_features = (
                session.query(
                    FeatureDriftResult.feature_name,
                    func.avg(FeatureDriftResult.js_divergence).label("avg_js"),
                    func.count().label("drift_count"),
                )
                .filter(
                    FeatureDriftResult.run_id.in_(run_ids),
                    FeatureDriftResult.consensus_drift == True,
                )
                .group_by(FeatureDriftResult.feature_name)
                .order_by(func.avg(FeatureDriftResult.js_divergence).desc())
                .limit(5)
                .all()
            )
            most_drifted = [
                {"feature_name": f, "avg_js": round(float(js), 4), "drift_count": cnt}
                for f, js, cnt in top_features
            ]
        else:
            most_drifted = []

        return {
            "model_id": model_id,
            "model_name": model.model_name,
            "model_type": model.model_type,
            "overall_health": latest.overall_health if latest else "healthy",
            "total_runs_30d": total_runs,
            "drift_rate_30d_pct": round(drift_rate, 2),
            "last_run_timestamp": latest.run_timestamp.isoformat() if latest else None,
            "most_drifted_features": most_drifted,
            # Actual counts from the latest completed run for the health strip display
            "drifted_features_latest": latest.drifted_features if latest else 0,
            "total_features_latest": latest.total_features if latest else len(model.feature_names),
        }


# ── Monitor (trigger a run) ───────────────────────────────────────────────────

@app.post("/monitor")
def trigger_monitoring_run(req: MonitorRequest):
    with get_session() as session:
        model = _require_model(session, req.model_id)

        # Parse current data
        try:
            current_columns = parse_current_payload(req.current_data, model.feature_names)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc))

        # Fetch reference data — prefer S3, fall back to inline payload
        reference_columns: dict[str, list[float]] | None = None
        if model.reference_dataset_s3_key:
            try:
                reference_columns = fetch_reference_data_from_s3(model.reference_dataset_s3_key)
            except RuntimeError as exc:
                raise HTTPException(status_code=502, detail=str(exc))

        if not reference_columns and req.reference_data:
            try:
                reference_columns = parse_current_payload(req.reference_data, model.feature_names)
            except ValueError as exc:
                raise HTTPException(status_code=422, detail=str(exc))

        if not reference_columns:
            raise HTTPException(
                status_code=422,
                detail="No reference dataset available. Upload a reference CSV to S3 first.",
            )

        # Create run record
        run = MonitoringRun(
            run_id=str(uuid.uuid4()),
            model_id=model.model_id,
            run_timestamp=datetime.utcnow(),
            status="running",
            total_features=len(model.feature_names),
        )
        session.add(run)
        session.flush()

        # Feature drift
        feature_scores = run_drift_detection(
            model.feature_names, reference_columns, current_columns
        )
        drifted_count = 0
        feature_rows = []
        for fs in feature_scores:
            row = FeatureDriftResult(
                result_id=str(uuid.uuid4()),
                run_id=run.run_id,
                feature_name=fs.feature_name,
                psi_score=fs.psi_score,
                ks_statistic=fs.ks_statistic,
                ks_p_value=fs.ks_p_value,
                js_divergence=fs.js_divergence,
                wasserstein_normalised=fs.wasserstein_normalised,
                methods_flagged=fs.methods_flagged,
                consensus_drift=fs.consensus_drift,
                reference_mean=fs.reference_mean,
                reference_std=fs.reference_std,
                current_mean=fs.current_mean,
                current_std=fs.current_std,
            )
            session.add(row)
            feature_rows.append(row)
            if fs.consensus_drift:
                drifted_count += 1
                alert_type, severity = determine_alert_type_and_severity(fs)
                alert = AlertLog(
                    alert_id=str(uuid.uuid4()),
                    run_id=run.run_id,
                    model_id=model.model_id,
                    alert_type=alert_type,
                    severity=severity,
                    message=(
                        f"Feature '{fs.feature_name}' drifted ({fs.methods_flagged}/4 methods): "
                        f"PSI={fs.psi_score:.4f}, JS={fs.js_divergence:.4f}, "
                        f"WD={fs.wasserstein_normalised:.4f}"
                    ),
                    sent_at=datetime.utcnow(),
                )
                session.add(alert)
                send_feature_drift_alert(model.model_id, model.model_name, run.run_id, fs)

        # Prediction drift
        prediction_drift_detected = False
        pred_rows = []
        current_preds = parse_predictions_from_payload(req.current_data, req.prediction_column or "prediction")
        if current_preds and req.reference_predictions:
            pred_scores = detect_prediction_drift(
                model.model_type, req.reference_predictions, current_preds
            )
            for ps in pred_scores:
                pred_row = PredictionDriftResult(
                    pred_result_id=str(uuid.uuid4()),
                    run_id=run.run_id,
                    model_type=ps.model_type,
                    metric_name=ps.metric_name,
                    reference_value=ps.reference_value,
                    current_value=ps.current_value,
                    delta_pct=ps.delta_pct,
                    flagged=ps.flagged,
                )
                session.add(pred_row)
                pred_rows.append(pred_row)
                if ps.flagged:
                    prediction_drift_detected = True
                    pred_alert = AlertLog(
                        alert_id=str(uuid.uuid4()),
                        run_id=run.run_id,
                        model_id=model.model_id,
                        alert_type="prediction_drift",
                        severity="warning",
                        message=(
                            f"Prediction drift on '{ps.metric_name}': "
                            f"ref={ps.reference_value:.4f}, cur={ps.current_value:.4f}, "
                            f"Δ={ps.delta_pct:+.1f}%"
                        ),
                        sent_at=datetime.utcnow(),
                    )
                    session.add(pred_alert)
                    send_prediction_drift_alert(model.model_id, model.model_name, run.run_id, ps)

        # Determine overall health
        drift_rate = drifted_count / len(feature_scores) if feature_scores else 0.0
        if drift_rate >= 0.5 or prediction_drift_detected:
            overall_health = "critical"
        elif drift_rate >= 0.2:
            overall_health = "degraded"
        else:
            overall_health = "healthy"

        if overall_health == "critical":
            send_critical_health_alert(
                model.model_id, model.model_name, run.run_id, drifted_count, len(feature_scores)
            )
            critical_alert = AlertLog(
                alert_id=str(uuid.uuid4()),
                run_id=run.run_id,
                model_id=model.model_id,
                alert_type="critical_health",
                severity="critical",
                message=(
                    f"Model '{model.model_name}' health is critical: "
                    f"{drifted_count}/{len(feature_scores)} features drifted"
                ),
                sent_at=datetime.utcnow(),
            )
            session.add(critical_alert)

        run.status = "completed"
        run.total_features = len(feature_scores)
        run.drifted_features = drifted_count
        run.prediction_drift_detected = prediction_drift_detected
        run.overall_health = overall_health

        return {
            **_serialize_run(run),
            "feature_results": [_serialize_feature_result(fr) for fr in feature_rows],
            "prediction_results": [_serialize_pred_result(pr) for pr in pred_rows],
        }


# ── Alerts ────────────────────────────────────────────────────────────────────

@app.get("/alerts")
def list_alerts(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    model_id: str | None = None,
):
    with get_session() as session:
        query = session.query(AlertLog, Model.model_name).join(
            Model, AlertLog.model_id == Model.model_id
        )
        if model_id:
            query = query.filter(AlertLog.model_id == model_id)

        total = query.count()
        offset = (page - 1) * page_size
        rows = query.order_by(AlertLog.sent_at.desc()).offset(offset).limit(page_size).all()

        return {
            "total": total,
            "page": page,
            "page_size": page_size,
            "alerts": [
                {
                    "alert_id": a.alert_id,
                    "run_id": a.run_id,
                    "model_id": a.model_id,
                    "model_name": name,
                    "alert_type": a.alert_type,
                    "severity": a.severity,
                    "message": a.message,
                    "sent_at": a.sent_at.isoformat(),
                }
                for a, name in rows
            ],
        }


# ── Anomaly comparison ────────────────────────────────────────────────────────

@app.get("/anomalies/comparison")
def anomalies_comparison():
    """
    Returns per-feature detection counts across all four methods and the
    consensus agreement rate. Useful for the model comparison bar chart.
    """
    with get_session() as session:
        from sqlalchemy import case, func

        # Use case() instead of boolean.cast() — portable across PostgreSQL versions
        # and avoids the SQLAlchemy BinaryExpression.cast() pitfall.
        _psi_flag = case((FeatureDriftResult.psi_score > 0.2, 1), else_=0)
        _ks_flag = case((FeatureDriftResult.ks_p_value < 0.05, 1), else_=0)
        _js_flag = case((FeatureDriftResult.js_divergence > 0.1, 1), else_=0)
        _wass_flag = case((FeatureDriftResult.wasserstein_normalised > 0.2, 1), else_=0)
        _cons_flag = case((FeatureDriftResult.consensus_drift == True, 1), else_=0)

        rows = (
            session.query(
                FeatureDriftResult.feature_name,
                func.count().label("total_runs"),
                func.sum(_psi_flag).label("psi_flags"),
                func.sum(_ks_flag).label("ks_flags"),
                func.sum(_js_flag).label("js_flags"),
                func.sum(_wass_flag).label("wass_flags"),
                func.sum(_cons_flag).label("consensus_flags"),
            )
            .group_by(FeatureDriftResult.feature_name)
            .order_by(func.sum(_cons_flag).desc())
            .all()
        )

        return [
            {
                "feature_name": r.feature_name,
                "total_runs": r.total_runs,
                "psi_flags": int(r.psi_flags or 0),
                "ks_flags": int(r.ks_flags or 0),
                "js_flags": int(r.js_flags or 0),
                "wasserstein_flags": int(r.wass_flags or 0),
                "consensus_flags": int(r.consensus_flags or 0),
                "consensus_rate": round(
                    (r.consensus_flags or 0) / r.total_runs * 100 if r.total_runs else 0.0, 2
                ),
            }
            for r in rows
        ]


# ── Serialisation helpers ─────────────────────────────────────────────────────

def _require_model(session, model_id: str) -> Model:
    model = session.query(Model).filter(Model.model_id == model_id).first()
    if not model:
        raise HTTPException(status_code=404, detail=f"Model '{model_id}' not found")
    return model


def _serialize_run(run: MonitoringRun) -> dict:
    return {
        "run_id": run.run_id,
        "model_id": run.model_id,
        "run_timestamp": run.run_timestamp.isoformat(),
        "status": run.status,
        "total_features": run.total_features,
        "drifted_features": run.drifted_features,
        "prediction_drift_detected": run.prediction_drift_detected,
        "overall_health": run.overall_health,
    }


def _serialize_feature_result(fr: FeatureDriftResult) -> dict:
    return {
        "result_id": fr.result_id,
        "feature_name": fr.feature_name,
        "psi_score": fr.psi_score,
        "ks_statistic": fr.ks_statistic,
        "ks_p_value": fr.ks_p_value,
        "js_divergence": fr.js_divergence,
        "wasserstein_normalised": fr.wasserstein_normalised,
        "methods_flagged": fr.methods_flagged,
        "consensus_drift": fr.consensus_drift,
        "reference_mean": fr.reference_mean,
        "reference_std": fr.reference_std,
        "current_mean": fr.current_mean,
        "current_std": fr.current_std,
    }


def _serialize_pred_result(pr: PredictionDriftResult) -> dict:
    return {
        "pred_result_id": pr.pred_result_id,
        "model_type": pr.model_type,
        "metric_name": pr.metric_name,
        "reference_value": pr.reference_value,
        "current_value": pr.current_value,
        "delta_pct": pr.delta_pct,
        "flagged": pr.flagged,
    }
