"use client";
import { TC_GROUPS } from "../lib/timeControl";

/** Time-control picker. `s` needs { tcId, cMin, cInc }; `set(key, value)` updates it. */
export default function TimeControlFields({ s, set }) {
  return (
    <>
      <label className="field">Time control
        <select className="input" value={s.tcId} onChange={(e) => set("tcId", e.target.value)}>
          <option value="none">Unlimited</option>
          {TC_GROUPS.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.items.map(([m, i]) => (
                <option key={`${m}+${i}`} value={`${m}+${i}`}>{m} + {i}</option>
              ))}
            </optgroup>
          ))}
          <option value="custom">Custom…</option>
        </select>
      </label>
      {s.tcId === "custom" && (
        <div className="two">
          <label className="field">Minutes
            <input className="input" type="number" min="0.25" max="180" step="0.25" value={s.cMin}
              onChange={(e) => set("cMin", e.target.value)} />
          </label>
          <label className="field">Increment (s)
            <input className="input" type="number" min="0" max="60" step="1" value={s.cInc}
              onChange={(e) => set("cInc", e.target.value)} />
          </label>
        </div>
      )}
    </>
  );
}
