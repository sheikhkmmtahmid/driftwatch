"""
Data ingestion helpers: fetch reference data from S3 and parse incoming current data
payloads into column-oriented dicts for the drift detection pipeline.
"""

from __future__ import annotations

import io
import os
from typing import Any

import boto3
import pandas as pd
from botocore.exceptions import ClientError, NoCredentialsError


_S3_BUCKET = os.getenv("S3_BUCKET", "driftwatch-reference-data")


def _get_s3_client():
    return boto3.client(
        "s3",
        region_name=os.getenv("AWS_REGION", "us-east-1"),
    )


def fetch_reference_data_from_s3(s3_key: str) -> dict[str, list[float]]:
    """
    Download a CSV from S3 and return it as a column-oriented dict.
    Raises RuntimeError with a human-readable message so the caller can surface it
    via the API rather than crashing.
    """
    client = _get_s3_client()
    try:
        response = client.get_object(Bucket=_S3_BUCKET, Key=s3_key)
        body = response["Body"].read()
    except ClientError as exc:
        code = exc.response["Error"]["Code"]
        raise RuntimeError(f"S3 fetch failed ({code}): {s3_key}") from exc
    except NoCredentialsError as exc:
        raise RuntimeError("AWS credentials not configured") from exc

    df = pd.read_csv(io.BytesIO(body))
    return _dataframe_to_columns(df)


def upload_reference_data_to_s3(local_path: str, s3_key: str) -> str:
    """Upload a local CSV file as the reference dataset. Returns the S3 key on success."""
    client = _get_s3_client()
    try:
        client.upload_file(local_path, _S3_BUCKET, s3_key)
    except ClientError as exc:
        code = exc.response["Error"]["Code"]
        raise RuntimeError(f"S3 upload failed ({code}): {s3_key}") from exc
    except NoCredentialsError as exc:
        raise RuntimeError("AWS credentials not configured") from exc
    return s3_key


def parse_current_payload(
    records: list[dict[str, Any]],
    feature_names: list[str],
) -> dict[str, list[float]]:
    """
    Convert a list of row dicts (e.g. from the POST /monitor request body)
    into a column-oriented dict containing only the requested features.

    Non-numeric values and missing keys are silently dropped per feature rather than
    crashing the entire run — partial data is more useful than no data.
    """
    if not records:
        raise ValueError("current dataset is empty")

    df = pd.DataFrame(records)
    result: dict[str, list[float]] = {}

    for feature in feature_names:
        if feature not in df.columns:
            continue
        col = pd.to_numeric(df[feature], errors="coerce").dropna()
        if len(col) >= 5:
            result[feature] = col.tolist()

    if not result:
        raise ValueError("No numeric features found in current dataset matching the model's feature list")

    return result


def parse_predictions_from_payload(
    records: list[dict[str, Any]],
    prediction_column: str = "prediction",
) -> list[float] | None:
    """
    Extract the prediction column from a payload. Returns None if the column
    is absent so callers can skip prediction drift gracefully.
    """
    if not records or prediction_column not in records[0]:
        return None

    df = pd.DataFrame(records)
    if prediction_column not in df.columns:
        return None

    col = pd.to_numeric(df[prediction_column], errors="coerce").dropna()
    return col.tolist() if len(col) >= 5 else None


def _dataframe_to_columns(df: pd.DataFrame) -> dict[str, list[float]]:
    """Convert a DataFrame to column-oriented dict, keeping only numeric columns."""
    result: dict[str, list[float]] = {}
    for col in df.select_dtypes(include="number").columns:
        values = df[col].dropna().tolist()
        if len(values) >= 5:
            result[col] = values
    return result
