"use client";
import { useEffect, useRef, useState } from "react";
import { MAX_SIZE, MIN_SIZE, cleanOpts, optsLabel } from "../lib/premoveRules.mjs";

const SIDE = { w: "White", b: "Black" };

/** Premove Chess lobby: the host picks colour, rules and board size, then shares the code. */
export function MpLobby({ mp }) {
  const [s, setS] = useState({ color: "r", kingCapture: false, board: "8", cw: "12", ch: "12" });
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
          <div className="field">Rules
            <div className="seg" role="group" aria-label="Rules">
              <button type="button" aria-pressed={!s.kingCapture} onClick={() => set("kingCapture", false)}>Checkmate</button>
              <button type="button" aria-pressed={s.kingCapture} onClick={() => set("kingCapture", true)}>King capture</button>
            </div>
            <span className="note">{s.kingCapture ? "No checks. Take the king to win." : "Standard chess rules."}</span>
          </div>
          <div className="field">Board
            <div className="seg" role="group" aria-label="Board size">
              {[["8", "8×8"], ["15", "15×15"], ["custom", "Custom"]].map(([v, label]) => (
                <button type="button" key={v} aria-pressed={s.board === v} onClick={() => set("board", v)}>{label}</button>
              ))}
            </div>
          </div>
          {s.board === "custom" && (
            <div className="two">
              {[["cw", "Width"], ["ch", "Height"]].map(([k, label]) => (
                <label className="field" key={k}>{label} ({MIN_SIZE}–{MAX_SIZE})
                  <input className="input" type="number" min={MIN_SIZE} max={MAX_SIZE} value={s[k]}
                    onChange={(e) => set(k, e.target.value)}
                    onBlur={() => set(k, String(cleanOpts({ w: s[k] }).w))} />
                </label>
              ))}
            </div>
          )}
          <button type="button" className="btn" onClick={() => mp.create(s.color, cleanOpts({
            kingCapture: s.kingCapture,
            w: s.board === "custom" ? s.cw : s.board,
            h: s.board === "custom" ? s.ch : s.board,
          }))}>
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
                <b>{r.host}</b> · {optsLabel(r.opts)}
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
