"""Inference helpers on a loaded model bundle {"model", "meta"}."""
import numpy as np

from app.ml import features as f

BANDS = (5, 10, 20)  # upper edges of the horizon bins; the last bin is open


def horizon_bin(horizon) -> np.ndarray:
    return np.searchsorted(BANDS, np.maximum(horizon, 1))


def effect(bundle: dict, a: dict, ages) -> np.ndarray:
    """g(age): tyre effect in seconds since the anchor."""
    return bundle["model"].predict(f.rows(a, ages)).astype(float)


def lap_time(bundle: dict, a: dict, ages, laps) -> np.ndarray:
    return a["time"] + effect(bundle, a, ages) + bundle["meta"]["trend_s_per_lap"] * (np.asarray(laps) - a["lap"])


RECENT = 3  # clean laps a forecast is re-anchored on; chosen on validation events


def recent_forecast(times, laps, effects, future_effects, future_laps, trend: float) -> np.ndarray:
    """Forecast from the last clean laps: their pace, plus the change in tyre effect and fuel/track trend."""
    return (np.median(times) + future_effects - np.mean(effects)
            + trend * (np.asarray(future_laps, dtype=float) - np.mean(laps)))


def rate(bundle: dict, a: dict, age: float) -> float:
    now, later = effect(bundle, a, [age, age + 1])
    return float(later - now)


def penalty(bundle: dict, a: dict, ages) -> np.ndarray:
    """Cumulative penalty against the stint's first clean-lap age."""
    g = effect(bundle, a, [a["first_age"], *np.atleast_1d(ages)])
    return g[1:] - g[0]


def band(bundle: dict, predicted: float, horizon: int) -> tuple:
    q = bundle["meta"]["bands"][int(horizon_bin(horizon))]
    return (None, None) if q is None else (predicted + q[0], predicted + q[1])
