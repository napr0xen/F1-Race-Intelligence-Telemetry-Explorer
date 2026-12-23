"""Export one cached race as static JSON for the GitHub Pages demo.

Usage: backend/.venv/bin/python scripts/export_demo.py <out_dir>
"""
import json
import re
import sys
from itertools import combinations
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

YEAR, ROUND, DRIVERS = 2021, 1, ["BOT", "HAM", "NOR", "VER"]
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
client = TestClient(app)


def key(url):  # must match demoUrl() in frontend/src/services/api.ts
    return re.sub(r"[^A-Za-z0-9]", "_", url.removeprefix("/api/"))


def save(url, body=None):
    if body is None:
        r = client.get(url)
        if r.status_code != 200:
            return None
        body = r.json()
    (out / f"{key(url)}.json").write_text(json.dumps(body, separators=(",", ":")))
    return body


save("/api/seasons", {"seasons": [YEAR], "default": YEAR})
events = client.get(f"/api/seasons/{YEAR}/events").json()["events"]
save(f"/api/seasons/{YEAR}/events", {"events": [e for e in events if e["round"] == ROUND]})
sessions = client.get(f"/api/events/{YEAR}/{ROUND}/sessions").json()["sessions"]
save(f"/api/events/{YEAR}/{ROUND}/sessions", {"sessions": [s for s in sessions if s["code"] == "R"]})

base = f"/api/sessions/{YEAR}/{ROUND}/R"
assert save(f"{base}/overview") and save(f"{base}/drivers")
laps = save(f"{base}/laps")["laps"]
for d in DRIVERS:
    for lap in [x["lap"] for x in laps if x["driver"] == d]:
        save(f"{base}/telemetry?driver={d}&lap={lap}")
groups = [",".join(c) for n in (2, 3, 4) for c in combinations(DRIVERS, n)]
for g in groups:
    save(f"{base}/tyre-comparison?drivers={g}")
    for lap in sorted({x["lap"] for x in laps}):
        save(f"{base}/compare?drivers={g}&lap={lap}")
analysis = save(f"{base}/tyre-analysis")
for s in analysis["stints"]:
    if s["driver"] in DRIVERS:
        starts = [x["lap"] for x in s["laps"] if x["excluded"] is None][2:]
        for h in (5, 10):
            url = f"{base}/tyre-predictions?driver={s['driver']}&stint={s['stint']}&horizon={h}"
            save(url)
            for start in starts:
                save(f"{url}&from_lap={start}")
print(len(list(out.iterdir())), "files")
