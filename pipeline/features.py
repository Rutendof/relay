"""Turn raw LaDe delivery records into features known when a courier accepts a parcel."""
import numpy as np
import pandas as pd

TARGET_MINUTES = 360  # our service target; LaDe records no promised time
FEATURES = [
    "distance_km", "accept_minute", "weekday", "open_parcels",
    "batch_size", "aoi_type", "region_id", "courier_usual",
]


def load(path):
    d = pd.read_parquet(path)
    for col in ("accept_time", "delivery_time"):
        # The source has no year. 2022 only serves to order the dates.
        d[col] = pd.to_datetime("2022-" + d[col], format="%Y-%m-%d %H:%M:%S")
    d["minutes"] = (d.delivery_time - d.accept_time).dt.total_seconds() / 60
    d = d[(d.minutes > 0) & (d.minutes <= 24 * 60)]
    return d.sort_values(["accept_time", "order_id"]).reset_index(drop=True)


def km(lng1, lat1, lng2, lat2):
    x = np.radians(lng2 - lng1) * np.cos(np.radians((lat1 + lat2) / 2))
    y = np.radians(lat2 - lat1)
    return 6371 * np.hypot(x, y)


def open_at_accept(d):
    """Parcels each courier is already holding when they accept this one."""
    held = pd.Series(0, index=d.index)
    for _, g in d.groupby("courier_id"):
        accepted = np.sort(g.accept_time.values)
        done = np.sort(g.delivery_time.values)
        t = g.accept_time.values
        held.loc[g.index] = (
            np.searchsorted(accepted, t, "left") - np.searchsorted(done, t, "right")
        )
    return held.clip(lower=0)


def add_features(d):
    d = d.copy()
    bad_gps = ~d.accept_gps_lng.between(100, 135) | ~d.accept_gps_lat.between(20, 50)
    dist = km(d.accept_gps_lng, d.accept_gps_lat, d.lng, d.lat)
    d["distance_km"] = dist.mask(bad_gps)
    d["accept_minute"] = d.accept_time.dt.hour * 60 + d.accept_time.dt.minute
    d["weekday"] = d.accept_time.dt.weekday
    d["open_parcels"] = open_at_accept(d)
    d["batch_size"] = d.groupby(["courier_id", "accept_time"]).order_id.transform("size")
    return d


def add_courier_usual(d, history):
    """Courier's typical time, learned from the training period only."""
    usual = history.groupby("courier_id").minutes.median()
    return d.assign(courier_usual=d.courier_id.map(usual))
