from datetime import date
from typing import Annotated

import fastf1
from fastapi import APIRouter, Path

from app.schemas import Health
from app.services import loader
from app.services import transform as t

router = APIRouter(prefix="/api")

Year = Annotated[int, Path(ge=loader.FIRST_SEASON, le=date.today().year)]
Round = Annotated[int, Path(ge=1, le=30)]
SESSION_CODES = {"Practice 1": "FP1", "Practice 2": "FP2", "Practice 3": "FP3", "Qualifying": "Q",
                 "Sprint": "S", "Sprint Qualifying": "SQ", "Sprint Shootout": "SS", "Race": "R"}


@router.get("/health")
def health() -> Health:
    return Health(status="ok", fastf1_version=fastf1.__version__, auth_configured=loader.auth_configured())


@router.get("/seasons")
def seasons():
    years = list(range(date.today().year, loader.FIRST_SEASON - 1, -1))
    return {"seasons": years, "default": loader.default_season(years)}


@router.get("/seasons/{year}/events")
def events(year: Year):
    return {"events": [{
        "round": int(e["RoundNumber"]),
        "name": t.text(e["EventName"]),
        "country": t.text(e["Country"]),
        "location": t.text(e["Location"]),
        "date": t.day(e["EventDate"]),
        "cached": loader.is_cached(year, str(e["EventName"])),
    } for e in loader.past_events(year)]}


@router.get("/events/{year}/{round}/sessions")
def sessions(year: Year, round: Round):
    event = loader.event(year, round)
    out = []
    for i in range(1, 6):
        name = t.text(event.get(f"Session{i}"))
        if name in SESSION_CODES:
            out.append({"code": SESSION_CODES[name], "name": name, "date": t.day(event.get(f"Session{i}Date"))})
    return {"sessions": out}
