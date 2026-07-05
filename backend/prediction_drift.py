"""
Prediction drift detection for classification and regression models.

Classification: tracks the flagging/positive rate (fraction of predictions == 1 or
the dominant class). A large shift indicates the model's decision boundary has moved
relative to incoming data.

Regression: tracks mean and standard deviation of the predicted value distribution.
Both are checked because a model can maintain mean fidelity while losing variance stability.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

import numpy as np


FLAGGING_RATE_THRESHOLD_PCT = 20.0   # percent change in positive rate
REGRESSION_MEAN_THRESHOLD_PCT = 15.0
REGRESSION_STD_THRESHOLD_PCT = 25.0


@dataclass
class PredictionDriftScore:
    model_type: str
    metric_name: str
    reference_value: float
    current_value: float
    delta_pct: float
    flagged: bool


def _delta_pct(reference: float, current: float) -> float:
    """Signed percentage change from reference to current. Returns 0 for zero reference."""
    if abs(reference) < 1e-9:
        return 0.0
    return round((current - reference) / abs(reference) * 100.0, 4)


def detect_classification_prediction_drift(
    reference_predictions: Sequence[int | float],
    current_predictions: Sequence[int | float],
) -> list[PredictionDriftScore]:
    """
    For binary classification: monitor the positive-class rate.
    For multi-class: monitor distribution entropy shift — if a classifier starts
    producing very skewed outputs that wasn't in the reference, that's a signal.
    Here we implement the positive/highest-class rate heuristic which covers both
    binary and ordinal settings simply.
    """
    ref = np.asarray(reference_predictions, dtype=float)
    cur = np.asarray(current_predictions, dtype=float)

    ref_classes = np.unique(ref)
    # Use the class with the highest numeric label as the "positive" class —
    # works for binary (0/1) and ordinal multiclass alike
    positive_class = float(ref_classes.max())

    ref_rate = float(np.mean(ref == positive_class))
    cur_rate = float(np.mean(cur == positive_class))

    delta = _delta_pct(ref_rate, cur_rate)
    flagged = abs(delta) > FLAGGING_RATE_THRESHOLD_PCT

    return [
        PredictionDriftScore(
            model_type="classification",
            metric_name="flagging_rate",
            reference_value=round(ref_rate, 6),
            current_value=round(cur_rate, 6),
            delta_pct=delta,
            flagged=flagged,
        )
    ]


def detect_regression_prediction_drift(
    reference_predictions: Sequence[float],
    current_predictions: Sequence[float],
) -> list[PredictionDriftScore]:
    """
    For regression: monitor mean and std of predicted values.
    A mean shift signals bias/intercept drift; an std shift signals
    scale or uncertainty degradation.
    """
    ref = np.asarray(reference_predictions, dtype=float)
    cur = np.asarray(current_predictions, dtype=float)

    ref_mean = float(ref.mean())
    cur_mean = float(cur.mean())
    ref_std = float(ref.std())
    cur_std = float(cur.std())

    mean_delta = _delta_pct(ref_mean, cur_mean)
    std_delta = _delta_pct(ref_std, cur_std)

    results = [
        PredictionDriftScore(
            model_type="regression",
            metric_name="predicted_value_mean",
            reference_value=round(ref_mean, 6),
            current_value=round(cur_mean, 6),
            delta_pct=mean_delta,
            flagged=abs(mean_delta) > REGRESSION_MEAN_THRESHOLD_PCT,
        ),
        PredictionDriftScore(
            model_type="regression",
            metric_name="predicted_value_std",
            reference_value=round(ref_std, 6),
            current_value=round(cur_std, 6),
            delta_pct=std_delta,
            flagged=abs(std_delta) > REGRESSION_STD_THRESHOLD_PCT,
        ),
    ]
    return results


def detect_prediction_drift(
    model_type: str,
    reference_predictions: Sequence[float],
    current_predictions: Sequence[float],
) -> list[PredictionDriftScore]:
    """Dispatch to the correct detector based on model_type."""
    if model_type == "classification":
        return detect_classification_prediction_drift(reference_predictions, current_predictions)
    elif model_type == "regression":
        return detect_regression_prediction_drift(reference_predictions, current_predictions)
    else:
        raise ValueError(f"Unsupported model_type: {model_type!r}. Use 'classification' or 'regression'.")
