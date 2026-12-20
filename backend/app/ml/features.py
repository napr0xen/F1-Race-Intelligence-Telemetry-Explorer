"""Anchors and feature rows, shared by training and inference (ADR-002)."""
import numpy as np
import pandas as pd

DRY = ("SOFT", "MEDIUM", "HARD")
ANCHOR_LAPS = 3
WEATHER = ["track_temp", "air_temp", "humidity"]
NUMERIC = ["tyre_age", "anchor_age", "age_delta", "fresh", *WEATHER]
CATEGORICAL = ["compound", "circuit", "driver", "team"]
COLUMNS = ["tyre_age", "anchor_age", "age_delta", "compound", "fresh", "circuit", "driver", "team", *WEATHER]
KEYS = ["event_id", "driver", "stint"]


def clean(laps: pd.DataFrame) -> pd.DataFrame:
    """Usable dry laps, in lap order."""
    keep = laps["excluded"].isna() & laps["compound"].isin(DRY) & laps["tyre_age"].notna() & laps["time"].notna()
    return laps[keep].sort_values("lap")


def anchor(stint: pd.DataFrame) -> dict | None:
    """Summary of a stint's first clean laps, or None if it has too few. Weather is taken here, never later."""
    first = clean(stint).head(ANCHOR_LAPS)
    if len(first) < ANCHOR_LAPS:
        return None
    head = first.iloc[0]
    fresh = head["fresh"]
    return {
        "time": float(first["time"].median()),
        "age": float(first["tyre_age"].mean()),
        "lap": float(first["lap"].mean()),
        "last_lap": int(first["lap"].max()),
        "first_age": float(head["tyre_age"]),
        "laps": first["lap"].astype(int).tolist(),
        "compound": head["compound"],
        "fresh": np.nan if pd.isna(fresh) else float(str(fresh) in ("True", "1", "1.0")),
        "circuit": str(head["circuit"]),
        "driver": str(head["driver"]),
        "team": str(head["team"]),
        **{w: float(pd.to_numeric(first[w], errors="coerce").mean()) for w in WEATHER},
    }


def rows(a: dict, ages) -> pd.DataFrame:
    """Model inputs for one anchored stint at the given tyre ages."""
    ages = np.asarray(ages, dtype=float)
    frame = pd.DataFrame({"tyre_age": ages, "anchor_age": a["age"], "age_delta": ages - a["age"]})
    for name in ("compound", "fresh", "circuit", "driver", "team", *WEATHER):
        frame[name] = a[name]
    return frame[COLUMNS]


def dataset(laps: pd.DataFrame) -> pd.DataFrame:
    """Every clean lap of every anchored stint: features plus lap, time and anchor values."""
    out = []
    for _, stint in laps.dropna(subset=["stint"]).groupby(KEYS, sort=True):
        a = anchor(stint)
        if a is None:
            continue
        own = clean(stint)
        frame = rows(a, own["tyre_age"])
        frame["event_id"] = own["event_id"].to_numpy()
        frame["year"] = own["year"].to_numpy()
        frame["stint"] = own["stint"].to_numpy()
        frame["lap"] = own["lap"].to_numpy(dtype=float)
        frame["time"] = own["time"].to_numpy(dtype=float)
        frame["anchor_time"] = a["time"]
        frame["anchor_lap"] = a["lap"]
        frame["anchor_last"] = a["last_lap"]
        frame["is_anchor"] = frame["lap"].isin(a["laps"])
        out.append(frame)
    return pd.concat(out, ignore_index=True) if out else pd.DataFrame(columns=[*COLUMNS, "event_id"])


def add_interactions(frame: pd.DataFrame) -> pd.DataFrame:
    """Age x compound terms for the linear baseline."""
    frame = frame.copy()
    for compound in DRY:
        frame[f"age_{compound}"] = frame["tyre_age"] * (frame["compound"] == compound)
    return frame
