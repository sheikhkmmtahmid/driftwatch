import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from backend.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


class Model(Base):
    __tablename__ = "models"

    model_id = Column(String(36), primary_key=True, default=_uuid)
    model_name = Column(String(255), nullable=False, unique=True)
    # "classification" or "regression"
    model_type = Column(String(50), nullable=False)
    feature_names = Column(JSON, nullable=False)
    reference_dataset_s3_key = Column(String(1024), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    runs = relationship("MonitoringRun", back_populates="model", cascade="all, delete-orphan")
    alerts = relationship("AlertLog", back_populates="model", cascade="all, delete-orphan")


class MonitoringRun(Base):
    __tablename__ = "monitoring_runs"

    run_id = Column(String(36), primary_key=True, default=_uuid)
    model_id = Column(String(36), ForeignKey("models.model_id"), nullable=False)
    run_timestamp = Column(DateTime, default=datetime.utcnow, nullable=False)
    # "running" | "completed" | "failed"
    status = Column(String(50), nullable=False, default="running")
    total_features = Column(Integer, nullable=False, default=0)
    drifted_features = Column(Integer, nullable=False, default=0)
    prediction_drift_detected = Column(Boolean, nullable=False, default=False)
    # "healthy" | "degraded" | "critical"
    overall_health = Column(String(50), nullable=False, default="healthy")

    model = relationship("Model", back_populates="runs")
    feature_results = relationship(
        "FeatureDriftResult", back_populates="run", cascade="all, delete-orphan"
    )
    prediction_results = relationship(
        "PredictionDriftResult", back_populates="run", cascade="all, delete-orphan"
    )
    alerts = relationship("AlertLog", back_populates="run", cascade="all, delete-orphan")


class FeatureDriftResult(Base):
    __tablename__ = "feature_drift_results"

    result_id = Column(String(36), primary_key=True, default=_uuid)
    run_id = Column(String(36), ForeignKey("monitoring_runs.run_id"), nullable=False)
    feature_name = Column(String(255), nullable=False)

    psi_score = Column(Float, nullable=False)
    ks_statistic = Column(Float, nullable=False)
    ks_p_value = Column(Float, nullable=False)
    js_divergence = Column(Float, nullable=False)
    wasserstein_normalised = Column(Float, nullable=False)

    # 0–4: how many of the four methods flagged this feature
    methods_flagged = Column(Integer, nullable=False, default=0)
    # True when at least 2 methods agree
    consensus_drift = Column(Boolean, nullable=False, default=False)

    reference_mean = Column(Float, nullable=True)
    reference_std = Column(Float, nullable=True)
    current_mean = Column(Float, nullable=True)
    current_std = Column(Float, nullable=True)

    run = relationship("MonitoringRun", back_populates="feature_results")


class PredictionDriftResult(Base):
    __tablename__ = "prediction_drift_results"

    pred_result_id = Column(String(36), primary_key=True, default=_uuid)
    run_id = Column(String(36), ForeignKey("monitoring_runs.run_id"), nullable=False)
    # mirrors parent model_type for denormalised query convenience
    model_type = Column(String(50), nullable=False)
    # e.g. "flagging_rate" for classification, "predicted_value_mean" for regression
    metric_name = Column(String(255), nullable=False)
    reference_value = Column(Float, nullable=False)
    current_value = Column(Float, nullable=False)
    delta_pct = Column(Float, nullable=False)
    flagged = Column(Boolean, nullable=False, default=False)

    run = relationship("MonitoringRun", back_populates="prediction_results")


class AlertLog(Base):
    __tablename__ = "alerts_log"

    alert_id = Column(String(36), primary_key=True, default=_uuid)
    run_id = Column(String(36), ForeignKey("monitoring_runs.run_id"), nullable=False)
    model_id = Column(String(36), ForeignKey("models.model_id"), nullable=False)
    # "feature_drift" | "prediction_drift" | "critical_health"
    alert_type = Column(String(100), nullable=False)
    # "warning" | "critical"
    severity = Column(String(50), nullable=False)
    message = Column(Text, nullable=False)
    sent_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    run = relationship("MonitoringRun", back_populates="alerts")
    model = relationship("Model", back_populates="alerts")
