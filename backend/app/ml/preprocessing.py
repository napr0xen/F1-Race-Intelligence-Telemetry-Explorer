"""FastF1 laps + weather -> one flat, labelled row per lap. Pure: no I/O, no FastF1."""
import numpy as np
import pandas as pd

from app.services.transform import column

DRY = ("SOFT", "MEDIUM", "HARD")
COMPOUNDS = DRY + ("INTERMEDIATE", "WET")
CORRUPT_FACTOR = 1.3
WEATHER = {
    "air_temp": "AirTemp", "track_temp": "TrackTemp", "humidity": "Humidity",
    "rainfall": "Rainfall", "wind_speed": "WindSpeed", "wind_direction": "WindDirection",
}


def _seconds(values: pd.Series) -> pd.Series:
    return pd.to_timedelta(values, errors="coerce").dt.total_seconds()


def _number(values: pd.Series) -> pd.Series:
    return pd.to_numeric(values, errors="coerce").astype(float)


def _objects(values: pd.Series, convert) -> pd.Series:
    """Object column with real None for missing values."""
    return pd.Series([None if pd.isna(v) else convert(v) for v in values], index=values.index, dtype=object)


def _stints(out: pd.DataFrame) -> pd.Series:
    """FastF1 Stint, split on a compound change or a tyre-age drop, renumbered 1.. per driver."""
    result = pd.Series(np.nan, index=out.index)
    known = out[out["stint"].notna()].sort_values(["driver", "lap"], kind="stable")
    for _, own in known.groupby("driver", sort=False, dropna=False):
        raw = own.groupby("stint", sort=False)
        # A gap inside a stint must not hide a change: compare with the last known value.
        compound = raw["compound"].ffill()
        age = raw["tyre_age"].ffill()
        same = own["stint"].eq(own["stint"].shift())
        previous = compound.shift()
        changed = same & compound.notna() & previous.notna() & compound.ne(previous)
        dropped = same & age.lt(age.shift())
        result.loc[own.index] = (~same | changed | dropped).cumsum()
    return result


def _weather(times: pd.Series, weather: pd.DataFrame | None) -> dict:
    """The last weather sample at or before each lap end."""
    empty = {name: np.full(len(times), np.nan) for name in WEATHER}
    if weather is None or len(weather) == 0 or "Time" not in weather:
        return empty
    samples = weather.assign(_t=_seconds(weather["Time"])).dropna(subset=["_t"]).sort_values("_t")
    at = np.searchsorted(samples["_t"].to_numpy(), times.to_numpy(), side="right") - 1
    found = (at >= 0) & times.notna().to_numpy()
    for name, source in WEATHER.items():
        if source in samples:
            empty[name][found] = _number(samples[source]).to_numpy()[at[found]]
    return empty


def clean_laps(laps: pd.DataFrame, weather: pd.DataFrame | None, meta: dict) -> pd.DataFrame:
    """Never drops rows or mutates input; `excluded` says why a lap is unfit for modelling."""
    src = pd.DataFrame(laps).reset_index(drop=True)
    get = lambda name: column(src, name)
    compound = _objects(get("Compound"), lambda v: str(v).upper())
    compound = compound.where(compound.isin(COMPOUNDS), None)

    out = pd.DataFrame(index=src.index)
    out["event_id"] = [f"{meta['year']}-{meta['round']:02d}-{meta['session']}"] * len(src)
    for key in ("year", "round", "circuit", "session"):
        out[key] = meta[key]
    out["driver"] = get("Driver")
    out["team"] = get("Team")
    out["lap"] = _number(get("LapNumber")).astype(int)
    out["stint"] = _number(get("Stint"))
    out["compound"] = compound
    out["tyre_age"] = _number(get("TyreLife"))
    out["fresh"] = _objects(get("FreshTyre"), bool)
    out["stint"] = _stints(out)
    for name, source in (("time", "LapTime"), ("s1", "Sector1Time"), ("s2", "Sector2Time"), ("s3", "Sector3Time")):
        out[name] = _seconds(get(source))
    out["position"] = _number(get("Position"))
    out["track_status"] = _objects(get("TrackStatus"), str)
    out["pit_in"] = get("PitInTime").notna()
    out["pit_out"] = get("PitOutTime").notna()
    for name, values in _weather(_seconds(get("Time")), weather).items():
        out[name] = values

    reasons = {  # order matters: the first match wins
        "no_time": out["time"].isna(),
        "no_stint": out["stint"].isna(),
        "wet_compound": ~out["compound"].isin(DRY),
        "no_tyre_age": out["tyre_age"].isna(),
        "lap1": out["lap"].eq(1),
        "pit_in": out["pit_in"],
        "pit_out": out["pit_out"],
        "deleted": get("Deleted").eq(True),
        "not_green": out["track_status"].ne("1"),
    }
    excluded = pd.Series(np.full(len(out), None, dtype=object), index=out.index)
    for reason, mask in reasons.items():
        excluded[mask & excluded.isna()] = reason
    median = out.loc[excluded.isna(), "time"].median()
    excluded[excluded.isna() & out["time"].gt(CORRUPT_FACTOR * median)] = "corrupt"
    out["excluded"] = excluded
    out.index = laps.index
    return out
