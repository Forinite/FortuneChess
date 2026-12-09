"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { resolveTc, tcLabel } from "../lib/timeControl";
import TimeControlFields from "./TimeControlFields";

const SIDE = { w: "White", b: "Black" };

/** Lobby shared by the multiplayer variants. `withTime` shows the time-control picker. */
export function MpLobby({ mp, withTime = true }) {
  const [s, setS] = useState({ color: "r", tcId: "10+0", cMin: "10", cInc: "0" });
  const [code, setCode] = useState("");
  const [name, setName] = useState(mp.name);
  const set = (k, v) => setS((p) => ({ ...p, [k]: v }));
  const consumed = useRef(false);

  useEffect(() => setName(mp.name), [mp.name]);

  // Open via an invite link: ...?room=ABCD
  useEffect(() => {
    if (mp.status !== "open" || consumed.current) return;
    const c = new URLSearchParams(window.location.search).get("room");
    if (!c) return;
    consumed.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    mp.join(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mp.status]);

  return (
    <div className="stack">
      <label className="field namefield">Your name
        <input className="input" value={name} maxLength={20}
          onChange={(e) => setName(e.target.value)} onBlur={() => mp.rename(name)} />
      </label>

      <div className="lobby">
        <div className="card stack">
          <div className="card-title">Create a game</div>
          <div className="field">Play as
            <div className="seg" role="group" aria-label="Play as">
              {[["r", "Random"], ["w", "White"], ["b", "Black"]].map(([v, label]) => (
                <button type="button" key={v} aria-pressed={s.color === v} onClick={() => set("color", v)}>{label}</button>
              ))}
            </div>
          </div>
          {withTime && <TimeControlFields s={s} set={set} />}
          <button type="button" className="btn" onClick={() => mp.create(s.color, withTime ? resolveTc(s) : { min: 0, inc: 0 })}>
            Create game
          </button>
        </div>

        <div className="card stack">
          <div className="card-title">Join with a code</div>
          <div className="row nowrap">
            <input className="input code" value={code} maxLength={4} placeholder="ABCD" aria-label="Room code"
              onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button type="button" className="btn" disabled={code.length < 4} onClick={() => mp.join(code)}>Join</button>
          </div>

          <div className="card-title spaced">Open games</div>
          {mp.lobby.length === 0 && <p className="muted small">None right now — create one and share the code.</p>}
          {mp.lobby.map((r) => (
            <div className="open" key={r.code}>
              <span>
                <b>{r.host}</b>{withTime ? ` · ${tcLabel(r.tc)}` : ""}
                <span className="muted small block">You&apos;d play {SIDE[r.yourColor]} · {r.code}</span>
              </span>
              <button type="button" className="btn secondary sm" onClick={() => mp.join(r.code)}>Join</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Shown when you're already seated in a game of a different multiplayer variant. */
export function WrongVariant({ mp, room }) {
  const premove = room.variant === "premove";
  return (
    <div className="card stack" style={{ maxWidth: 440 }}>
      <div className="status">You&apos;re already in a {premove ? "Premove Chess" : "Multiplayer chess"} game.</div>
      <div className="row">
        <Link href={`/play/${premove ? "premovechess" : "multiplayer"}`} className="btn">Go to it</Link>
        <button type="button" className="btn secondary" onClick={mp.leave}>Leave it</button>
      </div>
    </div>
  );
}
