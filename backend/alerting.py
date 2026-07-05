"""
SNS alerting for drift events.

One SNS topic is used for all alerts; severity and type are embedded in the message
attributes so subscribers can filter without parsing the message body.
"""

from __future__ import annotations

import json
import os
from datetime import datetime

import boto3
from botocore.exceptions import ClientError, NoCredentialsError

from backend.drift_detection import FeatureDriftScores
from backend.prediction_drift import PredictionDriftScore


_SNS_TOPIC_ARN = os.getenv("SNS_TOPIC_ARN", "")
_AWS_REGION = os.getenv("AWS_REGION", "us-east-1")


def _get_sns_client():
    return boto3.client("sns", region_name=_AWS_REGION)


def _publish(subject: str, message: dict, severity: str, alert_type: str) -> bool:
    """
    Publish a single alert to SNS. Returns True on success, False on failure.
    Errors are logged rather than raised so a failed alert never crashes a monitoring run.
    """
    if not _SNS_TOPIC_ARN:
        # Running locally without SNS configured — log and skip
        print(f"[alerting] SNS_TOPIC_ARN not set, skipping alert: {subject}")
        return False

    client = _get_sns_client()
    try:
        client.publish(
            TopicArn=_SNS_TOPIC_ARN,
            Subject=subject[:100],  # SNS subjects are capped at 100 chars
            Message=json.dumps(message, default=str),
            MessageAttributes={
                "severity": {"DataType": "String", "StringValue": severity},
                "alert_type": {"DataType": "String", "StringValue": alert_type},
            },
        )
        return True
    except ClientError as exc:
        print(f"[alerting] SNS publish failed: {exc.response['Error']['Code']} — {subject}")
        return False
    except NoCredentialsError:
        print("[alerting] AWS credentials not configured, skipping SNS publish")
        return False


def send_feature_drift_alert(
    model_id: str,
    model_name: str,
    run_id: str,
    feature_scores: FeatureDriftScores,
) -> bool:
    """Fire a warning alert for a single drifted feature (consensus drift == True)."""
    # PSI > 0.2 or >= 3 methods flagged escalates to critical
    severity = "critical" if (
        feature_scores.psi_score > 0.2 or feature_scores.methods_flagged >= 3
    ) else "warning"

    subject = f"[DriftWatch {severity.upper()}] Feature drift: {feature_scores.feature_name} — {model_name}"
    message = {
        "alert_type": "feature_drift",
        "severity": severity,
        "model_id": model_id,
        "model_name": model_name,
        "run_id": run_id,
        "feature_name": feature_scores.feature_name,
        "psi_score": feature_scores.psi_score,
        "ks_statistic": feature_scores.ks_statistic,
        "ks_p_value": feature_scores.ks_p_value,
        "js_divergence": feature_scores.js_divergence,
        "wasserstein_normalised": feature_scores.wasserstein_normalised,
        "methods_flagged": feature_scores.methods_flagged,
        "timestamp": datetime.utcnow().isoformat(),
    }
    return _publish(subject, message, severity, "feature_drift")


def send_prediction_drift_alert(
    model_id: str,
    model_name: str,
    run_id: str,
    pred_result: PredictionDriftScore,
) -> bool:
    """Fire an alert when prediction distribution has shifted past threshold."""
    severity = "critical" if abs(pred_result.delta_pct) > 40.0 else "warning"

    subject = (
        f"[DriftWatch {severity.upper()}] Prediction drift: {pred_result.metric_name} — {model_name}"
    )
    message = {
        "alert_type": "prediction_drift",
        "severity": severity,
        "model_id": model_id,
        "model_name": model_name,
        "run_id": run_id,
        "metric_name": pred_result.metric_name,
        "reference_value": pred_result.reference_value,
        "current_value": pred_result.current_value,
        "delta_pct": pred_result.delta_pct,
        "timestamp": datetime.utcnow().isoformat(),
    }
    return _publish(subject, message, severity, "prediction_drift")


def send_critical_health_alert(
    model_id: str,
    model_name: str,
    run_id: str,
    drifted_features: int,
    total_features: int,
) -> bool:
    """Fire a critical alert when overall model health degrades to 'critical'."""
    drift_rate = drifted_features / total_features * 100 if total_features else 0
    subject = f"[DriftWatch CRITICAL] Model health critical: {model_name} ({drift_rate:.0f}% features drifted)"
    message = {
        "alert_type": "critical_health",
        "severity": "critical",
        "model_id": model_id,
        "model_name": model_name,
        "run_id": run_id,
        "drifted_features": drifted_features,
        "total_features": total_features,
        "drift_rate_pct": round(drift_rate, 2),
        "timestamp": datetime.utcnow().isoformat(),
    }
    return _publish(subject, message, "critical", "critical_health")


def determine_alert_type_and_severity(
    feature_scores: FeatureDriftScores,
) -> tuple[str, str]:
    """
    Derive alert type and severity for storing in alerts_log without re-computing.
    Used by the monitoring orchestrator when writing to the DB.
    """
    alert_type = "feature_drift"
    severity = "critical" if (
        feature_scores.psi_score > 0.2 or feature_scores.methods_flagged >= 3
    ) else "warning"
    return alert_type, severity
