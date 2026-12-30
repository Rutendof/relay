"""Train on earlier dates, score on later ones, export one unseen day for the replay."""
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.metrics import brier_score_loss, mean_absolute_error, roc_auc_score

from features import FEATURES, TARGET_MINUTES, add_courier_usual, add_features, load

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "public" / "data"


def main():
    d = add_features(load(ROOT / "data" / "yantai.parquet"))
    days = np.sort(d.accept_time.dt.normalize().unique())
    cut = days[int(len(days) * 0.8)]
    train, test = d[d.accept_time < cut], d[d.accept_time >= cut]
    train, test = add_courier_usual(train, train), add_courier_usual(test, train)

    quantiles = {}
    for q in (0.1, 0.5, 0.9):
        m = HistGradientBoostingRegressor(loss="quantile", quantile=q, random_state=0)
        quantiles[q] = m.fit(train[FEATURES], train.minutes).predict(test[FEATURES])
    late = HistGradientBoostingClassifier(random_state=0)
    late.fit(train[FEATURES], train.minutes > TARGET_MINUTES)
    p_late = late.predict_proba(test[FEATURES])[:, 1]

    truth = test.minutes > TARGET_MINUTES
    hourly = train.groupby(train.accept_time.dt.hour).minutes.median()
    baseline = test.accept_time.dt.hour.map(hourly).fillna(train.minutes.median())
    inside = (test.minutes >= quantiles[0.1]) & (test.minutes <= quantiles[0.9])
    metrics = {
        "train_parcels": len(train),
        "test_parcels": len(test),
        "test_from": str(pd.Timestamp(cut).strftime("%d %b")),
        "target_minutes": TARGET_MINUTES,
        "mae_model": round(float(mean_absolute_error(test.minutes, quantiles[0.5])), 1),
        "mae_baseline": round(float(mean_absolute_error(test.minutes, baseline)), 1),
        "late_auc": round(float(roc_auc_score(truth, p_late)), 3),
        "late_brier": round(float(brier_score_loss(truth, p_late)), 3),
        "late_brier_baseline": round(float(brier_score_loss(
            truth, np.full(len(truth), (train.minutes > TARGET_MINUTES).mean()))), 3),
        "late_rate": round(float(truth.mean()), 3),
        "range_coverage": round(float(inside.mean()), 3),
    }

    test = test.assign(p10=quantiles[0.1], p50=quantiles[0.5], p90=quantiles[0.9], p_late=p_late)
    OUT.mkdir(parents=True, exist_ok=True)
    export_day(test, train, metrics)
    (ROOT / "reports").mkdir(exist_ok=True)
    (ROOT / "reports" / "metrics.json").write_text(json.dumps(metrics, indent=2))
    print(json.dumps(metrics, indent=2))


def export_day(test, train, metrics):
    """The replay day is the unseen day of median size in the city's largest region."""
    region = train.region_id.value_counts().index[0]
    local = test[(test.region_id == region)]
    sizes = local.groupby(local.accept_time.dt.date).size().sort_values()
    day = sizes.index[len(sizes) // 2]
    rows = local[local.accept_time.dt.date == day]
    midnight = pd.Timestamp(day)
    minute = lambda s: ((s - midnight).dt.total_seconds() / 60).round().astype(int)

    couriers = {c: i for i, c in enumerate(rows.courier_id.unique())}
    parcels = [
        {
            "id": int(r.order_id), "c": couriers[r.courier_id],
            "a": int(a), "d": int(z),
            "from": _point(r.accept_gps_lng, r.accept_gps_lat),
            "to": _point(r.delivery_gps_lng, r.delivery_gps_lat) or _point(r.lng, r.lat),
            "p10": int(r.p10), "p50": int(r.p50), "p90": int(r.p90),
            "risk": round(float(r.p_late), 2), "held": int(r.open_parcels),
        }
        for r, a, z in zip(rows.itertuples(), minute(rows.accept_time), minute(rows.delivery_time))
    ]
    area = train[train.region_id == region]
    ground = area.sample(min(len(area), 7000), random_state=0)
    payload = {
        "date": midnight.strftime("%d %B"),
        "city": "Yantai",
        "couriers": len(couriers),
        "parcels": parcels,
        "ground": [_point(x, y) for x, y in zip(ground.lng, ground.lat)],
        "metrics": metrics,
    }
    (OUT / "day.json").write_text(json.dumps(payload, separators=(",", ":")))
    print("replay day", day, "parcels", len(parcels), "couriers", len(couriers))


def _point(lng, lat):
    if not (100 < lng < 135 and 20 < lat < 50):
        return None
    return [round(float(lng), 5), round(float(lat), 5)]


if __name__ == "__main__":
    main()
