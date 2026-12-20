"""Assembles tyre-intelligence responses from a loaded session."""
import numpy as np
import pandas as pd

from app.errors import ApiError
from app.ml import features as f
from app.ml import model_service
from app.ml import predict as p
from app.ml.preprocessing import clean_laps
from app.services import loader, sessions
from app.services import transform as t


def _meta(session, year: int, rnd: int, code: str) -> dict:
    name = t.text(session.event.get("EventName"))
    circuit = sessions._optional(lambda: t.text(session.session_info["Meeting"]["Circuit"]["ShortName"]))
    return {"year": year, "round": rnd, "event": name,
            "circuit": circuit or t.text(session.event.get("Location")), "session": code}


def _laps(session, year: int, rnd: int, code: str) -> pd.DataFrame | None:
    raw = loader.laps_of(session)
    if raw is None:
        return None
    weather = sessions._optional(lambda: session.weather_data)
    return clean_laps(raw, weather, _meta(session, year, rnd, code))


def _context(session, year: int, rnd: int, code: str) -> tuple:
    """(cleaned laps | None, response meta, bundle | None)."""
    laps = _laps(session, year, rnd, code)
    bundle = model_service.bundle()
    message = None
    if laps is None:
        message = sessions.NO_LAPS_AUTH if loader.auth_configured() else sessions.NO_LAPS_NO_AUTH
    trained_on = bundle["meta"]["split"]["train"] if bundle else []
    return laps, {"message": message, "in_training": f"{year}-{rnd:02d}-{code}" in trained_on}, bundle


def _anchor(bundle, stint: pd.DataFrame) -> dict | None:
    """The stint's anchor if the model supports it."""
    a = f.anchor(stint)
    return a if a and bundle and a["compound"] in bundle["meta"]["supported_age"] else None


def _stint(stint: pd.DataFrame, number: int, info: dict, bundle) -> dict:
    stint = stint.sort_values("lap")
    own = f.clean(stint)
    any_anchor = f.anchor(stint)
    a = _anchor(bundle, stint)
    trend = bundle["meta"]["trend_s_per_lap"] if bundle else None
    ages = stint["tyre_age"].dropna()
    slope = None
    if trend is not None and len(own) >= 5 and own["tyre_age"].nunique() > 1:
        slope = float(np.polyfit(own["tyre_age"].astype(float), own["time"] - trend * own["lap"], 1)[0])

    predicted, penalties = {}, {}
    if a and len(ages):
        known = stint[stint["tyre_age"].notna()]
        x, n = known["tyre_age"].to_numpy(dtype=float), known["lap"].to_numpy(dtype=float)
        predicted = dict(zip(n, p.lap_time(bundle, a, x, n)))
        penalties = dict(zip(n, p.penalty(bundle, a, x)))

    laps = []
    for _, r in stint.iterrows():
        time, n = t.num(r["time"]), float(r["lap"])
        observed = None
        if trend is not None and any_anchor and time is not None:
            observed = time - any_anchor["time"] - trend * (n - any_anchor["lap"])
        laps.append({
            "lap": int(n), "tyre_age": t.integer(r["tyre_age"]), "time": time, "excluded": t.text(r["excluded"]),
            "observed_penalty": observed, "predicted_time": t.num(predicted.get(n)),
            "predicted_penalty": t.num(penalties.get(n)),
        })

    end_age = float(ages.iloc[-1]) if len(ages) else None
    fresh = stint["fresh"].iloc[0]
    return {
        "driver": info["code"], "team": info["team"], "team_color": info["team_color"], "stint": number,
        "compound": t.text(stint["compound"].iloc[0]), "fresh": None if pd.isna(fresh) else bool(fresh),
        "start_lap": int(stint["lap"].min()), "end_lap": int(stint["lap"].max()),
        "start_age": t.integer(ages.iloc[0]) if len(ages) else None, "end_age": t.integer(end_age),
        "valid_laps": len(own),
        "avg_lap": t.num(own["time"].mean()), "best_lap": t.num(own["time"].min()),
        "observed_slope": slope,
        "est_rate": p.rate(bundle, a, end_age) if a and end_age is not None else None,
        "est_penalty": float(p.penalty(bundle, a, end_age)[0]) if a and end_age is not None else None,
        "supported": a is not None, "laps": laps,
    }


def _drivers(session) -> dict:
    return {r["code"]: r for r in t.drivers(session.results, loader.laps_of(session))}


def _stints(laps: pd.DataFrame, info: dict, bundle) -> list[dict]:
    own = laps[laps["driver"] == info["code"]]
    return [_stint(group, int(number), info, bundle) for number, group in own.groupby("stint")]


def _curves(laps: pd.DataFrame, bundle) -> list[dict]:
    """Model penalty by age for each compound, averaged over this session's supported stints."""
    anchors = {}
    for _, stint in laps.dropna(subset=["stint"]).groupby(["driver", "stint"]):
        a = _anchor(bundle, stint)
        if a:
            anchors.setdefault(a["compound"], []).append(a)
    curves = []
    for compound in f.DRY:
        if compound not in anchors:
            continue
        ages = np.arange(1, bundle["meta"]["supported_age"][compound] + 1)
        g = np.mean([p.effect(bundle, a, ages) for a in anchors[compound]], axis=0)
        curves.append({"compound": compound, "age": ages.tolist(), "penalty": (g - g[0]).tolist()})
    return curves


def analysis(session, year: int, rnd: int, code: str) -> dict:
    laps, meta, bundle = _context(session, year, rnd, code)
    stints = [] if laps is None else [s for info in _drivers(session).values() for s in _stints(laps, info, bundle)]
    return {"meta": meta, "model": model_service.info(bundle), "stints": stints,
            "curves": _curves(laps, bundle) if bundle and laps is not None else []}


def comparison(session, year: int, rnd: int, code: str, codes: list[str]) -> dict:
    laps, meta, bundle = _context(session, year, rnd, code)
    known = _drivers(session)
    out, unavailable = [], []
    for c in codes:
        if c not in known:
            unavailable.append({"code": c, "reason": "Driver did not take part in this session."})
            continue
        stints = [] if laps is None else _stints(laps, known[c], bundle)
        if not stints:
            unavailable.append({"code": c, "reason": meta["message"] or "No stint data for this driver."})
        out.append({**{k: known[c][k] for k in ("code", "name", "team", "team_color")}, "stints": stints})
    return {"meta": meta, "model": model_service.info(bundle), "drivers": out, "unavailable": unavailable}


def predictions(session, year: int, rnd: int, code: str, driver: str, stint: int, horizon: int,
                from_lap: int | None) -> dict:
    bundle = model_service.require()
    laps, meta, _ = _context(session, year, rnd, code)
    if laps is None:
        raise ApiError("data_unavailable", meta["message"])
    own = laps[(laps["driver"] == driver) & (laps["stint"] == stint)].sort_values("lap")
    if own.empty:
        raise ApiError("not_found", f"No stint {stint} for driver {driver}.")
    usable = f.clean(own)
    if from_lap is None:
        from_lap = None if usable.empty else int(usable["lap"].max())
    elif from_lap not in set(own["lap"]):
        raise ApiError("invalid_request", f"Lap {from_lap} is not part of stint {stint}.")
    # Only laps up to from_lap may influence the forecast.
    a = None if from_lap is None else _anchor(bundle, own[own["lap"] <= from_lap])
    at = own[(own["lap"] == from_lap) & own["tyre_age"].notna()]
    if a is None or at.empty:
        raise ApiError("data_unavailable", "This stint cannot be forecast: it needs 3 clean dry laps of a "
                                           "compound the model supports.")
    age = float(at["tyre_age"].iloc[0])
    recent = usable[usable["lap"] <= from_lap].tail(p.RECENT)
    lap_numbers = np.arange(from_lap + 1, from_lap + horizon + 1)
    ages = age + np.arange(1, horizon + 1)
    times = p.recent_forecast(recent["time"].astype(float), recent["lap"],
                              p.effect(bundle, a, recent["tyre_age"]), p.effect(bundle, a, ages), lap_numbers,
                              bundle["meta"]["trend_s_per_lap"])
    penalties = p.penalty(bundle, a, ages)
    limit = bundle["meta"]["supported_age"][a["compound"]]
    actual = dict(zip(own["lap"].astype(int), own["time"]))

    rows = []
    for n, x, time, pen in zip(lap_numbers, ages, times, penalties):
        lower, upper = p.band(bundle, float(time), int(n) - from_lap)
        rows.append({"lap": int(n), "tyre_age": int(x), "predicted_time": float(time), "penalty": float(pen),
                     "lower": lower, "upper": upper, "actual_time": t.num(actual.get(int(n))),
                     "extrapolated": bool(x > limit)})

    warnings = [f"The {key} {a[key]} was not in the training data; the estimate is less reliable."
                for key in ("circuit", "driver", "team") if a[key] not in bundle["meta"]["known"][key]]
    if ages[-1] > limit:
        warnings.append(f"Tyre ages above {limit} laps are outside the supported range for {a['compound']}.")
    total = sessions._optional(lambda: t.integer(session.total_laps))
    if total and lap_numbers[-1] > total:
        warnings.append(f"Some forecast laps are beyond the {total}-lap race distance.")
    if meta["in_training"]:
        warnings.append("This event was used for training, so the fit is optimistic.")
    return {"model": model_service.info(bundle), "driver": driver, "stint": stint, "compound": a["compound"],
            "from_lap": from_lap, "current_age": int(age), "rate": p.rate(bundle, a, age),
            "cumulative_penalty": float(p.penalty(bundle, a, age)[0]), "predictions": rows, "warnings": warnings}
