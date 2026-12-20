"""Train the tyre model: `python -m app.ml.train` from backend/ (ADR-002)."""
import json
import os
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, StandardScaler
from xgboost import XGBRegressor

from app.ml import features as f
from app.ml import predict as p
from app.ml.model_service import MODEL_FILE, META_FILE, model_dir

DATA = Path(__file__).resolve().parents[3] / "ml-data" / "tyre_laps.csv.gz"
TEST_EVENT = "2024-14-R"
SEED = 42
MIN_SUPPORT = 30  # training laps at or beyond an age for it to count as supported


def split_events(events) -> dict:
    """Whole events only: the 2024 Belgian GP plus every 5th event is test, another 5th validation."""
    events = sorted(set(events))
    out = {"train": [], "val": [], "test": [e for e in events if e == TEST_EVENT]}
    for i, event in enumerate(e for e in events if e != TEST_EVENT):
        out[{4: "test", 2: "val"}.get(i % 5, "train")].append(event)
    return {k: sorted(v) for k, v in out.items()}


def fit_event(laps: pd.DataFrame):
    """Least squares time = driver + race lap + compound + compound*age for one event.

    Returns (mu by lap, age slope by compound), or None if age and race lap cannot be separated.
    """
    own = f.clean(laps)
    if own.empty:
        return None
    drivers = pd.get_dummies(own["driver"], dtype=float)
    lap = pd.get_dummies(own["lap"].astype(int), dtype=float).iloc[:, 1:]
    compound = pd.get_dummies(own["compound"], dtype=float)
    ages = compound.mul(own["tyre_age"].astype(float), axis=0).add_prefix("age_")
    design = pd.concat([drivers, lap.add_prefix("lap_"), compound.iloc[:, 1:], ages], axis=1)
    coef, _, rank, _ = np.linalg.lstsq(design.to_numpy(), own["time"].to_numpy(dtype=float), rcond=None)
    if rank < design.shape[1] or len(own) <= design.shape[1]:
        return None
    coef = pd.Series(coef, index=design.columns)
    mu = {int(own["lap"].min()): 0.0, **{int(n): float(coef[f"lap_{n}"]) for n in lap.columns}}
    return mu, {c: float(coef[f"age_{c}"]) for c in compound.columns}


def add_target(data: pd.DataFrame, mu: dict) -> pd.DataFrame:
    """y = fuel/track-corrected time relative to the stint anchor. Training events only."""
    data = data[data["event_id"].isin(mu)].copy()
    data["adjusted"] = data["time"] - [mu[e][int(n)] for e, n in zip(data["event_id"], data["lap"])]
    keys = ["event_id", "driver", "stint"]
    base = data[data["is_anchor"]].groupby(keys)["adjusted"].median().rename("base")
    data = data.join(base, on=keys)
    data["y"] = data["adjusted"] - data["base"]
    return data


def preprocessor() -> ColumnTransformer:
    return ColumnTransformer([
        ("num", make_pipeline(SimpleImputer(strategy="median", keep_empty_features=True), StandardScaler()), f.NUMERIC),
        ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), f.CATEGORICAL),
    ], remainder="passthrough")


def residual_target(data: pd.DataFrame, trend: float) -> np.ndarray:
    """What g must predict on a held-out event: no mu of that event involved."""
    return (data["time"] - data["anchor_time"] - trend * (data["lap"] - data["anchor_lap"])).to_numpy(dtype=float)


def scores(data: pd.DataFrame, predicted: np.ndarray) -> dict:
    """Lap-time metrics. data holds post-anchor laps only."""
    actual = data["time"].to_numpy(dtype=float)
    error = actual - predicted
    return {
        "mae": float(np.abs(error).mean()),
        "rmse": float(np.sqrt((error ** 2).mean())),
        "r2": float(1 - (error ** 2).sum() / ((actual - actual.mean()) ** 2).sum()),
    }


def predict_times(model, data: pd.DataFrame, trend: float) -> np.ndarray:
    g = 0.0 if model is None else model.predict(data[f.COLUMNS])
    return (data["anchor_time"] + g + trend * (data["lap"] - data["anchor_lap"])).to_numpy(dtype=float)


def forecast_errors(model, data: pd.DataFrame, trend: float, max_ahead: int = 10) -> pd.DataFrame:
    """Errors of forecasts made from every possible lap of every stint, as the app makes them.

    Columns: ahead (laps past the start lap), error (actual - predicted, seconds).
    """
    g = np.zeros(len(data)) if model is None else model.predict(data[f.COLUMNS]).astype(float)
    ahead, error = [], []
    for _, stint in data.assign(g=g).groupby(f.KEYS, sort=False):
        lap, time, effect = (stint[c].to_numpy(dtype=float) for c in ("lap", "time", "g"))
        for i in range(p.RECENT - 1, len(lap) - 1):
            future = (lap > lap[i]) & (lap <= lap[i] + max_ahead)
            if not future.any():
                continue
            last = slice(i + 1 - p.RECENT, i + 1)
            predicted = p.recent_forecast(time[last], lap[last], effect[last], effect[future], lap[future], trend)
            ahead.append(lap[future] - lap[i])
            error.append(time[future] - predicted)
    if not error:
        return pd.DataFrame(columns=["ahead", "error"])
    return pd.DataFrame({"ahead": np.concatenate(ahead), "error": np.concatenate(error)})


def fit(laps: pd.DataFrame, split: dict) -> dict:
    """Train on split["train"], select on split["val"], score split["test"]. Returns {"model", "meta"}."""
    data = f.dataset(laps)
    fits = {e: fit_event(laps[laps["event_id"] == e]) for e in split["train"]}
    fits = {e: r for e, r in fits.items() if r is not None}
    if not fits:
        raise ValueError("No training event allows tyre age to be separated from race lap.")
    mu = {e: r[0] for e, r in fits.items()}
    trend = float(np.median([np.polyfit(list(m), list(m.values()), 1)[0] for m in mu.values()]))
    train = add_target(data, mu)
    held = {k: data[data["event_id"].isin(split[k]) & ~data["is_anchor"].astype(bool)] for k in ("val", "test")}
    if train.empty or held["val"].empty or held["test"].empty:
        raise ValueError("Not enough stints for a train, validation and test split.")

    ridge = make_pipeline(FunctionTransformer(f.add_interactions), preprocessor(), Ridge(alpha=10.0))
    ridge.fit(train[f.COLUMNS], train["y"])

    pre = preprocessor().fit(train[f.COLUMNS])
    booster = XGBRegressor(
        n_estimators=800, learning_rate=0.03, max_depth=4, min_child_weight=10, subsample=0.8,
        colsample_bytree=0.8, reg_lambda=5.0, objective="reg:absoluteerror", eval_metric="mae",
        early_stopping_rounds=50, random_state=SEED, n_jobs=4)
    booster.fit(pre.transform(train[f.COLUMNS]), train["y"],
                eval_set=[(pre.transform(held["val"][f.COLUMNS]), residual_target(held["val"], trend))], verbose=False)

    candidates = {"Ridge": ridge, "XGBoost": Pipeline([("pre", pre), ("model", booster)])}
    entries = {**candidates, "No tyre model (anchor + trend)": None, "Persistence (anchor)": None}
    comparison = []
    for name, model in entries.items():
        t = 0.0 if name.startswith("Persistence") else trend
        val, test = (scores(held[k], predict_times(model, held[k], t)) for k in ("val", "test"))
        comparison.append({"name": name, "val_mae": val["mae"], "val_rmse": val["rmse"],
                           "test_mae": test["mae"], "test_rmse": test["rmse"], "test_r2": test["r2"]})
    chosen = min((c for c in comparison if c["name"] in candidates), key=lambda c: c["val_mae"])
    model = candidates[chosen["name"]]

    # Uncertainty bands and forecast accuracy, measured the way the app forecasts.
    whole = {k: data[data["event_id"].isin(split[k])] for k in ("val", "test")}
    val = forecast_errors(model, whole["val"], trend)
    bins = p.horizon_bin(val["ahead"])
    bands = [np.quantile(val["error"][bins == i], [0.1, 0.9]).tolist() if (bins == i).sum() >= 10 else None
             for i in range(len(p.BANDS) + 1)]

    test = forecast_errors(model, whole["test"], trend)
    covered = [bands[i][0] <= r <= bands[i][1] for r, i in zip(test["error"], p.horizon_bin(test["ahead"]))
               if bands[i] is not None]
    forecast_mae = float(test["error"].abs().mean())
    reference_mae = float(forecast_errors(None, whole["test"], trend)["error"].abs().mean())

    supported = {}
    for compound, ages in train.groupby("compound")["tyre_age"]:
        if len(ages) >= MIN_SUPPORT:
            supported[compound] = int(np.sort(ages.to_numpy())[-MIN_SUPPORT])

    stints = data.drop_duplicates(["event_id", "driver", "stint"])
    usable = f.clean(laps)
    now = datetime.now(timezone.utc)
    meta = {
        "model_type": chosen["name"], "version": f"2.0-{now:%Y%m%d%H%M%S}", "trained_at": now.isoformat(),
        "val_mae": chosen["val_mae"], "val_rmse": chosen["val_rmse"], "test_mae": chosen["test_mae"],
        "test_rmse": chosen["test_rmse"], "test_r2": chosen["test_r2"],
        "train_events": len(fits), "val_events": int(held["val"]["event_id"].nunique()),
        "test_events": int(held["test"]["event_id"].nunique()),
        "forecast_mae": forecast_mae, "forecast_reference_mae": reference_mae,
        "comparison": comparison, "trend_s_per_lap": trend, "supported_age": supported, "bands": bands,
        "test_band_coverage": float(np.mean(covered)) if covered else None,
        "compound_age_slopes": {c: float(np.median([r[1][c] for r in fits.values() if c in r[1]]))
                                for c in f.DRY if any(c in r[1] for r in fits.values())},
        "split": {**split, "train": sorted(fits)},
        "known": {k: sorted(train[k].unique().tolist()) for k in ("circuit", "driver", "team")},
        "coverage": {
            "events": int(usable["event_id"].nunique()), "stints": int(len(stints)), "laps": int(len(usable)),
            "drivers": int(usable["driver"].nunique()), "constructors": int(usable["team"].nunique()),
            "compounds": {c: int(n) for c, n in usable["compound"].value_counts().items()},
            "years": sorted(int(y) for y in usable["year"].unique()),
        },
    }
    return {"model": model, "meta": meta}


def save(bundle: dict) -> Path:
    directory = model_dir()
    directory.mkdir(parents=True, exist_ok=True)
    # Write then rename, so a running server never reads half a file.
    tmp = directory / (META_FILE + ".tmp")
    tmp.write_text(json.dumps(bundle["meta"], indent=2))
    os.replace(tmp, directory / META_FILE)
    tmp = directory / (MODEL_FILE + ".tmp")
    joblib.dump(bundle, tmp)
    os.replace(tmp, directory / MODEL_FILE)
    return directory


def read_data(path: Path = DATA) -> pd.DataFrame:
    return pd.read_csv(path)


def main() -> None:
    laps = read_data()
    bundle = fit(laps, split_events(laps["event_id"]))
    directory = save(bundle)
    meta = bundle["meta"]
    print(json.dumps({k: meta[k] for k in meta if k not in ("known",)}, indent=2))
    print(f"saved to {directory}")


if __name__ == "__main__":
    main()
