import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.errors import ApiError
from app.routes import catalog, sessions, tyre

log = logging.getLogger(__name__)
app = FastAPI(title="ApexLap")
app.include_router(catalog.router)
app.include_router(sessions.router)
app.include_router(tyre.router)


def envelope(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


@app.exception_handler(ApiError)
def api_error(_: Request, error: ApiError):
    return envelope(error.status, error.code, error.message)


@app.exception_handler(RequestValidationError)
def validation_error(_: Request, error: RequestValidationError):
    fields = ", ".join(sorted({str(e["loc"][-1]) for e in error.errors()}))
    return envelope(400, "invalid_request", f"Invalid or missing parameter: {fields}.")


@app.exception_handler(HTTPException)
def http_error(_: Request, error: HTTPException):
    code = "not_found" if error.status_code == 404 else "invalid_request"
    return envelope(error.status_code, code, str(error.detail))


@app.exception_handler(Exception)
def unexpected_error(_: Request, error: Exception):
    log.error("unhandled error", exc_info=error)
    return envelope(502, "load_failed", "The request could not be processed.")
