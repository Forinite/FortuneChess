"use client";
import { Chess } from "chess.js";
import Link from "next/link";
import { useEffect, useMemo, useReducer, useState } from "react";
import { Chessboard } from "react-chessboard";
import ClockFace from "../../components/ClockFace";
import InviteBox from "../../components/InviteBox";
import PromotionPicker from "../../components/PromotionPicker";
import { MpLobby, WrongVariant } from "../../components/MpLobby";
import { useBoardInput, useShowHints } from "../../hooks/useBoardInput";
import { useMultiplayer } from "../../hooks/useMultiplayer";
import { premoveTargets } from "../../lib/premoveGeometry";
import { THEMES } from "../../lib/themes";
import { fmtClock } from "../../lib/timeControl";

const SIDE = { w: "White", b: "Black" };
const MAX_PLAN = 300;

const START = (() => {
  const pos = {};
  for (const row of new Chess().board()) for (const p of row) if (p) pos[p.square] = p.color + p.type.toUpperCase();
  return pos;
})();

/**
 * Your planning board: only YOUR moves are applied; the opponent's pieces stay on their
 * starting squares (you can't know what they'll do). Premoves must follow how the piece moves
 * (see lib/premoveGeometry.js); whether they are really legal is decided by the server when
 * they are played. Moving onto one of your own pieces "captures" it here (a recapture if the
 * opponent takes there first).
 */
function applyPlan(plan, color) {
  const pos = { ...START };
  for (const u of plan) {
    const from = u.slice(0, 2), to = u.slice(2, 4), promo = u[4];
    const piece = pos[from];
    if (!piece) continue;
    delete pos[from];
    if (piece[1] === "K" && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
      const r = from[1];
      const [rf, rt] = to[0] === "g" ? [`h${r}`, `f${r}`] : [`a${r}`, `d${r}`];
      if (pos[rf]) { pos[rt] = pos[rf]; delete pos[rf]; }
    }
    pos[to] = piece[1] === "P" && (to[1] === "8" || to[1] === "1") ? color + (promo || "q").toUpperCase() : piece;
  }
  return pos;
}

const fmtMove = (u) => `${u.slice(0, 2)}→${u.slice(2, 4)}${u[4] ? `=${u[4].toUpperCase()}` : ""}`;

export default function PremoveChess() {
  const mp = useMultiplayer("premove");
  return (
    <div className="wrap">
      <Link href="/" className="back">← All variants</Link>
      <h1>⏩ Premove Chess</h1>
      {mp.error && <div className="toast">{mp.error}</div>}

      {mp.replaced ? (
        <p className="err">This tab was replaced by another tab using the same session. Reload this page to continue.</p>
      ) : (
        <>
          {mp.status !== "open" && (
            <p className={mp.everOpened ? "small" : "err"}>
              {mp.everOpened
                ? "Connection lost — reconnecting…"
                : mp.status === "connecting"
                  ? "Connecting to the game server…"
                  : <>Can't reach the game server. Start the app with <code>npm run dev</code> (not plain <code>next dev</code>) and allow port 3738 through your firewall.</>}
            </p>
          )}
          {mp.status === "open" || mp.room
            ? mp.room
              ? mp.room.variant !== "premove" ? <WrongVariant mp={mp} room={mp.room} /> : <Game mp={mp} />
              : (
                <>
                  <p className="small" style={{ maxWidth: 640 }}>
                    Both players get one minute to queue as many moves as they like — without seeing the other's pieces move.
                    Then the game plays itself, White's premove, Black's premove, and so on. Make an illegal premove,
                    or run out of premoves on your turn, and you lose.
                  </p>
                  <MpLobby mp={mp} withTime={false} />
                </>
              )
            : null}
        </>
      )}
    </div>
  );
}

function PlanTimer({ room }) {
  const [, tick] = useReducer((x) => x + 1, 0);
  useEffect(() => {
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, []);
  const ms = Math.max(0, room.planLeft - (performance.now() - room.recvAt));
  return (
    <div className="plantimer">
      <div className="row between"><span>Planning time left</span><b className={ms < 10000 ? "low" : ""}>{fmtClock(ms)}</b></div>
      <div className="timerbar"><div style={{ width: `${(ms / room.planTotal) * 100}%` }} /></div>
    </div>
  );
}

function Chips({ moves, done = 0, bad = -1, current = -1 }) {
  if (!moves.length) return <div className="small">— none —</div>;
  return (
    <div className="plist">
      {moves.map((u, i) => (
        <span key={i} className={`chip${i < done ? " done" : ""}${i === bad ? " bad" : ""}${i === current ? " cur" : ""}`}>
          {i + 1}. {fmtMove(u)}
        </span>
      ))}
    </div>
  );
}

function resultText(room) {
  const r = room.result;
  if (!r) return "";
  const who = r.winner === room.you ? "You win" : r.winner ? "You lose" : "Draw";
  if (!r.winner) return `${who} — ${r.reason}`;
  const how =
    r.reason === "checkmate" ? `${SIDE[r.winner]} wins by checkmate`
    : r.reason === "out of premoves" ? `${SIDE[r.loser]} ran out of premoves`
    : r.reason === "illegal premove" ? `${SIDE[r.loser]}'s premove ${fmtMove(r.failed.move)} was illegal`
    : `${SIDE[r.winner]} wins by resignation`;
  return `${who} — ${how}`;
}

function Game({ mp }) {
  const { room } = mp;
  const you = room.you;
  const other = you === "w" ? "b" : "w";
  const [flip, setFlip] = useState(false);
  const [theme, setTheme] = useState("Brown Wood");
  const [plan, setPlan] = useState(room.plan ?? []);

  // New round (first game / rematch) -> start from the server's (empty) plan
  useEffect(() => setPlan(room.plan ?? []), [room.round]);

  const planning = room.status === "planning";
  const planPos = useMemo(() => applyPlan(plan, you), [plan, you]);
  const orientation = (you === "w") !== flip ? "white" : "black";
  const bottom = orientation === "white" ? "w" : "b";
  const top = bottom === "w" ? "b" : "w";
  const [light, dark] = THEMES[theme];

  const edit = (next) => {
    setPlan(next);
    mp.plan(next);
  };
  const addMove = (from, to, promo) => {
    const left = room.planLeft - (performance.now() - room.recvAt);
    if (!planning || left <= 0 || plan.length >= MAX_PLAN) return false;
    const piece = planPos[from];
    if (!piece || piece[0] !== you || from === to) return false;
    // only squares this piece could ever move to (own pieces may be "captured": it's a recapture)
    if (!premoveTargets(planPos, from, plan).includes(to)) return false;
    const isPromo = piece[1] === "P" && (to[1] === "8" || to[1] === "1");
    edit([...plan, from + to + (isPromo ? promo || "q" : "")]);
    return true;
  };

  // Click a piece, then a square (or drag); optionally show where the piece can premove to
  const [showHints, toggleHints] = useShowHints();
  const input = useBoardInput({
    resetKey: `${planning}|${plan.join(",")}`,
    color: you,
    showHints,
    canSelect: (sq) => planning && planPos[sq]?.[0] === you,
    getTargets: (sq) => premoveTargets(planPos, sq, plan),
    hasPiece: (sq) => !!planPos[sq],
    isPromotion: (from, to) => planPos[from] === you + "P" && (to[1] === "8" || to[1] === "1"),
    onMove: (from, to, promo) => addMove(from, to, promo),
  });

  const position = planning ? planPos : room.status === "waiting" ? START : room.fen;

  const squareStyles = {};
  const hl = "rgba(255,214,0,.4)";
  if (planning && plan.length) {
    const u = plan[plan.length - 1];
    squareStyles[u.slice(0, 2)] = { background: "rgba(58,123,213,.45)" };
    squareStyles[u.slice(2, 4)] = { background: "rgba(58,123,213,.45)" };
  } else if (!planning && room.last) {
    squareStyles[room.last.from] = { background: hl };
    squareStyles[room.last.to] = { background: hl };
  }
  const arrows = planning
    ? plan.slice(-30).map((u) => [u.slice(0, 2), u.slice(2, 4), "rgba(58,123,213,.55)"])
    : [];

  const nameOf = (c) => {
    const p = room.players[c];
    const base = p ? p.name : c === you ? "You" : "Opponent";
    return `${base}${c === you ? " (you)" : ""} · ${SIDE[c]}${p && !p.connected ? " · offline" : ""}`;
  };
  const opponentSeat = room.players[other];
  const failed = room.result?.failed;

  const status =
    room.status === "waiting" ? "Waiting for an opponent to join…"
    : planning ? "Planning — queue your premoves"
    : room.status === "playing" ? `The game is playing itself… (move ${Math.floor(room.sans.length / 2) + 1})`
    : resultText(room);

  const leave = () => {
    if ((planning || room.status === "playing") && !window.confirm("Leaving now forfeits the game. Leave?")) return;
    mp.leave();
  };

  const rows = [];
  for (let i = 0; i < room.sans.length; i += 2) rows.push([i / 2 + 1, room.sans[i], room.sans[i + 1] ?? ""]);

  return (
    <div className="layout fairy">
      <div className="boardcol">
        <ClockFace clock={null} color={top} name={nameOf(top)} />
        <div className="boardwrap">
          <Chessboard
            position={position}
            boardOrientation={orientation}
            {...input.boardProps}
            isDraggablePiece={({ piece }) => planning && piece[0] === you}
            arePiecesDraggable={planning}
            customLightSquareStyle={{ backgroundColor: light }}
            customDarkSquareStyle={{ backgroundColor: dark }}
            customSquareStyles={input.decorate(squareStyles)}
            customArrows={arrows}
            animationDuration={250}
          />
          {input.promo && <PromotionPicker {...input.promo} />}
        </div>
        <ClockFace clock={null} color={bottom} name={nameOf(bottom)} />
      </div>

      <div className="panel">
        <div className="status">{status}</div>
        {room.status !== "waiting" && !opponentSeat && <div className="small err">Opponent left the game.</div>}

        {room.status === "waiting" && <InviteBox room={room} addrs={mp.addrs} pageId="premovechess" />}

        {planning && (
          <>
            <PlanTimer room={room} />
            <div className="small">
              Click a piece and then a square (or drag) to queue a move. A piece can only be premoved the way it
              moves, but blocking pieces are ignored, and you may "capture" your own piece — that works as a
              recapture if the opponent takes there first. Your opponent's pieces are shown on their starting
              squares and may not be there when your move is played; whether a premove is really legal is only
              checked when it is played.
            </div>
            <div className="row">
              <button className="alt" disabled={!plan.length} onClick={() => edit(plan.slice(0, -1))}>Undo last</button>
              <button className="alt" disabled={!plan.length} onClick={() => edit([])}>Clear all</button>
            </div>
            <strong className="small">Your premoves ({plan.length})</strong>
            <Chips moves={plan} />
          </>
        )}

        {room.status === "playing" && (
          <>
            <strong className="small">Your premoves ({room.plan.length})</strong>
            <Chips moves={room.plan} done={room.executed} current={room.executed} />
          </>
        )}

        {room.status === "over" && room.plans && (
          <>
            {[you, other].map((c) => (
              <div key={c}>
                <strong className="small">{c === you ? "Your" : "Opponent's"} premoves ({SIDE[c]})</strong>
                <Chips
                  moves={room.plans[c]}
                  done={room.idx[c]}
                  bad={failed && failed.color === c && failed.move ? failed.index : -1}
                />
              </div>
            ))}
            {opponentSeat && (
              <button onClick={mp.rematch} disabled={room.rematch[you]}>
                {room.rematch[you] ? "Waiting for opponent…" : room.rematch[other] ? "Accept rematch" : "Rematch (swap colors)"}
              </button>
            )}
          </>
        )}

        <div className="small">Room {room.code} · you play {SIDE[you]}</div>
        <div className="row">
          <button className="alt" onClick={() => setFlip((f) => !f)}>Flip</button>
          <button className={showHints ? "on" : "alt"} onClick={toggleHints} title="Show where the selected piece can premove to">Legal moves</button>
          <button className="alt" onClick={leave}>Leave</button>
        </div>

        <label>Board
          <select value={theme} onChange={(e) => setTheme(e.target.value)}>
            {Object.keys(THEMES).map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>

        {room.status !== "planning" && room.status !== "waiting" && (
          <div className="moves">
            {rows.map(([n, w, b]) => (
              <span key={n} style={{ display: "contents" }}><span>{n}.</span><span>{w}</span><span>{b}</span></span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
