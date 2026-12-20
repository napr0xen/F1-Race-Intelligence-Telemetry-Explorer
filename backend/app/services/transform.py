"""Pure DataFrame -> JSON-safe dict transforms."""
import re

import pandas as pd


def num(value) -> float | None:
    if value is None or pd.isna(value):
        return None
    if isinstance(value, pd.Timedelta):
        return value.total_seconds()
    return float(value)


def integer(value) -> int | None:
    value = num(value)
    return None if value is None else int(value)


def text(value) -> str | None:
    if value is None or pd.isna(value):
        return None
    return str(value) or None


def color(value) -> str | None:
    value = (text(value) or "").lstrip("#")
    return f"#{value}" if re.fullmatch(r"[0-9A-Fa-f]{6}", value) else None


def day(value) -> str | None:
    return None if value is None or pd.isna(value) else value.strftime("%Y-%m-%d")


def column(frame: pd.DataFrame, name: str) -> pd.Series:
    return frame[name] if name in frame else pd.Series(None, index=frame.index, dtype=object)


def not_deleted(laps) -> pd.Series:
    return ~column(laps, "Deleted").eq(True)


def valid_mask(laps) -> pd.Series:
    return (
        laps["LapTime"].notna()
        & not_deleted(laps)
        & column(laps, "PitInTime").isna()
        & column(laps, "PitOutTime").isna()
        & laps["LapNumber"].ne(1)
        & column(laps, "TrackStatus").astype(str).eq("1")
    )


def driver_laps(laps, code: str):
    return laps[laps["Driver"] == code]


def best(laps, name: str = "LapTime") -> float | None:
    return num(column(laps, name)[not_deleted(laps)].min())


def average(laps) -> float | None:
    return num(laps["LapTime"][valid_mask(laps)].mean())


def laps_completed(official, own) -> int:
    """The official count; timing rows (timed or not) when the results have none."""
    count = integer(official)
    if count is not None:
        return count
    return 0 if own is None else len(own)


def drivers(results, laps) -> list[dict]:
    """One row per driver, ordered as the results are."""
    if results is None or results.empty:
        results = laps.drop_duplicates("Driver").rename(columns={"Driver": "Abbreviation", "Team": "TeamName"})
    rows = []
    for _, r in results.iterrows():
        code = text(r.get("Abbreviation"))
        if not code:
            continue
        own = None if laps is None else driver_laps(laps, code)
        rows.append({
            "code": code,
            "number": text(r.get("DriverNumber")) or "",
            "name": text(r.get("FullName")) or code,
            "team": text(r.get("TeamName")) or "",
            "team_color": color(r.get("TeamColor")),
            "position": integer(r.get("Position")),
            "classified_position": text(r.get("ClassifiedPosition")),
            "grid": integer(r.get("GridPosition")),
            "status": text(r.get("Status")),
            "points": num(r.get("Points")),
            "laps_completed": laps_completed(r.get("Laps"), own),
            "best_lap": None if own is None else best(own),
            "avg_lap": None if own is None else average(own),
        })
    return rows


def fastest_lap(laps) -> dict | None:
    if laps is None:
        return None
    timed = laps[laps["LapTime"].notna() & not_deleted(laps)]
    if timed.empty:
        return None
    lap = timed.loc[timed["LapTime"].idxmin()]
    return {"driver": text(lap["Driver"]), "time": num(lap["LapTime"]), "lap": integer(lap["LapNumber"])}


def lap_rows(laps) -> list[dict]:
    valid = valid_mask(laps)
    return [{
        "driver": text(r["Driver"]),
        "team": text(r.get("Team")),
        "lap": integer(r["LapNumber"]),
        "time": num(r["LapTime"]),
        "s1": num(r.get("Sector1Time")),
        "s2": num(r.get("Sector2Time")),
        "s3": num(r.get("Sector3Time")),
        "position": integer(r.get("Position")),
        "compound": text(r.get("Compound")),
        "tyre_life": integer(r.get("TyreLife")),
        "stint": integer(r.get("Stint")),
        "pit_in": bool(pd.notna(r.get("PitInTime"))),
        "pit_out": bool(pd.notna(r.get("PitOutTime"))),
        "valid": bool(valid[i]),
    } for i, r in laps.iterrows()]


def stints(laps) -> list[dict]:
    if "Stint" not in laps:
        return []
    return [{
        "stint": int(stint),
        "compound": text(group["Compound"].iloc[0]) if "Compound" in group else None,
        "start_lap": int(group["LapNumber"].min()),
        "end_lap": int(group["LapNumber"].max()),
    } for stint, group in laps.groupby("Stint")]


def samples(car) -> dict:
    return {
        # A missing speed sample adds no distance, as in FastF1's own running sum.
        "distance": [num(v) for v in car["Distance"].ffill().fillna(0)],
        "speed": [num(v) for v in car["Speed"]],
        "throttle": [num(v) for v in car["Throttle"]],
        "brake": [integer(v) for v in car["Brake"]],
        "gear": [integer(v) for v in car["nGear"]],
    }
