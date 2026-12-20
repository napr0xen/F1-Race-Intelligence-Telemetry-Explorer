"""Build ml-data/ from real FastF1 race sessions: `python -m app.ml.data_collection` (from backend/)."""
import argparse
import json
import logging
from pathlib import Path

import fastf1
import pandas as pd

from app.ml.preprocessing import clean_laps
from app.services import loader  # importing configures the FastF1 cache and blocks password prompts

log = logging.getLogger(__name__)
DATA_DIR = Path(__file__).resolve().parents[3] / "ml-data"


def load_race(year: int, rnd: int) -> pd.DataFrame:
    s = fastf1.get_session(year, rnd, "R")
    s.load(laps=True, telemetry=False, weather=True, messages=True)
    laps = loader.laps_of(s)
    if laps is None:
        raise ValueError("no lap data")
    try:
        circuit = s.session_info["Meeting"]["Circuit"]["ShortName"]
    except Exception:  # session_info is absent or partial for some sources
        circuit = s.event["Location"]
    try:
        weather = s.weather_data
    except fastf1.exceptions.DataNotLoadedError:
        weather = None
    meta = {"year": year, "round": rnd, "event": s.event["EventName"], "circuit": circuit, "session": "R"}
    return clean_laps(laps, weather, meta)


def collect(years: list[int], extra: list[tuple[int, int]], out_dir: Path = DATA_DIR, offline: bool = False) -> dict:
    fastf1.Cache.offline_mode(offline)  # cache only: nothing is requested
    note = " (offline run, not in local cache)" if offline else ""
    frames, failed, targets = [], [], []
    for year in years:
        try:
            targets += [(year, int(e["RoundNumber"])) for e in loader.past_events(year)]
        except Exception as error:
            failed.append({"year": year, "round": None, "reason": (str(error) or type(error).__name__) + note})
    for year, rnd in dict.fromkeys(targets + extra):
        try:
            frames.append(load_race(year, rnd))
            log.info("ok %s/%s: %s laps", year, rnd, len(frames[-1]))
        except Exception as error:  # one bad event must not lose the others
            log.warning("failed %s/%s: %s", year, rnd, error)
            failed.append({"year": year, "round": rnd, "reason": (str(error) or type(error).__name__) + note})
    if not frames:
        raise SystemExit(f"No session loaded; {out_dir} left untouched. Failures: {failed}")

    data = pd.concat(frames, ignore_index=True)
    summary = {
        "sessions_ok": len(frames), "sessions_failed": failed,
        "laps": len(data), "clean_laps": int(data["excluded"].isna().sum()),
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    # Write-then-rename: a reader never sees half a file.
    partial = out_dir / "partial.csv.gz"
    data.to_csv(partial, index=False)
    partial.replace(out_dir / "tyre_laps.csv.gz")
    (out_dir / "collection.json").write_text(json.dumps(summary, indent=2))
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--years", type=int, nargs="*", default=[2021, 2022])
    parser.add_argument("--extra", nargs="*", default=["2024:14"], help="YEAR:ROUND")
    parser.add_argument("--offline", action="store_true", help="use only the local FastF1 cache")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
    logging.getLogger("fastf1").setLevel(logging.WARNING)
    extra = [tuple(int(part) for part in item.split(":")) for item in args.extra]
    print(json.dumps(collect(args.years, extra, offline=args.offline), indent=2))


if __name__ == "__main__":
    main()
