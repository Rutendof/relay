// What the dispatch room knows at a given minute of the day.
export const FLAG = 0.5; // late-risk at which a parcel goes on the watch list

export const clock = (m) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.floor(m % 60)).padStart(2, "0")}`;

export const isOpen = (p, t) => p.a <= t && t < p.d;
export const wasLate = (p, target) => p.d - p.a > target;

export function summary(parcels, t, target) {
  const s = { open: 0, watch: 0, done: 0, late: 0, flagged: 0, caught: 0 };
  for (const p of parcels) {
    if (isOpen(p, t)) {
      s.open++;
      if (p.risk >= FLAG) s.watch++;
    } else if (p.d <= t) {
      s.done++;
      const late = wasLate(p, target);
      if (late) s.late++;
      if (p.risk >= FLAG) {
        s.flagged++;
        if (late) s.caught++;
      }
    }
  }
  return s;
}

export const watchList = (parcels, t) =>
  parcels.filter((p) => isOpen(p, t)).sort((x, y) => y.risk - x.risk || x.a - y.a);

// Each courier's recorded points in time order. Between two points we only estimate.
export function tracks(parcels, couriers) {
  const out = Array.from({ length: couriers }, () => []);
  for (const p of parcels) {
    if (p.from) out[p.c].push([p.a, p.from]);
    if (p.to) out[p.c].push([p.d, p.to]);
  }
  out.forEach((track) => track.sort((x, y) => x[0] - y[0]));
  return out;
}

export function positionAt(track, t) {
  if (!track.length || t < track[0][0] || t > track[track.length - 1][0]) return null;
  let i = 1;
  while (i < track.length && track[i][0] < t) i++;
  if (i === track.length) return track[i - 1][1];
  const [t0, a] = track[i - 1];
  const [t1, b] = track[i];
  const f = t1 === t0 ? 1 : (t - t0) / (t1 - t0);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}
