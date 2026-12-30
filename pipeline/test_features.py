import pandas as pd

from features import add_courier_usual, open_at_accept


def rows(*spans):
    return pd.DataFrame(
        {
            "courier_id": [1] * len(spans),
            "accept_time": pd.to_datetime([f"2022-06-01 {a}" for a, _ in spans]),
            "delivery_time": pd.to_datetime([f"2022-06-01 {d}" for _, d in spans]),
        }
    )


def test_open_parcels_counts_only_what_is_still_held():
    d = rows(("08:00", "09:00"), ("08:30", "12:00"), ("10:00", "11:00"))
    assert open_at_accept(d).tolist() == [0, 1, 1]


def test_same_batch_does_not_count_itself():
    d = rows(("08:00", "09:00"), ("08:00", "10:00"))
    assert open_at_accept(d).tolist() == [0, 0]


def test_courier_usual_comes_from_history_only():
    history = pd.DataFrame({"courier_id": [1, 1], "minutes": [100, 200]})
    later = pd.DataFrame({"courier_id": [1, 2], "minutes": [999, 999]})
    usual = add_courier_usual(later, history).courier_usual
    assert usual.iloc[0] == 150
    assert pd.isna(usual.iloc[1])
