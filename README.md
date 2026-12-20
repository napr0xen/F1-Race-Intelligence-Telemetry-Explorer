# ApexLap

F1 race intelligence and telemetry explorer: browse a session, inspect it lap by lap, and compare up to four drivers from any constructor. Built on [FastF1](https://docs.fastf1.dev/).

> Unofficial project. FastF1 is a community project; neither it nor ApexLap is affiliated with Formula 1, the FIA or any team.

## Features

- **Race Overview**: summary, classification, lap-time progression, driver and constructor pace.
- **Lap Explorer**: team → driver → lap filtering, sectors, tyres, stints, pit laps, single-driver telemetry.
- **Driver Comparison**: 2–4 drivers, lap and position progression, sector bests, tyre stints, speed/throttle/brake/gear overlays against distance.

## Stack and architecture

React, TypeScript, Vite, Tailwind, Plotly · Python, FastAPI, FastF1, pandas.

```
Browser ──/api──> Vite proxy ──> FastAPI routes ──> services ──> loader.py ──> FastF1
                                   (JSON-safe transforms)        (memory LRU)    ├─ .fastf1-cache/
                                                                                 └─ F1 live timing / Jolpica
```

The API is described in `occ-files/backend/API_CONTRACTS.md`.

## Install

Needs Python 3.10+ (tested on 3.12) and Node.js 20.19+ (tested on 26).

```bash
python3 -m venv backend/.venv
```

```bash
backend/.venv/bin/pip install -r backend/requirements.txt
```

```bash
npm --prefix frontend install
```

## Run

Backend, in one terminal from the repository root:

```bash
backend/.venv/bin/uvicorn app.main:app --app-dir backend --port 8000
```

Frontend, in a second terminal:

```bash
npm --prefix frontend run dev
```

Open the address Vite prints (normally http://localhost:5173).

## FastF1 authentication

The F1 live timing service rejects anonymous requests (HTTP 401, checked 2026-12-20). FastF1 then falls back to its public mirror, which on that date served 2021 and 2022 sessions but not 2018-2020 or 2023-2026. Without an F1 account you get:

- Season, event and classification data for any season.
- Laps and telemetry for sessions in the local cache or on the mirror.

To load other sessions, export your own F1 account login before starting the backend:

```bash
export F1_USERNAME='you@example.com'
```

```bash
read -rs F1_PASSWORD && export F1_PASSWORD
```

The app does not read `.env` files; `.env.example` only lists the variables. Never commit credentials. Authenticated loading has not been tested in this project.

## Tyre Intelligence (machine learning)

Estimates how tyre age affects lap pace. It does **not** measure physical tyre wear. In short: fuel and track evolution are removed with per-race lap effects from training races; a model predicts the tyre effect since each stint's first three clean laps; lap time = that anchor + tyre effect + a fuel/track trend.

Train (needs network or cache; FastF1 limits requests per hour, so a full download may need a second run later):

```bash
cd backend && .venv/bin/python -m app.ml.data_collection
```

```bash
cd backend && .venv/bin/python -m app.ml.train
```

```bash
cd backend && .venv/bin/python -m app.ml.evaluate
```

`data_collection --offline` uses only the cache. Outputs go to `ml-data/` and `models/` (both gitignored). macOS may need `brew install libomp` for XGBoost.

Results on 2026-12-20 (28 races with usable dry stints: 2021, part of 2022 and the 2024 Belgian GP; 16 train, 6 validation, 6 test; error in seconds per lap on unseen test races):

| Model | Test MAE |
|---|---|
| XGBoost (selected on validation) | 1.03 |
| Ridge | 1.31 |
| No tyre model (stint pace + fuel trend) | 0.93 |
| Opening stint pace carried forward | 1.13 |

The table above forecasts each stint from its first three clean laps. The app instead re-anchors on the **last three clean laps** before the chosen lap, which is much more accurate (1-10 laps ahead, unseen races):

| Forecast | Validation MAE | Test MAE |
|---|---|---|
| Tyre model, last 3 laps (used by the app) | 0.58 | 0.68 |
| No tyre model, last 3 laps | 0.66 | 0.65 |
| Tyre model, first 3 laps | 0.91 | 1.10 |

**The tyre model has still not been shown to beat using no tyre model**: it wins on validation races and loses slightly on test races. Uncertainty bands covered 70% of test forecasts against a nominal 80%.

## Data notes

- Lap timing and telemetry exist from 2018 onwards, subject to what F1 published for the session.
- Missing values show as "—". Nothing is estimated.
- Average lap uses valid laps only: timed, not deleted, not lap 1, not a pit in/out lap, green track.
- Per-lap position is as timed on track, so it can differ from the official result after a penalty or disqualification.
- No time-delta chart: the samples are not aligned well enough for a reliable one.
- The first load of a session downloads data and can take a while; later loads use the cache.

## Tests

All tests live in `tests/` and use synthetic fixtures (no network).

```bash
backend/.venv/bin/python -m pytest
```

```bash
npm --prefix frontend test
```

```bash
npm --prefix frontend run build
```

Optional smoke test against real data (needs the 2024 Belgian GP race in `.fastf1-cache/` or F1 credentials, and port 8000 free):

```bash
./tests/scripts/smoke.sh
```
