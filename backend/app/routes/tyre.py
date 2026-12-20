from typing import Annotated

from fastapi import APIRouter, Query

from app.errors import ApiError
from app.ml import model_service
from app.routes.catalog import Round, Year
from app.routes.sessions import DRIVER, Code, Lap
from app.services import loader, tyre_service

router = APIRouter(prefix="/api")
SESSION = "/sessions/{year}/{round}/{code}"


@router.get("/tyre-intelligence/model-status")
def model_status():
    return model_service.status()


@router.get(SESSION + "/tyre-analysis")
def analysis(year: Year, round: Round, code: Code):
    return tyre_service.analysis(loader.session(year, round, code), year, round, code)


@router.get(SESSION + "/tyre-predictions")
def predictions(year: Year, round: Round, code: Code,
                driver: Annotated[str, Query(pattern=DRIVER)],
                stint: Annotated[int, Query(ge=1, le=50)],
                horizon: int = 5, from_lap: Lap | None = None):
    if horizon not in (5, 10):
        raise ApiError("invalid_request", "Horizon must be 5 or 10.")
    model_service.require()  # fail before an expensive session load
    return tyre_service.predictions(loader.session(year, round, code), year, round, code,
                                    driver.upper(), stint, horizon, from_lap)


@router.get(SESSION + "/tyre-comparison")
def comparison(year: Year, round: Round, code: Code, drivers: Annotated[str, Query(max_length=40)]):
    codes = [c.strip().upper() for c in drivers.split(",")]
    if not 2 <= len(codes) <= 4 or len(set(codes)) != len(codes) or not all(
            len(c) == 3 and c.isascii() and c.isalpha() for c in codes):
        raise ApiError("invalid_request", "Provide 2 to 4 different three-letter driver codes.")
    return tyre_service.comparison(loader.session(year, round, code), year, round, code, codes)
