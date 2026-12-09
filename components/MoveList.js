"use client";
import { useEffect, useRef } from "react";

/** Standard two-column score sheet: "1. e4 e5". `sans` is the flat list of SAN moves. */
export default function MoveList({ sans, empty = "No moves yet." }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [sans.length]);

  const rows = [];
  for (let i = 0; i < sans.length; i += 2) rows.push([i / 2 + 1, sans[i], sans[i + 1] ?? ""]);
  const last = sans.length - 1;
  return (
    <div className="moves" ref={ref}>
      {rows.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        rows.map(([n, w, b], r) => (
          <div className="mv" key={n}>
            <span className="n">{n}.</span>
            <span className={r * 2 === last ? "cur" : ""}>{w}</span>
            <span className={r * 2 + 1 === last ? "cur" : ""}>{b}</span>
          </div>
        ))
      )}
    </div>
  );
}
