"""Report the saved model and a whole-season holdout: `python -m app.ml.evaluate` from backend/."""
import json

from app.ml import model_service, train


def season_holdout(laps, train_year=2021, test_year=2022) -> dict:
    """Refit on one season only and score the next. Not saved."""
    earlier = sorted(laps.loc[laps["year"] == train_year, "event_id"].unique())
    split = {"train": [e for i, e in enumerate(earlier) if i % 5 != 2],
             "val": earlier[2::5],
             "test": sorted(laps.loc[laps["year"] == test_year, "event_id"].unique())}
    meta = train.fit(laps, split)["meta"]
    return {k: meta[k] for k in ("model_type", "train_events", "val_events", "test_events",
                                 "comparison", "trend_s_per_lap", "test_band_coverage")}


def main() -> None:
    bundle = model_service.bundle()
    if bundle is None:
        raise SystemExit("No trained model. Run python -m app.ml.train first.")
    meta = bundle["meta"]
    keys = ("model_type", "split", "comparison", "trend_s_per_lap", "compound_age_slopes",
            "supported_age", "test_band_coverage", "coverage")
    print(json.dumps({k: meta[k] for k in keys}, indent=2))
    print("Season holdout (train 2021, test 2022):")
    print(json.dumps(season_holdout(train.read_data()), indent=2))


if __name__ == "__main__":
    main()
