"use client";

import { useEffect, useState } from "react";

const pad = (n) => String(n).padStart(2, "0");

function timeLeft(deadline) {
  const ms = new Date(deadline).getTime() - Date.now();
  if (ms <= 0) return "00:00:00:00";
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${pad(d)}:${pad(h)}:${pad(m)}:${pad(s)}`;
}

// Live DD:HH:MM:SS countdown, ticking every second.
export default function Countdown({ deadline }) {
  const [left, setLeft] = useState(null);

  useEffect(() => {
    const tick = () => setLeft(timeLeft(deadline));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [deadline]);

  if (!left) return null;

  return <span className="font-semibold text-ink tabular-nums">{left}</span>;
}
