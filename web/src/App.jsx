import { useEffect, useMemo, useState } from "react";
import Map from "./Map.jsx";
import { FLAG, clock, isOpen, summary, tracks as buildTracks, wasLate, watchList } from "./replay.js";

const params = new URLSearchParams(location.search);
const SPEEDS = [1, 4, 12]; // replay minutes per tick

export default function App() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/day.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <p className="wait">The replay day could not be loaded. Reload to try again.</p>;
  if (!data) return <p className="wait">Unrolling the day…</p>;
  return <Room data={data} />;
}

function Room({ data }) {
  const { parcels, metrics } = data;
  const [start, end] = useMemo(
    () => {
      // End where 98% are delivered, so a few stragglers do not stretch the day.
      const done = parcels.map((p) => p.d).sort((a, b) => a - b);
      return [Math.min(...parcels.map((p) => p.a)), done[Math.floor(done.length * 0.98)]];
    },
    [parcels],
  );
  const [t, setT] = useState(Number(params.get("t")) || start + 90);
  const [playing, setPlaying] = useState(
    !params.has("t") && !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [speed, setSpeed] = useState(1);
  const [picked, setPicked] = useState(null);
  const tracks = useMemo(() => buildTracks(parcels, data.couriers), [parcels, data.couriers]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setT((v) => (v + SPEEDS[speed] >= end ? start : v + SPEEDS[speed])), 120);
    return () => clearInterval(id);
  }, [playing, speed, start, end]);

  const now = summary(parcels, t, metrics.target_minutes);
  const list = watchList(parcels, t);
  const chosen = parcels.find((p) => p.id === picked) || list[0];
  const target = metrics.target_minutes / 60;

  return (
    <main>
      <header className="mast">
        <h1>Relay</h1>
        <p className="lede">
          Which parcels will miss the {target}-hour target? A replay of {data.date} in one district of {data.city},
          with risk scored the moment each courier accepts.
        </p>
        <time className="now">{clock(t)}</time>
      </header>

      <dl className="tally">
        <div><dt>Out for delivery</dt><dd>{now.open}</dd></div>
        <div className="hot"><dt>Likely late</dt><dd>{now.watch}</dd></div>
        <div><dt>Delivered</dt><dd>{now.done}</dd></div>
        <div><dt>Arrived late</dt><dd>{now.late}</dd></div>
        <div className="score">
          <dt>Warnings that came true</dt>
          <dd>{now.flagged ? <>{now.caught}<small> of {now.flagged}</small></> : "–"}</dd>
        </div>
      </dl>

      <section className="floor">
        <figure className="sheet">
          <Map data={data} tracks={tracks} t={t} selected={chosen?.id} onSelect={setPicked} />
          <figcaption>
            <span><i className="k rider" /> courier</span>
            <span><i className="k due" /> parcel due</span>
            <span><i className="k risk" /> likely late</span>
            <span className="note">Courier positions are estimated between recorded points.</span>
          </figcaption>
        </figure>

        <aside>
          {chosen ? <Slip p={chosen} t={t} target={metrics.target_minutes} /> : <p className="slip">Nothing is out for delivery right now.</p>}
          <h2>Watch list</h2>
          <ol className="board">
            {list.slice(0, 40).map((p) => (
              <li key={p.id}>
                <button type="button" aria-pressed={p.id === chosen?.id} className={p.risk >= FLAG ? "hot" : ""} onClick={() => setPicked(p.id)}>
                  <span>{String(p.id).slice(-4)}</span>
                  <span>courier {p.c + 1}</span>
                  <span>{clock(p.a)}</span>
                  <b>{Math.round(p.risk * 100)}%</b>
                </button>
              </li>
            ))}
          </ol>
        </aside>
      </section>

      <Tape parcels={parcels} start={start} end={end} t={t} onSeek={(v) => { setPlaying(false); setT(v); }}>
        <button type="button" onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button>
        <button type="button" onClick={() => setSpeed((speed + 1) % SPEEDS.length)}>Speed {["1×", "4×", "12×"][speed]}</button>
      </Tape>

      <section className="proof">
        <h2>How far to trust it</h2>
        <p>
          Trained on {metrics.train_parcels.toLocaleString()} parcels, then scored on {metrics.test_parcels.toLocaleString()} from{" "}
          {metrics.test_from} onwards that it never saw.
        </p>
        <table>
          <thead><tr><th scope="col">Measure</th><th scope="col">Relay</th><th scope="col">Simple guess</th></tr></thead>
          <tbody>
            <tr><th scope="row">Arrival time, average miss (minutes)</th><td>{metrics.mae_model}</td><td>{metrics.mae_baseline}</td></tr>
            <tr><th scope="row">Late-risk error (Brier, lower is better)</th><td>{metrics.late_brier}</td><td>{metrics.late_brier_baseline}</td></tr>
            <tr><th scope="row">Ranking late parcels (AUC, 0.5 is a coin flip)</th><td>{metrics.late_auc}</td><td>0.5</td></tr>
            <tr><th scope="row">Arrivals inside the predicted range (aim 80%)</th><td>{Math.round(metrics.range_coverage * 100)}%</td><td>–</td></tr>
          </tbody>
        </table>
        <p className="fine">
          Data: LaDe last-mile delivery records from Cainiao, Apache-2.0. Parcels in China, not food delivery. The data
          holds no promised time, so the {target}-hour target is this project's own. Reassignment and “What if?” are not built yet.
        </p>
      </section>
    </main>
  );
}

function Slip({ p, t, target }) {
  const scale = Math.max(p.p90, p.d - p.a, target) * 1.08;
  const at = (m) => `${(m / scale) * 100}%`;
  const delivered = !isOpen(p, t) && p.d <= t;
  return (
    <article className="slip">
      <p className="slip-id">Parcel {String(p.id).slice(-4)} <span>courier {p.c + 1}, already holding {p.held}</span></p>
      <p className="slip-risk"><b>{Math.round(p.risk * 100)}%</b> chance of being late</p>
      <div className="range" aria-hidden="true">
        <span className="band" style={{ left: at(p.p10), width: at(p.p90 - p.p10) }} />
        <span className="mid" style={{ left: at(p.p50) }} />
        <span className="limit" style={{ left: at(target) }} />
        {delivered && <span className="real" style={{ left: at(p.d - p.a) }} />}
      </div>
      <p className="slip-text">
        Accepted {clock(p.a)}. Expected {clock(p.a + p.p50)}, likely between {clock(p.a + p.p10)} and {clock(p.a + p.p90)}.
        {" "}Target {clock(p.a + target)}.
      </p>
      {!delivered && t > p.a + target && <p className="stamp late">Overdue · still out</p>}
      {delivered && (
        <p className={`stamp ${wasLate(p, target) ? "late" : ""}`}>
          {wasLate(p, target) ? "Late" : "On time"} · {clock(p.d)}
        </p>
      )}
    </article>
  );
}

function Tape({ parcels, start, end, t, onSeek, children }) {
  const bars = useMemo(
    () => Array.from({ length: 96 }, (_, i) => {
      const at = start + ((end - start) * i) / 95;
      const open = parcels.filter((p) => isOpen(p, at));
      return { at, all: open.length, hot: open.filter((p) => p.risk >= FLAG).length };
    }),
    [parcels, start, end],
  );
  const top = Math.max(1, ...bars.map((b) => b.all));
  return (
    <section className="tape">
      <div className="keys">{children}</div>
      <div className="reel">
        <div className="bars" aria-hidden="true">
          {bars.map((b) => (
            <span key={b.at} className={b.at <= t ? "past" : ""} style={{ height: `${(b.all / top) * 100}%` }}>
              <i style={{ height: `${b.all ? (b.hot / b.all) * 100 : 0}%` }} />
            </span>
          ))}
        </div>
        <input type="range" min={start} max={end} value={t} aria-label="Time of day" aria-valuetext={clock(t)} onChange={(e) => onSeek(Number(e.target.value))} />
        <p className="ends"><span>{clock(start)}</span><span>parcels out, red share likely late</span><span>{clock(end)}</span></p>
      </div>
    </section>
  );
}
