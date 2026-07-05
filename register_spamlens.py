"""
Registers SpamLens with DriftWatch and fires a test monitoring run.

SpamLens extracts 5 linguistic features per message:
  has_url, has_phone, has_currency, urgency_ratio, word_count_norm

We use the first 3500 rows of spam.csv as the reference dataset (training
distribution) and the last 1000 rows as the "current" window to monitor.
The label column (is_spam) is passed as the prediction column so DriftWatch
also tracks prediction drift.

Run from D:\\Drift Watch with the .venv active:
    python register_spamlens.py
"""

import csv
import re
import json
import urllib.request
import urllib.error

DRIFTWATCH_URL = "http://localhost:8000"
SPAM_CSV       = r"D:\SpamLens\notebook\spam.csv"
MAXLEN         = 33

URGENCY_WORDS = {
    'free', 'win', 'winner', 'won', 'prize', 'claim', 'urgent', 'hurry',
    'limited', 'offer', 'cash', 'bonus', 'guaranteed', 'selected', 'congratulations',
    'call', 'reply', 'text', 'click', 'now', 'today', 'immediately', 'expire', 'expires'
}


def preprocess(text):
    text = re.sub(r'http\S+|www\.\S+', '[URL]', text)
    text = re.sub(r'\b(\+?\d[\d\s\-\.]{7,}\d)\b', '[PHONE]', text)
    text = re.sub(r'[£$€]\s*\d+[\d,\.]*', '[CURRENCY]', text)
    text = text.lower()
    text = re.sub(r'<[^>]+>', ' ', text)
    text = re.sub(r"[^a-z0-9\s\[\]]", ' ', text)
    return re.sub(r'\s+', ' ', text).strip()


def extract_features(raw_text, label):
    clean = preprocess(raw_text)
    words = clean.split()
    n = max(len(words), 1)
    return {
        "has_url":          float('[url]'      in clean),
        "has_phone":        float('[phone]'    in clean),
        "has_currency":     float('[currency]' in clean),
        "urgency_ratio":    round(sum(1 for w in words if w in URGENCY_WORDS) / n, 6),
        "word_count_norm":  round(min(n / MAXLEN, 1.0), 6),
        "message_length":   len(raw_text),
        "prediction":       1 if label.strip().lower() == "spam" else 0,
    }


def load_csv():
    rows = []
    with open(SPAM_CSV, encoding="latin-1") as f:
        reader = csv.reader(f)
        next(reader)  # skip header
        for row in reader:
            if len(row) >= 2 and row[1].strip():
                rows.append(extract_features(row[1], row[0]))
    return rows


def get(path):
    req = urllib.request.Request(f"{DRIFTWATCH_URL}{path}", method="GET")
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read())


def post(path, payload):
    data = json.dumps(payload).encode()
    req  = urllib.request.Request(
        f"{DRIFTWATCH_URL}{path}",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        raise RuntimeError(f"HTTP {e.code} from {path}: {body}") from e


def main():
    print("Loading spam.csv ...")
    all_rows = load_csv()
    print(f"  {len(all_rows)} messages loaded")

    reference_rows = all_rows[:3500]
    current_rows   = all_rows[3500:4500]

    feature_names = ["has_url", "has_phone", "has_currency",
                     "urgency_ratio", "word_count_norm", "message_length"]

    reference_data = [
        {k: r[k] for k in feature_names}
        for r in reference_rows
    ]

    print("\nRegistering SpamLens with DriftWatch ...")
    try:
        model = post("/models", {
            "model_name":    "spam_lens_v1",
            "model_type":    "classification",
            "feature_names": feature_names,
        })
        model_id = model["model_id"]
        print(f"  Registered — model_id: {model_id}")
    except RuntimeError as e:
        if "409" in str(e):
            models = get("/models")
            model_id = next(
                m["model_id"] for m in models if m["model_name"] == "spam_lens_v1"
            )
            print(f"  Already registered — model_id: {model_id}")
        else:
            raise

    print("\nSending monitoring run (1000 rows) ...")
    current_data = [
        {**{k: r[k] for k in feature_names}, "prediction": r["prediction"]}
        for r in current_rows
    ]
    result = post("/monitor", {
        "model_id":     model_id,
        "current_data": current_data,
        "reference_data": reference_data,
    })

    print(f"\n  Overall health : {result['overall_health'].upper()}")
    print(f"  Drifted features: {result['drifted_features']} / {result['total_features']}")
    print()

    drifted = [f for f in result["feature_results"] if f["consensus_drift"]]
    stable  = [f for f in result["feature_results"] if not f["consensus_drift"]]

    if drifted:
        print("  Drifted (consensus):")
        for f in drifted:
            print(f"    {f['feature_name']:25s}  PSI={f['psi_score']:.4f}  "
                  f"JS={f['js_divergence']:.4f}  methods={f['methods_flagged']}/4")
    if stable:
        print("  Stable:")
        for f in stable:
            print(f"    {f['feature_name']:25s}  PSI={f['psi_score']:.4f}  "
                  f"JS={f['js_divergence']:.4f}")

    print("\nDone. Open the DriftWatch dashboard and switch to Live mode to see SpamLens.")


if __name__ == "__main__":
    main()
