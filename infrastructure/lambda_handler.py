"""
AWS Lambda handler — wraps the FastAPI app with Mangum for API Gateway integration.

Deployment:
  zip -r driftwatch.zip backend/ && aws lambda update-function-code ...

EventBridge daily run:
  Configure the Lambda function's handler as 'lambda_handler.lambda_handler'.
  The top-level lambda_handler dispatcher below routes EventBridge invocations
  to scheduled_monitor and all other events (API Gateway, Function URL) to Mangum.
  No separate Lambda function or handler path needed.
"""

from __future__ import annotations

import json
import logging
import os

from mangum import Mangum

from backend.main import app

logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Standard Mangum handler for API Gateway → FastAPI
handler = Mangum(app, lifespan="off")


def lambda_handler(event: dict, context) -> dict:
    """
    Top-level dispatcher. Set the Lambda function's handler to
    'lambda_handler.lambda_handler' and this single function handles both:
      - API Gateway / Function URL requests → Mangum → FastAPI
      - EventBridge scheduled events → scheduled_monitor
    """
    if event.get("source") == "aws.events":
        return scheduled_monitor(event, context)
    return handler(event, context)


def scheduled_monitor(event: dict, context) -> dict:
    """
    Entry point for the EventBridge daily monitoring job.
    Iterates over all registered models and triggers a monitoring run for each,
    pulling the current dataset from S3 (same bucket as reference data, under
    'current/<model_name>/latest.csv').

    This function is invoked by EventBridge with event source 'aws.events'.
    It shares the same Lambda but uses a different handler path so it can be
    wired to its own EventBridge rule without exposing a public endpoint.
    """
    import boto3
    from botocore.exceptions import ClientError

    from backend.database import get_session
    from backend.models_db import Model

    s3_bucket = os.getenv("S3_BUCKET", "driftwatch-reference-data")
    s3 = boto3.client("s3", region_name=os.getenv("AWS_REGION", "us-east-1"))

    # Load model metadata into plain dicts while the session is open.
    # SQLAlchemy expires all attributes on commit (expire_on_commit=True default),
    # so accessing ORM object fields after the session closes raises DetachedInstanceError.
    results = []
    with get_session() as session:
        model_list = [
            {"model_id": m.model_id, "model_name": m.model_name}
            for m in session.query(Model).all()
        ]

    for model in model_list:
        current_key = f"current/{model['model_name']}/latest.csv"
        try:
            import io
            import pandas as pd
            response = s3.get_object(Bucket=s3_bucket, Key=current_key)
            body = response["Body"].read()
            df = pd.read_csv(io.BytesIO(body))
            current_records = df.to_dict(orient="records")
        except ClientError as exc:
            code = exc.response["Error"]["Code"]
            logger.warning("Skipping %s — S3 fetch failed (%s): %s", model["model_name"], code, current_key)
            results.append({"model": model["model_name"], "status": "skipped", "reason": code})
            continue
        except Exception as exc:
            logger.error("Skipping %s — unexpected error: %s", model["model_name"], exc)
            results.append({"model": model["model_name"], "status": "error", "reason": str(exc)})
            continue

        # Call the FastAPI POST /monitor endpoint via ASGI test client so we
        # reuse all the existing logic without duplicating it.
        from fastapi.testclient import TestClient
        client = TestClient(app)
        resp = client.post(
            "/monitor",
            json={
                "model_id": model["model_id"],
                "current_data": current_records,
            },
        )
        if resp.status_code == 200:
            data = resp.json()
            logger.info(
                "Model %s: health=%s drifted=%d/%d",
                model["model_name"],
                data.get("overall_health"),
                data.get("drifted_features", 0),
                data.get("total_features", 0),
            )
            results.append({
                "model": model["model_name"],
                "status": "ok",
                "overall_health": data.get("overall_health"),
                "drifted_features": data.get("drifted_features"),
            })
        else:
            logger.error("Monitor run failed for %s: %s", model["model_name"], resp.text)
            results.append({"model": model["model_name"], "status": "failed", "reason": resp.text[:200]})

    return {"statusCode": 200, "body": json.dumps(results)}
