# Relay

**Which parcels will arrive late, seen the moment the courier accepts them.**

![The Relay dispatch room](docs/img/room.png)

Relay replays a real day of last-mile delivery. Each parcel gets an arrival range and a chance of
missing a 6-hour target, and the riskiest rise to a watch list while there is still time to act.

**[Live demo](https://web-rho-brown-18.vercel.app)** · **Status: in progress.** Prediction and the replay are built. Rider reassignment and "What if?" are not.

## Results

Trained on 161,168 parcels, scored on 42,244 later ones the model never saw.

| Measure | Relay | Simple guess |
|---|---|---|
| Arrival time, mean absolute error (minutes) | 92.8 | 121.7 (median for the accept hour) |
| Late risk, Brier score (lower is better) | 0.124 | 0.168 (overall late rate) |
| Late parcels, ROC AUC | 0.815 | 0.5 |
| Arrivals inside the 80% range | 78% | – |

On the replay day (243 parcels, 13 couriers) 18 of 22 warnings came true, out of 39 late parcels.

## Limits

- The data is parcel delivery in Yantai, China, not food delivery.
- It records no promised time. The 6-hour target is this project's own.
- Risk is scored at acceptance and is not yet updated as the day goes on.
- Courier positions between recorded points are estimated.
- The replay is historical. Nothing here is live.

## Run it

```bash
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt     # .venv/bin/pip on macOS and Linux
mkdir data
curl -L -o data/yantai.parquet https://huggingface.co/datasets/Cainiao-AI/LaDe-D/resolve/main/data/delivery_yt-00000-of-00001-cc85c1fcb1d10955.parquet
.venv/Scripts/python -m pytest pipeline
.venv/Scripts/python pipeline/build.py            # trains, scores, writes web/public/data/day.json

cd web && npm install && npm test && npm run dev
```

## Data

[LaDe-D](https://huggingface.co/datasets/Cainiao-AI/LaDe-D) by Cainiao AI, Apache-2.0. The repository
includes one day derived from it (`web/public/data/day.json`).
