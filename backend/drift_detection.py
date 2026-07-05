"""
Four-method drift detection: PSI, KS test, Jensen-Shannon divergence, Wasserstein distance.

Each function accepts a reference array and a current array of numeric values.
Consensus: a feature is considered drifted when >= 2 of the 4 methods flag it.
"""

from __future__ import annotations

import warnings
from dataclasses import dataclass
from typing import Sequence

import numpy as np
from scipy import stats
from scipy.spatial.distance import jensenshannon


# ── Thresholds ────────────────────────────────────────────────────────────────

PSI_STABLE = 0.1
PSI_MODERATE = 0.2       # > this is "significant"
KS_P_THRESHOLD = 0.05
JS_THRESHOLD = 0.1
WASSERSTEIN_NORM_THRESHOLD = 0.2
CONSENSUS_MIN_METHODS = 2


# ── Result container ──────────────────────────────────────────────────────────

@dataclass
class FeatureDriftScores:
    feature_name: str
    psi_score: float
    ks_statistic: float
    ks_p_value: float
    js_divergence: float
    wasserstein_normalised: float
    methods_flagged: int          # 0–4
    consensus_drift: bool
    reference_mean: float
    reference_std: float
    current_mean: float
    current_std: float


# ── PSI ───────────────────────────────────────────────────────────────────────

def _compute_psi(reference: np.ndarray, current: np.ndarray, bins: int = 10) -> float:
    """
    Population Stability Index using equal-width buckets on the reference distribution.
    Clamp bucket probabilities away from zero to avoid log(0).
    """
    # Derive bucket edges from reference so current is measured against the same scale
    min_val = float(reference.min())
    max_val = float(reference.max())

    if max_val == min_val:
        # Degenerate constant feature — any deviation is drift, no deviation is stable
        if np.allclose(current, min_val):
            return 0.0
        return 1.0

    edges = np.linspace(min_val, max_val, bins + 1)
    # Include the rightmost edge in the last bucket
    edges[-1] += 1e-9

    ref_counts, _ = np.histogram(reference, bins=edges)
    cur_counts, _ = np.histogram(current, bins=edges)

    ref_pct = ref_counts / len(reference)
    cur_pct = cur_counts / len(current)

    # Laplace smoothing: avoids division-by-zero for empty buckets
    eps = 1e-4
    ref_pct = np.where(ref_pct == 0, eps, ref_pct)
    cur_pct = np.where(cur_pct == 0, eps, cur_pct)

    psi = float(np.sum((cur_pct - ref_pct) * np.log(cur_pct / ref_pct)))
    return round(max(0.0, psi), 6)


# ── KS test ───────────────────────────────────────────────────────────────────

def _compute_ks(reference: np.ndarray, current: np.ndarray) -> tuple[float, float]:
    """Return (ks_statistic, p_value). Suppress the sample-size warning from scipy."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        result = stats.ks_2samp(reference, current)
    return round(float(result.statistic), 6), round(float(result.pvalue), 6)


# ── Jensen-Shannon divergence ──────────────────────────────────────────────────

def _compute_js(reference: np.ndarray, current: np.ndarray, bins: int = 50) -> float:
    """
    Discretise both arrays into shared bins and compute JS divergence.
    JS is bounded [0, 1] when using base-2 log (scipy default).
    """
    min_val = min(reference.min(), current.min())
    max_val = max(reference.max(), current.max())

    if max_val == min_val:
        return 0.0

    edges = np.linspace(min_val, max_val, bins + 1)
    edges[-1] += 1e-9

    ref_counts, _ = np.histogram(reference, bins=edges)
    cur_counts, _ = np.histogram(current, bins=edges)

    eps = 1e-9
    ref_dist = (ref_counts + eps) / (ref_counts.sum() + eps * len(ref_counts))
    cur_dist = (cur_counts + eps) / (cur_counts.sum() + eps * len(cur_counts))

    js = float(jensenshannon(ref_dist, cur_dist, base=2))
    # jensenshannon returns sqrt of JS divergence; square to get the divergence measure
    js_div = js ** 2
    return round(min(1.0, max(0.0, js_div)), 6)


# ── Wasserstein distance ───────────────────────────────────────────────────────

def _compute_wasserstein_normalised(reference: np.ndarray, current: np.ndarray) -> float:
    """
    Earth mover's distance normalised by reference std to make it scale-independent.
    A score > 0.2 indicates the distribution has shifted by more than 20% of its spread.
    """
    ref_std = float(reference.std())
    raw = float(stats.wasserstein_distance(reference, current))

    if ref_std < 1e-9:
        # Constant reference: any shift is the full shift
        return round(min(1.0, raw), 6)

    return round(raw / ref_std, 6)


# ── Consensus scorer ──────────────────────────────────────────────────────────

def _count_flagged_methods(
    psi: float,
    ks_p: float,
    js: float,
    wass: float,
) -> int:
    flags = 0
    if psi > PSI_MODERATE:
        flags += 1
    if ks_p < KS_P_THRESHOLD:
        flags += 1
    if js > JS_THRESHOLD:
        flags += 1
    if wass > WASSERSTEIN_NORM_THRESHOLD:
        flags += 1
    return flags


# ── Public API ────────────────────────────────────────────────────────────────

def compute_feature_drift(
    feature_name: str,
    reference: Sequence[float],
    current: Sequence[float],
) -> FeatureDriftScores:
    """
    Run all four drift detection methods against a single feature and return
    consolidated scores with consensus flag.
    """
    ref = np.asarray(reference, dtype=float)
    cur = np.asarray(current, dtype=float)

    # Drop NaN — corrupted rows shouldn't bias detection
    ref = ref[~np.isnan(ref)]
    cur = cur[~np.isnan(cur)]

    if len(ref) < 5 or len(cur) < 5:
        # Too few samples to compute meaningful statistics; treat as no drift
        return FeatureDriftScores(
            feature_name=feature_name,
            psi_score=0.0,
            ks_statistic=0.0,
            ks_p_value=1.0,
            js_divergence=0.0,
            wasserstein_normalised=0.0,
            methods_flagged=0,
            consensus_drift=False,
            reference_mean=float(np.mean(ref)) if len(ref) else 0.0,
            reference_std=float(np.std(ref)) if len(ref) else 0.0,
            current_mean=float(np.mean(cur)) if len(cur) else 0.0,
            current_std=float(np.std(cur)) if len(cur) else 0.0,
        )

    psi = _compute_psi(ref, cur)
    ks_stat, ks_p = _compute_ks(ref, cur)
    js = _compute_js(ref, cur)
    wass = _compute_wasserstein_normalised(ref, cur)

    n_flagged = _count_flagged_methods(psi, ks_p, js, wass)

    return FeatureDriftScores(
        feature_name=feature_name,
        psi_score=psi,
        ks_statistic=ks_stat,
        ks_p_value=ks_p,
        js_divergence=js,
        wasserstein_normalised=wass,
        methods_flagged=n_flagged,
        consensus_drift=n_flagged >= CONSENSUS_MIN_METHODS,
        reference_mean=round(float(ref.mean()), 6),
        reference_std=round(float(ref.std()), 6),
        current_mean=round(float(cur.mean()), 6),
        current_std=round(float(cur.std()), 6),
    )


def run_drift_detection(
    feature_names: list[str],
    reference_data: dict[str, list[float]],
    current_data: dict[str, list[float]],
) -> list[FeatureDriftScores]:
    """
    Run drift detection across all features. Features missing from current_data
    are skipped rather than crashing the whole run.
    """
    results = []
    for name in feature_names:
        if name not in reference_data or name not in current_data:
            continue
        scores = compute_feature_drift(name, reference_data[name], current_data[name])
        results.append(scores)
    return results
