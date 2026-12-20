"""The only module that talks to FastF1."""
import logging
import os
import sys
import threading
import time
from collections import OrderedDict
from datetime import date
from pathlib import Path

import fastf1
import fastf1.exceptions
import pandas as pd

from app.errors import ApiError

log = logging.getLogger(__name__)

FIRST_SEASON = 2018
MAX_SESSIONS = 4
PARTIAL_TTL = 300  # seconds before a load without laps is retried
SCHEDULE_TTL = 3600
CACHE_DIR = Path(os.environ.get("FASTF1_CACHE_DIR") or Path(__file__).resolve().parents[3] / ".fastf1-cache")


def auth_configured() -> bool:
    return bool(os.environ.get("F1_USERNAME") and os.environ.get("F1_PASSWORD"))


# Without credentials FastF1 prompts on a TTY, which would hang the server.
if not auth_configured():
    sys.stdin = open(os.devnull)

CACHE_DIR.mkdir(parents=True, exist_ok=True)
fastf1.Cache.configure(cache_dir=str(CACHE_DIR))

_guard = threading.Lock()
_locks: dict = {}
_sessions: OrderedDict = OrderedDict()  # key -> (session, expires_at | None)
_schedules: dict = {}  # year -> (frame, expires_at)


def clear_cache() -> None:
    with _guard:
        _sessions.clear()
        _schedules.clear()
        _locks.clear()


def schedule(year: int) -> pd.DataFrame:
    hit = _schedules.get(year)
    if hit and hit[1] > time.monotonic():
        return hit[0]
    try:
        frame = fastf1.get_event_schedule(year, include_testing=False)
    except Exception:
        log.exception("schedule %s failed", year)
        raise ApiError("load_failed", "Could not load the event schedule.")
    if frame is None or len(frame) == 0:
        raise ApiError("data_unavailable", "No event schedule is available for this season.")
    frame = frame[frame["RoundNumber"] > 0]
    _schedules[year] = (frame, time.monotonic() + SCHEDULE_TTL)
    return frame


def event(year: int, rnd: int) -> pd.Series:
    frame = schedule(year)
    rows = frame[frame["RoundNumber"] == rnd]
    if rows.empty:
        raise ApiError("not_found", "Unknown event.")
    return rows.iloc[0]


def past_events(year: int) -> list:
    return [row for _, row in schedule(year).iterrows()
            if pd.notna(row["EventDate"]) and row["EventDate"].date() <= date.today()]


def is_cached(year: int, event_name: str) -> bool:
    pattern = f"{year}/*_{event_name.replace(' ', '_')}/*/_extended_timing_data.ff1pkl"
    return any(CACHE_DIR.glob(pattern))


def default_season(years: list[int]) -> int:
    """Without credentials, open on the newest season that has local timing data."""
    if not auth_configured():
        for year in years:
            if any(CACHE_DIR.glob(f"{year}/*/*/_extended_timing_data.ff1pkl")):
                return year
    return years[0]


def laps_of(session):
    """Loaded laps, or None."""
    try:
        laps = session.laps
    except fastf1.exceptions.DataNotLoadedError:
        return None
    return None if laps is None or laps.empty else laps


def session(year: int, rnd: int, code: str):
    key = (year, rnd, code)
    with _guard:
        lock = _locks.setdefault(key, threading.Lock())
    with lock:
        with _guard:
            hit = _sessions.get(key)
            if hit and (hit[1] is None or hit[1] > time.monotonic()):
                _sessions.move_to_end(key)
                return hit[0]
        loaded = _load(year, rnd, code)
        expires = None if laps_of(loaded) is not None else time.monotonic() + PARTIAL_TTL
        with _guard:
            _sessions[key] = (loaded, expires)
            _sessions.move_to_end(key)
            while len(_sessions) > MAX_SESSIONS:
                _sessions.popitem(last=False)
        return loaded


def _load(year: int, rnd: int, code: str):
    try:
        s = fastf1.get_session(year, rnd, code)
        s.load(laps=True, telemetry=True, weather=False, messages=True)
        results = s.results
    except ValueError:
        log.info("session %s/%s/%s not found", year, rnd, code, exc_info=True)
        raise ApiError("not_found", "Unknown event or session.")
    except Exception:
        log.exception("session %s/%s/%s failed to load", year, rnd, code)
        raise ApiError("load_failed", "Could not load this session. Try again later.")
    if (results is None or results.empty) and laps_of(s) is None:
        raise ApiError("data_unavailable", "No data is available for this session.")
    return s
