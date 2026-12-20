"""Loads the trained artefact once; reloads only when the file changes. Never trains."""
import logging
import os
import threading
from pathlib import Path

import joblib

from app.errors import ApiError

log = logging.getLogger(__name__)
MODEL_FILE = "tyre_model.joblib"
META_FILE = "tyre_model.json"
NOT_TRAINED = "No trained tyre model. Run `python -m app.ml.train` in backend/."
BROKEN = "The tyre model file could not be loaded. Retrain it with `python -m app.ml.train`."
INFO_KEYS = ("model_type", "version", "trained_at", "val_mae", "val_rmse", "test_mae", "test_rmse", "test_r2",
             "train_events", "val_events", "test_events",
             "forecast_mae", "forecast_reference_mae")

_lock = threading.Lock()
_cache: tuple | None = None  # ((path, mtime_ns), bundle | None)


def model_dir() -> Path:
    return Path(os.environ.get("APEXLAP_MODEL_DIR") or Path(__file__).resolve().parents[3] / "models")


def _load() -> tuple:
    """(bundle | None, message | None)."""
    global _cache
    path = model_dir() / MODEL_FILE
    with _lock:
        try:
            key = (str(path), path.stat().st_mtime_ns)
        except OSError:
            return None, NOT_TRAINED
        if _cache is None or _cache[0] != key:
            try:
                loaded = joblib.load(path)
                loaded["model"].predict, [loaded["meta"][k] for k in (*INFO_KEYS, "trend_s_per_lap", "supported_age")]
            except Exception:
                log.exception("tyre model %s failed to load", path)
                loaded = None
            _cache = (key, loaded)
        return _cache[1], None if _cache[1] else BROKEN


def bundle() -> dict | None:
    return _load()[0]


def require() -> dict:
    loaded, message = _load()
    if loaded is None:
        raise ApiError("model_not_trained", message)
    return loaded


def info(loaded: dict | None = None) -> dict:
    message = None
    if loaded is None:
        loaded, message = _load()
    meta = loaded["meta"] if loaded else {}
    reference = next((c["test_mae"] for c in meta.get("comparison", []) if c["name"].startswith("No tyre model")), None)
    return {"available": loaded is not None, "message": message, "reference_test_mae": reference,
            **{k: meta.get(k) for k in INFO_KEYS}}


def status() -> dict:
    loaded = bundle()
    meta = loaded["meta"] if loaded else {}
    return {**info(), **{k: meta.get(k) for k in ("coverage", "comparison", "trend_s_per_lap", "supported_age")}}
