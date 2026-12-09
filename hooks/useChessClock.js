"use client";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";

const fresh = (ms) => ({ w: ms, b: ms, active: null, since: 0 });

/**
 * Chess clock driven by the number of plies played.
 *  - Neither clock runs until both sides have made their first move.
 *  - Increment (Fischer) is added after every move except each side's first.
 *  - Undo restores the clocks to how they were at that point.
 *  - `flagged` = colour whose time ran out.
 *
 * tc = { min, inc } (min 0 = untimed) · plies = moves played so far
 * turn = side to move · gameOver = game ended on the board (mate, draw…)
 */
export function useChessClock({ tc, plies, turn, gameOver }) {
  const timed = tc.min > 0;
  const clocks = useRef(null);
  const snaps = useRef([]);
  const prev = useRef(0);
  const [flagged, setFlagged] = useState(null);
  const [, bump] = useReducer((x) => x + 1, 0);

  if (!clocks.current) {
    clocks.current = fresh(tc.min * 60000);
    snaps.current = [{ w: clocks.current.w, b: clocks.current.b }];
  }

  const remaining = useCallback((color) => {
    const k = clocks.current;
    return k[color] - (k.active === color ? performance.now() - k.since : 0);
  }, []);
  const activeColor = useCallback(() => clocks.current.active, []);

  /** Start a fresh game with this time control. */
  const reset = useCallback((t) => {
    const ms = t.min * 60000;
    clocks.current = fresh(ms);
    snaps.current = [{ w: ms, b: ms }];
    prev.current = 0;
    setFlagged(null);
    bump();
  }, []);

  // React to moves / undos
  useEffect(() => {
    const n = plies;
    const p = prev.current;
    prev.current = n;
    if (!timed || n === p) return;
    const k = clocks.current;
    const t = performance.now();

    if (n > p) {
      const mover = n % 2 === 1 ? "w" : "b";
      if (k.active === mover) k[mover] -= t - k.since;
      k.active = null;
      if (k[mover] <= 0) {
        k[mover] = 0;
        setFlagged(mover);
      } else {
        if (n > 2) k[mover] += tc.inc * 1000;
        if (n >= 2 && !gameOver) {
          k.active = turn;
          k.since = t;
        }
      }
      snaps.current[n] = { w: k.w, b: k.b };
    } else {
      const sn = snaps.current[n] ?? snaps.current[0];
      k.w = sn.w;
      k.b = sn.b;
      snaps.current.length = n + 1;
      k.active = n >= 2 && !gameOver ? turn : null;
      k.since = t;
      setFlagged(null);
    }
    bump();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plies]);

  // Detect flag fall while a clock is running
  useEffect(() => {
    if (!timed || gameOver || flagged) return;
    const id = setInterval(() => {
      const k = clocks.current;
      const c = k.active;
      if (c && remaining(c) <= 0) {
        k[c] = 0;
        k.active = null;
        setFlagged(c);
      }
    }, 50);
    return () => clearInterval(id);
  }, [timed, gameOver, flagged, remaining]);

  return { timed, flagged, remaining, activeColor, reset };
}
