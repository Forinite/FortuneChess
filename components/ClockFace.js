"use client";
import { useEffect, useReducer } from "react";
import { fmtClock } from "../lib/timeControl";

/**
 * One player's bar. With a `clock` ({ remaining(color), activeColor() }) it shows the
 * time and ticks on its own (so the board doesn't re-render 10x a second);
 * without one it just shows the name.
 */
export default function ClockFace({ clock, color, name, flagged = false }) {
  const [, tick] = useReducer((x) => x + 1, 0);
  const hasClock = !!clock;
  useEffect(() => {
    if (!hasClock) return;
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [hasClock]);

  if (!clock) return <div className="clock"><span>{name}</span></div>;
  const ms = Math.max(0, clock.remaining(color));
  const active = clock.activeColor() === color;
  return (
    <div className={`clock${active ? " active" : ""}${ms < 10000 ? " low" : ""}${flagged ? " flagged" : ""}`}>
      <span>{name}</span>
      <b>{fmtClock(ms)}</b>
    </div>
  );
}
