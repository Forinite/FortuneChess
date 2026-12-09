"use client";
import { useEffect, useReducer } from "react";
import { fmtClock } from "../lib/timeControl";
import { Piece } from "./Pieces";

/**
 * One player's strip above/below the board. With a `clock` ({ remaining(color), activeColor() })
 * it shows the time and ticks on its own, so the board doesn't re-render 10x a second.
 */
export default function PlayerBar({ color, name, sub, clock = null, flagged = false, turn = false }) {
  const [, tick] = useReducer((x) => x + 1, 0);
  const hasClock = !!clock;
  useEffect(() => {
    if (!hasClock) return;
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [hasClock]);

  const ms = clock ? Math.max(0, clock.remaining(color)) : 0;
  const running = clock ? clock.activeColor() === color : false;
  return (
    <div className={`player${turn || running ? " on" : ""}${flagged ? " flagged" : ""}`}>
      <span className={`avatar av-${color}`}><Piece piece={`${color}K`} /></span>
      <span className="who">
        <b>{name}</b>
        {sub && <span>{sub}</span>}
      </span>
      {clock && <span className={`clock${running ? " running" : ""}${ms < 10000 ? " low" : ""}`}>{fmtClock(ms)}</span>}
    </div>
  );
}
