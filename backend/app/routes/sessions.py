from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query

from app.errors import ApiError
from app.routes.catalog import SESSION_CODES, Round, Year
from app.services import loader, sessions

router = APIRouter(prefix="/api/sessions/{year}/{round}/{code}")

DRIVER = r"^[A-Za-z]{3}$"
Lap = Annotated[int, Query(ge=1, le=200)]


def session_code(code: Annotated[str, Path()]) -> str:
    code = code.upper()
    if code not in SESSION_CODES.values():
        raise ApiError("invalid_request", "Unknown session code.")
    return code


Code = Annotated[str, Depends(session_code)]


@router.get("/overview")
def overview(year: Year, round: Round, code: Code):
    return sessions.overview(loader.session(year, round, code), code)


@router.get("/drivers")
def drivers(year: Year, round: Round, code: Code):
    return sessions.drivers(loader.session(year, round, code))


@router.get("/laps")
def laps(year: Year, round: Round, code: Code,
         driver: Annotated[str | None, Query(pattern=DRIVER)] = None,
         team: Annotated[str | None, Query(max_length=60)] = None,
         lap: Lap | None = None):
    return sessions.laps(loader.session(year, round, code), driver and driver.upper(), team, lap)


@router.get("/telemetry")
def telemetry(year: Year, round: Round, code: Code, driver: Annotated[str, Query(pattern=DRIVER)], lap: Lap):
    return sessions.lap_telemetry(loader.session(year, round, code), driver.upper(), lap)


@router.get("/compare")
def compare(year: Year, round: Round, code: Code, drivers: Annotated[str, Query(max_length=40)],
            lap: Lap | None = None):
    codes = [c.strip().upper() for c in drivers.split(",")]
    if not 2 <= len(codes) <= 4 or len(set(codes)) != len(codes) or not all(
            len(c) == 3 and c.isascii() and c.isalpha() for c in codes):
        raise ApiError("invalid_request", "Provide 2 to 4 different three-letter driver codes.")
    return sessions.compare(loader.session(year, round, code), codes, lap)
