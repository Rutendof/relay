import { useEffect, useMemo, useRef, useState } from "react";
import { FLAG, isOpen, positionAt } from "./replay.js";

const INK = "#171511";
const RED = "#d93a16";
const PAPER = "#f1ede2";

function bounds(points) {
  const at = (arr, q) => arr[Math.floor(q * (arr.length - 1))];
  const xs = points.map((p) => p[0]).sort((a, b) => a - b);
  const ys = points.map((p) => p[1]).sort((a, b) => a - b);
  return { x0: at(xs, 0.01), x1: at(xs, 0.99), y0: at(ys, 0.01), y1: at(ys, 0.99) };
}

export default function Map({ data, tracks, t, selected, onSelect }) {
  const canvas = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const box = useMemo(() => bounds(data.parcels.map((p) => p.to).filter(Boolean)), [data]);

  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    watch.observe(canvas.current);
    return () => watch.disconnect();
  }, []);

  const project = useMemo(() => {
    const squash = Math.cos((((box.y0 + box.y1) / 2) * Math.PI) / 180);
    const pad = 36;
    const scale = Math.min(
      (size.w - pad * 2) / ((box.x1 - box.x0) * squash),
      (size.h - pad * 2) / (box.y1 - box.y0),
    );
    return ([lng, lat]) => [
      size.w / 2 + (lng - (box.x0 + box.x1) / 2) * squash * scale,
      size.h / 2 - (lat - (box.y0 + box.y1) / 2) * scale,
    ];
  }, [box, size]);

  useEffect(() => {
    const el = canvas.current;
    if (!size.w) return;
    const ratio = window.devicePixelRatio || 1;
    el.width = size.w * ratio;
    el.height = size.h * ratio;
    const g = el.getContext("2d");
    g.scale(ratio, ratio);

    // The city, drawn only from where parcels have been delivered before.
    g.fillStyle = "rgba(23,21,17,.22)";
    for (const point of data.ground) {
      const [x, y] = project(point);
      g.fillRect(x, y, 1.6, 1.6);
    }

    for (const p of data.parcels) {
      if (!p.to || !isOpen(p, t)) continue;
      const [x, y] = project(p.to);
      const hot = p.risk >= FLAG;
      g.fillStyle = hot ? RED : INK;
      const s = hot ? 7 : 4;
      g.fillRect(x - s / 2, y - s / 2, s, s);
    }

    const chosen = data.parcels.find((p) => p.id === selected);
    if (chosen?.to) {
      const here = positionAt(tracks[chosen.c], Math.min(t, chosen.d)) || chosen.from;
      const [x, y] = project(chosen.to);
      if (here) {
        g.setLineDash([5, 4]);
        g.strokeStyle = RED;
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(...project(here));
        g.lineTo(x, y);
        g.stroke();
        g.setLineDash([]);
      }
      g.strokeStyle = RED;
      g.lineWidth = 2;
      g.strokeRect(x - 9, y - 9, 18, 18);
    }

    g.font = "600 11px 'IBM Plex Mono', monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    tracks.forEach((track, i) => {
      const point = positionAt(track, t);
      if (!point) return;
      const [x, y] = project(point);
      g.beginPath();
      g.arc(x, y, 10, 0, Math.PI * 2);
      g.fillStyle = chosen?.c === i ? RED : INK;
      g.fill();
      g.strokeStyle = PAPER;
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = PAPER;
      g.fillText(String(i + 1), x, y + 0.5);
    });
  }, [data, tracks, t, selected, size, project]);

  const pick = (event) => {
    const r = canvas.current.getBoundingClientRect();
    const mx = event.clientX - r.left;
    const my = event.clientY - r.top;
    let best = null;
    let near = 14;
    for (const p of data.parcels) {
      if (!p.to || !isOpen(p, t)) continue;
      const [x, y] = project(p.to);
      const dist = Math.hypot(x - mx, y - my);
      if (dist < near) [best, near] = [p.id, dist];
    }
    if (best) onSelect(best);
  };

  return (
    <canvas
      ref={canvas}
      className="map"
      onClick={pick}
      role="img"
      aria-label="Map of couriers and open parcels. The watch list beside it holds the same parcels as text."
    />
  );
}
