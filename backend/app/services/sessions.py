"""Assembles session responses from a loaded session."""
import logging

from app.errors import ApiError
from app.services import loader
from app.services import transform as t

log = logging.getLogger(__name__)

NO_LAPS_NO_AUTH = (
    "Only the classification is available. Timing data for this session is not cached or publicly "
    "mirrored: set F1_USERNAME and F1_PASSWORD (an F1 account) on the server and restart it."
)

NO_LAPS_AUTH = (
    "Timing data is not available for this session. If other uncached sessions fail too, check that "
    "F1_USERNAME and F1_PASSWORD are correct (see the server log), then restart the server."
)


def telemetry(laps, code: str, lap: int | None) -> dict | None:
    """Telemetry for one lap (fastest if lap is None). None if there is no data; 404 if unknown."""
    own = t.driver_laps(laps, code)
    if own.empty:
        raise ApiError("not_found", f"No laps for driver {code}.")
    if lap is None:
        fastest = t.fastest_lap(own)
        if fastest is None:
            return None
        lap = fastest["lap"]
    match = own[own["LapNumber"] == lap]
    if match.empty:
        raise ApiError("not_found", f"No lap {lap} for driver {code}.")
    row = match.iloc[0]
    try:
        car = row.get_car_data().add_distance()
        if car.empty:
            return None
        data = t.samples(car)
    except Exception:
        log.warning("no telemetry for %s lap %s", code, lap, exc_info=True)
        return None
    return {"driver": code, "lap": lap, "lap_time": t.num(row["LapTime"]), "samples": data}


def meta(laps) -> dict:
    if laps is None:
        message = NO_LAPS_AUTH if loader.auth_configured() else NO_LAPS_NO_AUTH
        return {"laps_available": False, "telemetry_available": False, "message": message}
    # Stops at the first driver with car data, so one gap does not disable the session.
    has_car = any(telemetry(laps, code, None) for code in laps["Driver"].dropna().unique())
    return {
        "laps_available": True,
        "telemetry_available": has_car,
        "message": None if has_car else "Telemetry is not available for this session.",
    }


def _optional(read):
    try:
        return read()
    except Exception:  # not loaded, or absent from the source
        return None


def overview(session, code: str) -> dict:
    laps = loader.laps_of(session)
    rows = t.drivers(session.results, laps)
    race = code in ("R", "S")
    classified = [r for r in rows if (
        (r["classified_position"] or "").isdigit() if race else r["position"] is not None)]
    event = session.event
    keys = ("position", "classified_position", "name", "team", "team_color", "grid", "status", "points", "best_lap")
    return {
        "meta": meta(laps),
        "event": {
            "name": t.text(event.get("EventName")),
            "circuit": _optional(lambda: t.text(session.session_info["Meeting"]["Circuit"]["ShortName"])),
            "country": t.text(event.get("Country")),
            "date": _optional(lambda: t.day(session.date)),
            "total_laps": _optional(lambda: t.integer(session.total_laps)),
            "winner": next((r["code"] for r in rows if race and r["position"] == 1), None),
            "classified_drivers": len(classified),
            "fastest_lap": t.fastest_lap(laps),
        },
        "classification": [{"driver": r["code"], **{k: r[k] for k in keys}} for r in rows],
    }


def drivers(session) -> dict:
    laps = loader.laps_of(session)
    rows = t.drivers(session.results, laps)
    teams = {r["team"]: r["team_color"] for r in rows if r["team"]}
    keys = ("code", "number", "name", "team", "team_color", "position", "grid", "status",
            "laps_completed", "best_lap", "avg_lap")
    return {
        "meta": meta(laps),
        "teams": [{"name": name, "color": c} for name, c in teams.items()],
        "drivers": [{k: r[k] for k in keys} for r in rows],
    }


def laps(session, driver: str | None, team: str | None, lap: int | None) -> dict:
    data = loader.laps_of(session)
    info = meta(data)
    if data is None:
        return {"meta": info, "laps": []}
    if driver:
        data = data[data["Driver"] == driver]
    if team:
        data = data[data["Team"].str.casefold() == team.casefold()]
    if lap:
        data = data[data["LapNumber"] == lap]
    return {"meta": info, "laps": t.lap_rows(data)}


def lap_telemetry(session, driver: str, lap: int) -> dict:
    data = loader.laps_of(session)
    result = None if data is None else telemetry(data, driver, lap)
    if result is None:
        raise ApiError("data_unavailable", meta(data)["message"] or "No telemetry for this lap.")
    return result


def compare(session, codes: list[str], lap: int | None) -> dict:
    data = loader.laps_of(session)
    known = {r["code"]: r for r in t.drivers(session.results, data)}
    keys = ("code", "name", "team", "team_color", "best_lap", "avg_lap")
    drivers_out, traces, unavailable = [], [], []
    for code in codes:
        if code not in known:
            unavailable.append({"code": code, "reason": "Driver did not take part in this session."})
            continue
        own = None if data is None else t.driver_laps(data, code)
        drivers_out.append({
            **{k: known[code][k] for k in keys},
            **{f"best_s{i}": None if own is None else t.best(own, f"Sector{i}Time") for i in (1, 2, 3)},
            "stints": [] if own is None else t.stints(own),
        })
        try:
            trace = None if data is None else telemetry(data, code, lap)
            reason = "Telemetry is not available."
        except ApiError as error:
            trace, reason = None, error.message
        if trace:
            traces.append(trace)
        else:
            unavailable.append({"code": code, "reason": reason})
    return {"meta": meta(data), "drivers": drivers_out, "lap": lap, "telemetry": traces, "unavailable": unavailable}
