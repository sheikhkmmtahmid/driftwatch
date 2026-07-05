---
title: DriftWatch
emoji: 📊
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
---

# DriftWatch — ML Model Observability

Built by [SKMMT](https://skmmt.rootexception.com/) &nbsp;|&nbsp; [View Demo](https://sheikhkmmtahmid-drift-watch.hf.space/)

Once a model ships to production, it quietly starts degrading. The inputs drift — seasonality, user behaviour shifts, upstream data pipeline changes — and you usually don't notice until accuracy has already dropped. DriftWatch is a monitoring platform I built to catch that early, by running statistical tests on every feature after each inference batch and surfacing the results in a dashboard.

The core design decision is a consensus rule: a feature is only flagged as drifted if **at least 2 of the 4 detection methods agree**. Any single method fires false alarms on normal variance. Requiring two to agree cuts the noise significantly while still catching real distributional shifts.

---

## Dashboard

The dashboard has a Demo mode (pre-seeded data, no setup) and a Live mode connected to the real backend. The screenshots below are Live mode, monitoring a real spam classifier called SpamLens after running a batch of 1,000 messages through it.

![DriftWatch dashboard — model health strip, feature drift table, and drift trend chart](Screenshots/15-dashboard-live-overview.png)

The top section shows the model health card for `spam_lens_v1` — a classification model with 6 features. The table below breaks down all four method scores per feature. Colour coding goes green → amber → red as scores cross the thresholds. The drift trend chart on the right tracks Jensen-Shannon divergence over time for the five most active features.

![Detection method comparison — flag counts per method per feature](Screenshots/17-dashboard-live-comparison.png)

The detection method comparison panel shows how many times each method flagged each feature across all monitoring runs. The consensus rate table at the bottom is what actually matters — it tells you what fraction of runs a given feature has been flagged in, which is a much better signal of genuine drift than a single run result.

![Alerts log and page footer](Screenshots/18-dashboard-live-alerts-footer.png)

The alerts log captures every drift event with severity, timestamp, and affected features. This particular run is clean — all features stable, no alerts fired. At the bottom you can see the footer confirming it's running on AWS free tier.

---

## How the detection works

Each monitoring run takes the current batch of predictions and compares feature distributions against the reference dataset (either uploaded to S3 or passed inline).

| Method | Threshold | What it detects |
|--------|-----------|-----------------|
| **PSI** | > 0.2 | Shift in distribution buckets — the classic industry measure |
| **KS test** | p-value < 0.05 | Two-sample divergence, sensitive to location shifts |
| **Jensen-Shannon** | > 0.1 | Symmetric bounded divergence, works well on skewed distributions |
| **Wasserstein** | > 0.2 | Earth-mover distance normalised by reference std — good for smooth shifts |

The results are stored per feature per run in PostgreSQL / TiDB, so you can track each method's behaviour over time independently. This is how you spot a method that's too sensitive for your specific data distribution and tune thresholds accordingly.

---

## AWS deployment

I provisioned a PostgreSQL RDS instance (db.t4g.micro, free tier) in eu-west-2 to store drift history during development. It came up clean on the first try.

![AWS RDS — driftwatch PostgreSQL instance created and available](Screenshots/08-rds-available.png)

The console shows the instance available at `db.t4g.micro` in `eu-west-2c`. The "Successfully created database driftwatch" banner confirms the initial setup. Instance class is free-tier eligible and the region is London.

![AWS RDS CloudWatch monitoring — active connection with CPU and database metrics](Screenshots/19-rds-db-connections-spike.png)

This is the CloudWatch monitoring view during an actual monitoring run. The `DatabaseConnections` counter hits 1 and the CPU utilisation spikes to 33% — you can see the exact moment the backend connected and ran the drift computation queries. The `DiskQueueDepth` graph also shows the brief I/O burst from the write operations.

For long-term persistence I switched to **TiDB Cloud Serverless** (MySQL-compatible, free forever) so the project stays live without worrying about the 12-month RDS free tier window.

---

## Architecture

```
EventBridge (08:00 UTC daily)
        ↓
Lambda + Mangum  ←  API Gateway / Function URL
        ↓
TiDB Cloud Serverless      S3 (reference datasets)
        ↓
SNS → email / Slack / PagerDuty
        ↓
React dashboard (Recharts)
```

The Lambda entry point is a single dispatcher — EventBridge scheduled events go to the batch monitor job, all other invocations (API Gateway, Function URL) go through Mangum to FastAPI. One function, one handler path.

---

## Stack

- **Backend** — FastAPI, SQLAlchemy 2.0, Mangum for Lambda
- **Drift stats** — SciPy (KS test), NumPy (PSI, Wasserstein), custom JS divergence
- **Database** — TiDB Cloud Serverless (MySQL-compatible via PyMySQL); was AWS RDS PostgreSQL during initial cloud testing
- **Frontend** — React 18, Recharts, Tailwind CSS, Vite
- **Cloud** — AWS Lambda, EventBridge, S3, SNS
- **Demo / HF deployment** — Docker, standalone mock server with seeded 30-day drift history

---

## Quick start

**Demo mode — no database or AWS needed:**

```bash
pip install -r backend/requirements.txt
uvicorn backend.mock_server:app --reload --port 8001

# second terminal
cd frontend && npm install && npm run dev
```

Open http://localhost:5173 and leave it in Demo mode. Two models are pre-seeded — a fraud detector and a cost predictor — with 30 days of history including injected drift events around day 15 and 22.

**Live mode — real backend:**

```bash
cp backend/.env.example .env
# fill in DATABASE_URL, S3_BUCKET, SNS_TOPIC_ARN

pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000

cd frontend && npm install && npm run dev
```

Switch the toggle in the top-right of the dashboard to Live. Register a model and post a monitoring run using the API.

**Register a model and run a monitor check:**

```bash
# Register
curl -X POST http://localhost:8000/models \
  -H 'Content-Type: application/json' \
  -d '{
    "model_name": "my_classifier",
    "model_type": "classification",
    "feature_names": ["age", "income", "score"]
  }'

# Trigger a monitoring run (pass reference_data inline if no S3)
curl -X POST http://localhost:8000/monitor \
  -H 'Content-Type: application/json' \
  -d '{
    "model_id": "<id from above>",
    "current_data": [{"age": 34, "income": 52000, "score": 0.72, "prediction": 1}],
    "reference_data": [{"age": 31, "income": 48000, "score": 0.68}]
  }'
```

---

## API

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Liveness probe |
| GET | `/models` | List all registered models |
| POST | `/models` | Register a model |
| GET | `/models/{id}/runs` | Paginated run history |
| GET | `/models/{id}/runs/latest` | Latest run with full feature results |
| GET | `/models/{id}/features/{name}/history` | Feature drift scores over time |
| GET | `/models/{id}/summary` | 30-day health summary |
| POST | `/monitor` | Trigger a monitoring run |
| GET | `/alerts` | Paginated alerts log |
| GET | `/anomalies/comparison` | Per-feature detection counts |

---

## Database schema

Tables are created automatically on startup via SQLAlchemy `create_all` — no migration scripts to run.

| Table | What it stores |
|-------|---------------|
| `models` | Registered model registry with feature names and type |
| `monitoring_runs` | One row per job execution, overall health status |
| `feature_drift_results` | All four method scores + consensus flag per feature per run |
| `prediction_drift_results` | Flagging rate (classification) or mean/std drift (regression) |
| `alerts_log` | Drift alert history with severity and message |

---

## Lambda deployment

```bash
# Package
pip install -r backend/requirements.txt -t package/
cp -r backend/ package/
cd package && zip -r ../driftwatch.zip . && cd ..

# Deploy
aws lambda update-function-code \
  --function-name driftwatch \
  --zip-file fileb://driftwatch.zip

# Set the dispatcher as the handler
aws lambda update-function-configuration \
  --function-name driftwatch \
  --handler lambda_handler.lambda_handler

# Wire the daily EventBridge rule
aws events put-rule \
  --name driftwatch-daily-monitor \
  --schedule-expression "cron(0 8 * * ? *)" \
  --state ENABLED
```
