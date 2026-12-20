"use client";
import { useEffect, useMemo, useReducer, useState } from "react";
import Board from "../../components/Board";
import ConnectionNotice from "../../components/ConnectionNotice";
import Icon from "../../components/Icon";
import InviteBox from "../../components/InviteBox";
import MoveList from "../../components/MoveList";
import { MpLobby } from "../../components/MpLobby";
import PageHead from "../../components/PageHead";
import PlayerBar from "../../components/PlayerBar";
import { useLocalPremove } from "../../hooks/useLocalPremove";
import { useMultiplayer } from "../../hooks/useMultiplayer";
import { useStockfish } from "../../hooks/useStockfish";
import { usePref } from "../../hooks/usePref";
import { explainIllegal } from "../../lib/explainIllegal";
import { numbered, planSans, sanOf } from "../../lib/notation";
import { applyPlan } from "../../lib/planBoard";
import { premoveTargets } from "../../lib/premoveGeometry";
import { stockfishApplies } from "../../lib/premoveAI.mjs";
import { cleanOpts, MAX_SIZE, MIN_SIZE, optsLabel, parseUci, rankOf, startBoard } from "../../lib/premoveRules.mjs";
import { DEFAULT_THEME, THEMES, themeVars } from "../../lib/themes";
import { fmtClock } from "../../lib/timeControl";

const SIDE = { w: "White", b: "Black" };
const MAX_PLAN = 300;

export default function PremoveChess() {
  const [mode, setMode] = useState(null); // null = choose · "engine" = vs Stockfish · "online" = rooms
  useEffect(() => {
    // an invite link (?room=ABCD) always means the online game
    if (new URLSearchParams(window.location.search).get("room")) setMode("online");
  }, []);
  return (
    <div className="page">
      <PageHead
        title="Premove Chess"
        blurb="Two players, one minute to queue moves blind. Then the game plays itself — an illegal premove, or running out of them, loses."
      />
      {mode === null && (
        <div className="lobby">
          <div className="card stack">
            <div className="card-title">Play against Stockfish</div>
            <p className="muted small">Stockfish writes its own blind list of moves. It can&apos;t see yours, so it only picks moves that stay legal whatever you do. Runs in your browser — no server needed.</p>
            <button type="button" className="btn" onClick={() => setMode("engine")}>Play the engine</button>
          </div>
          <div className="card stack">
            <div className="card-title">Play a friend</div>
            <p className="muted small">Create a room and share the code, or join one. Needs the game server (LAN or online).</p>
            <button type="button" className="btn secondary" onClick={() => setMode("online")}>Online / LAN</button>
          </div>
        </div>
      )}
      {mode === "engine" && <VsEngine onBack={() => setMode(null)} />}
      {mode === "online" && <Online onBack={() => setMode(null)} />}
    </div>
  );
}

function Online({ onBack }) {
  const mp = useMultiplayer("premove");
  return (
    <>
      {mp.error && <div className="toast" role="alert">{mp.error}</div>}
      <ConnectionNotice mp={mp} />
      {!mp.replaced && (mp.status === "open" || mp.room) && (mp.room ? <Game mp={mp} /> : (
        <>
          <button type="button" className="btn quiet sm" onClick={onBack}>← Choose opponent</button>
          <MpLobby mp={mp} />
        </>
      ))}
    </>
  );
}

function VsEngine({ onBack }) {
  const sf = useStockfish(1, true);
  const local = useLocalPremove(sf);
  const [s, setS] = useState({ color: "r", kingCapture: false, board: "8", skill: 10 });
  const set = (k, v) => setS((p) => ({ ...p, [k]: v }));
  if (local.room) return <Game mp={local} />;
  const opts = cleanOpts({ kingCapture: s.kingCapture, w: s.board, h: s.board });
  return (
    <div className="stack">
      <button type="button" className="btn quiet sm" onClick={onBack}>← Choose opponent</button>
      <div className="card stack">
        <div className="card-title">Play Stockfish</div>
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
        </div>
        <div className="field">Board
          <div className="seg" role="group" aria-label="Board size">
            {["8", "10", "12", "15"].map((v) => (
              <button type="button" key={v} aria-pressed={s.board === v} onClick={() => set("board", v)}>{v}×{v}</button>
            ))}
          </div>
        </div>
        <label className="field">Engine strength (1–20)
          <input className="input" type="number" min={1} max={20} value={s.skill}
            onChange={(e) => set("skill", Math.min(20, Math.max(1, Math.round(Number(e.target.value)) || 1)))} />
        </label>
        <p className="note">
          {stockfishApplies(opts)
            ? (sf.ready ? "Stockfish scores its candidate moves on this board." : "Loading Stockfish… (the plan will use the built-in evaluation if you start before it is ready.)")
            : "Stockfish only knows 8×8 checkmate chess, so on this setup the planner uses its own evaluation."}
        </p>
        <button type="button" className="btn" onClick={() => local.start(s.color, opts, s.skill)}>Start game</button>
      </div>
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
    <div className="card plantimer">
      <div className="row between"><span className="muted">Planning time left</span><b className={ms < 10000 ? "low" : ""}>{fmtClock(ms)}</b></div>
      <div className="timerbar"><div style={{ width: `${(ms / room.planTotal) * 100}%` }} /></div>
    </div>
  );
}

/** Premoves in standard notation. items: [{ text, state?: "done" | "cur" | "bad" }] */
function Chips({ items }) {
  if (!items.length) return <p className="muted small">— none —</p>;
  return (
    <div className="chips">
      {items.map((it, i) => (
        <span key={i} className={`chip${it.state ? ` ${it.state}` : ""}`}>{it.text}</span>
      ))}
    </div>
  );
}

/** SAN of the `i`-th move of `color` as it was really played (from the server's move list). */
const playedSan = (sans, color, i) => sans[i * 2 + (color === "b" ? 1 : 0)];

function chipsFor(plan, color, { opts, done = 0, current = -1, bad = -1, badSan = "", sans = [] }) {
  const planned = planSans(plan, color, opts);
  return planned.map((p, i) => {
    if (i < done) return { text: numbered(i, color, playedSan(sans, color, i) ?? p), state: "done" };
    if (i === bad) return { text: numbered(i, color, badSan), state: "bad" };
    return { text: numbered(i, color, p), state: i === current ? "cur" : "" };
  });
}

function Game({ mp }) {
  const { room } = mp;
  const you = room.you;
  const other = you === "w" ? "b" : "w";
  const [flip, setFlip] = useState(false);
  const [theme, setTheme] = usePref("boardTheme", DEFAULT_THEME);
  const [showHints, setShowHints] = usePref("moveHints", true);
  const [plan, setPlan] = useState(room.plan ?? []);

  // New round (first game / rematch) -> start from the server's (empty) plan
  useEffect(() => setPlan(room.plan ?? []), [room.round]);

  const planning = room.status === "planning";
  const { opts } = room;
  const planPos = useMemo(() => applyPlan(plan, you, opts), [plan, you, opts.w, opts.h]);
  const realPos = room.status === "waiting" ? startBoard(opts) : room.pos;
  const pos = planning ? planPos : realPos;
  const orientation = (you === "w") !== flip ? "white" : "black";
  const bottom = orientation === "white" ? "w" : "b";
  const top = bottom === "w" ? "b" : "w";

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
    if (!premoveTargets(planPos, from, plan, opts).includes(to)) return false;
    const isPromo = piece[1] === "P" && rankOf(to) === (you === "w" ? opts.h : 1);
    edit([...plan, from + to + (isPromo ? promo || "q" : "")]);
    return true;
  };

  // ---- the illegal premove, reconstructed so it can be drawn on the board after the game ----
  const failed = room.result?.failed;
  let attempt = null;
  if (room.status === "over" && failed?.move) {
    const c = failed.color;
    const { from, to, promo } = parseUci(failed.move);
    const intended = applyPlan((room.plans?.[c] ?? []).slice(0, failed.index), c, opts)[from]; // what they meant to move
    const actual = realPos[from]?.[0] === c ? realPos[from] : null;
    const moved = actual ?? intended;
    attempt = {
      color: c, index: failed.index, from, to, intended, moved,
      san: sanOf(realPos, from, to, promo, moved),
      reason: explainIllegal({ pos: realPos, from, to, color: c, intended, opts }),
    };
  }

  const highlights = {};
  let arrows = [];
  let marks = [];
  const ghosts = [];
  if (planning && plan.length) {
    const u = parseUci(plan[plan.length - 1]);
    highlights[u.from] = "plan";
    highlights[u.to] = "plan";
    arrows = plan.slice(-12).map((u2) => ({ ...parseUci(u2), tone: "plan" }));
  } else if (!planning && room.last) {
    highlights[room.last.from] = "last";
    highlights[room.last.to] = "last";
  }
  if (attempt) {
    highlights[attempt.from] = "bad";
    highlights[attempt.to] = "bad";
    arrows = [{ from: attempt.from, to: attempt.to, tone: "bad", dashed: true }];
    marks = [{ square: attempt.to, tone: "bad" }];
    if (attempt.moved && !realPos[attempt.to]) ghosts.push({ square: attempt.to, piece: attempt.moved, tone: "bad" });
    if (attempt.intended && !realPos[attempt.from]) ghosts.push({ square: attempt.from, piece: attempt.intended, tone: "missing" });
  }

  const nameOf = (c) => {
    const p = room.players[c];
    return p ? p.name : c === you ? "You" : "Opponent";
  };
  const subOf = (c) => `${SIDE[c]}${c === you ? " · you" : ""}${room.players[c] && !room.players[c].connected ? " · offline" : ""}`;
  const opponentSeat = room.players[other];
  const whose = (c) => (c === you ? "Your" : `${SIDE[c]}'s`);

  const r = room.result;
  const resultText = () => {
    if (!r) return "";
    const who = r.winner === you ? "You win" : r.winner ? "You lose" : "Draw";
    if (!r.winner) return `${who} — ${r.reason}`;
    const how =
      r.reason === "checkmate" ? `${SIDE[r.winner]} wins by checkmate`
      : r.reason === "king captured" ? `${SIDE[r.winner]} captured the king`
      : r.reason === "out of premoves" ? `${SIDE[r.loser]} ran out of premoves`
      : r.reason === "illegal premove" ? `${SIDE[r.loser]} made an illegal premove`
      : `${SIDE[r.winner]} wins by resignation`;
    return `${who} — ${how}`;
  };

  const status =
    room.status === "waiting" ? "Waiting for an opponent to join…"
    : planning ? "Planning — queue your premoves"
    : room.status === "playing" ? `The game is playing itself… (move ${Math.floor(room.sans.length / 2) + 1})`
    : resultText();

  const leave = () => {
    if ((planning || room.status === "playing") && !window.confirm("Leaving now forfeits the game. Leave?")) return;
    mp.leave();
  };

  const bar = (c) => <PlayerBar color={c} name={nameOf(c)} sub={subOf(c)} turn={room.status === "playing" && room.turn === c} />;

  return (
    <div className="game" style={{ "--ar": opts.w / opts.h }}>
      <div className="game-main">
        {bar(top)}
        <div className="boardrow">
          <div className="boardbox" style={themeVars(theme)}>
            <Board
              position={pos}
              cols={opts.w}
              rows={opts.h}
              orientation={orientation}
              interactive={planning}
              canSelect={(sq) => planning && planPos[sq]?.[0] === you}
              getTargets={(sq) => premoveTargets(planPos, sq, plan, opts)}
              isPromotion={(from, to) => planPos[from] === `${you}P` && rankOf(to) === (you === "w" ? opts.h : 1)}
              onMove={(from, to, promo) => addMove(from, to, promo)}
              showHints={showHints}
              resetKey={`${planning}|${plan.join(",")}`}
              promoColor={you}
              highlights={highlights}
              arrows={arrows}
              marks={marks}
              ghosts={ghosts}
            />
          </div>
        </div>
        {bar(bottom)}
      </div>

      <div className="game-side">
        <div className="card">
          <div className={`status${room.status === "over" ? ` over ${r?.winner === you ? "win" : r?.winner ? "lose" : ""}` : ""}`}>{status}</div>
          <div className="muted small">{room.local ? "vs Stockfish" : `Room ${room.code}`} · {optsLabel(opts)} · you play {SIDE[you]}</div>
          {room.status !== "waiting" && !opponentSeat && <p className="notice bad" style={{ marginTop: 10 }}>Opponent left the game.</p>}
        </div>

        {room.status === "waiting" && <InviteBox room={room} addrs={mp.addrs} pageId="premovechess" />}

        {attempt && (
          <div className="callout bad">
            <div className="callout-title">
              {whose(attempt.color)} premove {numbered(attempt.index, attempt.color, attempt.san)} was illegal
            </div>
            <p>{attempt.reason}</p>
            <div className="legend">
              <span><i className="sw dashed" />the move that was tried</span>
              <span><i className="sw land" />where it would have landed</span>
            </div>
          </div>
        )}
        {r?.reason === "out of premoves" && (
          <div className="callout bad">
            <div className="callout-title">{whose(r.loser)} ran out of premoves</div>
            <p>It was {SIDE[r.loser]}&apos;s turn on move {Math.floor(room.sans.length / 2) + 1}, but their list was used up.</p>
          </div>
        )}

        {planning && (
          <>
            <PlanTimer room={room} />
            <div className="card stack tight">
              <div className="row between">
                <div className="card-title">Your premoves ({plan.length})</div>
                <div className="row">
                  <button type="button" className="btn secondary sm" disabled={!plan.length} onClick={() => edit(plan.slice(0, -1))}>
                    <Icon name="undo" size={15} /> Undo
                  </button>
                  <button type="button" className="btn quiet sm" disabled={!plan.length} onClick={() => edit([])}>Clear</button>
                </div>
              </div>
              <Chips items={chipsFor(plan, you, { opts })} />
              {mp.startNow && (
                <button type="button" className="btn" disabled={!plan.length || room.waitingForEngine} onClick={mp.startNow}>
                  {room.waitingForEngine ? "Stockfish is finishing its plan…" : "I'm ready — start now"}
                </button>
              )}
              <p className="muted small">
                Click a piece, then a square (or drag). Pieces move the way they normally do, but blockers are ignored
                and you may &ldquo;capture&rdquo; your own piece — that&apos;s a recapture if the opponent takes there first.
                Your opponent&apos;s pieces stay on their start squares here; whether a move is truly legal is only checked when it is played.
              </p>
            </div>
          </>
        )}

        {room.status === "playing" && (
          <div className="card stack tight">
            <div className="card-title">Your premoves ({room.plan.length})</div>
            <Chips items={chipsFor(room.plan, you, { opts, done: room.executed, current: room.executed, sans: room.sans })} />
          </div>
        )}

        {room.status === "over" && room.plans && (
          <>
            {[you, other].map((c) => (
              <div className="card stack tight" key={c}>
                <div className="card-title">{c === you ? "Your" : "Opponent's"} premoves · {SIDE[c]}</div>
                <Chips
                  items={chipsFor(room.plans[c], c, {
                    opts,
                    done: room.idx[c],
                    bad: attempt && attempt.color === c ? attempt.index : -1,
                    badSan: attempt?.san,
                    sans: room.sans,
                  })}
                />
              </div>
            ))}
            {opponentSeat && (
              <button type="button" className="btn" onClick={mp.rematch} disabled={room.rematch[you]}>
                {room.rematch[you] ? "Waiting for opponent…" : room.rematch[other] ? "Accept rematch" : "Rematch (swap colors)"}
              </button>
            )}
          </>
        )}

        <div className="row">
          <button type="button" className="btn secondary" onClick={() => setFlip((f) => !f)}><Icon name="flip" /> Flip</button>
          <button type="button" className="btn secondary" aria-pressed={showHints} onClick={() => setShowHints((h) => !h)}><Icon name="dots" /> Move hints</button>
          <button type="button" className="btn quiet" onClick={leave}>Leave</button>
        </div>

        {room.status !== "planning" && room.status !== "waiting" && (
          <div className="card">
            <div className="card-title">Game</div>
            <MoveList sans={room.sans} empty="No moves were played." />
          </div>
        )}

        <details className="card settings">
          <summary>Settings</summary>
          <div className="fields">
            <label className="field">Board
              <select className="input" value={theme} onChange={(e) => setTheme(e.target.value)}>
                {Object.keys(THEMES).map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
          </div>
        </details>
      </div>
    </div>
  );
}
