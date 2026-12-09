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
    <div className="lobby">
      <div className="panel">
        <strong>Your name</strong>
        <input className="text" value={name} maxLength={20}
          onChange={(e) => setName(e.target.value)} onBlur={() => mp.rename(name)} />
      </div>

      <div className="panel">
        <strong>Create a game</strong>
        <label>Play as
          <select value={s.color} onChange={(e) => set("color", e.target.value)}>
            <option value="r">Random</option>
            <option value="w">White</option>
            <option value="b">Black</option>
          </select>
        </label>
        {withTime && <TimeControlFields s={s} set={set} />}
        <button onClick={() => mp.create(s.color, withTime ? resolveTc(s) : { min: 0, inc: 0 })}>Create game</button>
      </div>

      <div className="panel">
        <strong>Join with a code</strong>
        <div className="row">
          <input className="text code" value={code} maxLength={4} placeholder="ABCD"
            onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <button disabled={code.length < 4} onClick={() => mp.join(code)}>Join</button>
        </div>
      </div>

      <div className="panel">
        <strong>Open games on your network</strong>
        {mp.lobby.length === 0 && <div className="small">None right now — create one and share the code.</div>}
        {mp.lobby.map((r) => (
          <div className="open" key={r.code}>
            <span>
              <b>{r.host}</b>{withTime ? ` · ${tcLabel(r.tc)}` : ""}
              <div className="small">You'd play {SIDE[r.yourColor]} · {r.code}</div>
            </span>
            <button onClick={() => mp.join(r.code)}>Join</button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Shown when you're already seated in a game of a different multiplayer variant. */
export function WrongVariant({ mp, room }) {
  const premove = room.variant === "premove";
  return (
    <div className="panel" style={{ maxWidth: 420 }}>
      <div className="status">You're already in a {premove ? "Premove Chess" : "Multiplayer chess"} game.</div>
      <div className="row">
        <Link href={`/play/${premove ? "premovechess" : "multiplayer"}`}><button>Go to it</button></Link>
        <button className="alt" onClick={mp.leave}>Leave it</button>
      </div>
    </div>
  );
}
