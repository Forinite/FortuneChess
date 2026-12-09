"use client";
import { Chess } from "chess.js";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Chessboard } from "react-chessboard";
import ClockFace from "../../components/ClockFace";
import PromotionPicker from "../../components/PromotionPicker";
import TimeControlFields from "../../components/TimeControlFields";
import { useBoardInput, useShowHints } from "../../hooks/useBoardInput";
import { useChessClock } from "../../hooks/useChessClock";
import { useStockfish } from "../../hooks/useStockfish";
import { THEMES } from "../../lib/themes";
import { hasMatingMaterial, resolveTc } from "../../lib/timeControl";

const clone = (g) => {
  const c = new Chess();
  c.loadPgn(g.pgn());
  return c;
};
const SIDE = { w: "White", b: "Black" };

export default function NormalChess() {
  const [game, setGame] = useState(() => new Chess());
  const [s, setS] = useState({
    mode: "pve", color: "w", search: "skill",
    skill: 10, elo: 1600, depth: 12, time: 1000, theme: "Brown Wood",
    tcId: "none", cMin: "10", cInc: "0",
  });
  const [flip, setFlip] = useState(false);
  const [hint, setHint] = useState(false);
  const [info, setInfo] = useState(null);

  const selTc = resolveTc(s);
  const [gameTc, setGameTc] = useState(selTc); // time control of the current game
  const tcKey = `${selTc.min}+${selTc.inc}`;
  const gameKey = `${gameTc.min}+${gameTc.inc}`;

  const history = game.history({ verbose: true });
  const plies = history.length;
  const clock = useChessClock({ tc: gameTc, plies, turn: game.turn(), gameOver: game.isGameOver() });
  const { timed, flagged } = clock;
  const over = game.isGameOver() || !!flagged;

  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 2 : 2;
  const player = useStockfish(Math.min(4, cores));
  const analyst = useStockfish(1);

  const set = (k, v) => setS((p) => ({ ...p, [k]: v }));
  const fen = game.fen();
  const engineTurn = s.mode === "pve" && game.turn() !== s.color;

  // Picking a time control before the first move applies immediately
  useEffect(() => {
    if (plies === 0 && tcKey !== gameKey) {
      setGameTc(selTc);
      clock.reset(selTc);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tcKey]);

  // Engine plays its side (and manages its own clock when the game is timed)
  useEffect(() => {
    if (!player.ready || over || !engineTurn) return;
    const turn = game.turn();
    const inc = gameTc.inc * 1000;
    const job = {
      fen,
      skill: s.skill,
      elo: s.search === "elo" ? s.elo : undefined,
      onDone: (mv) => {
        if (!mv || mv === "(none)") return;
        setGame((g) => {
          const c = clone(g);
          try {
            c.move({ from: mv.slice(0, 2), to: mv.slice(2, 4), promotion: mv[4] });
          } catch {
            return g;
          }
          return c;
        });
      },
    };
    if (s.search === "time") {
      job.movetime = timed
        ? Math.round(Math.min(s.time, Math.max(30, clock.remaining(turn) / 30 + inc * 0.8)))
        : s.time;
    } else {
      job.depth = s.search === "depth" ? s.depth : 12;
      if (timed) job.clock = { w: clock.remaining("w"), b: clock.remaining("b"), inc };
    }
    player.request(job);
    return () => player.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, over, player.ready, s.mode, s.color, s.search, s.skill, s.elo, s.depth, s.time]);

  // Continuous analysis for the eval bar / hint
  useEffect(() => {
    if (!analyst.ready) return;
    if (over) { setInfo(null); return; }
    analyst.request({ fen, skill: 20, depth: 14, onInfo: (i) => setInfo({ ...i, fen }) });
    return () => analyst.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, analyst.ready, over]);

  const tryMove = (from, to, promotion = "q") => {
    if (over || engineTurn) return false;
    try {
      const c = clone(game);
      c.move({ from, to, promotion });
      setGame(c);
      return true;
    } catch {
      return false;
    }
  };

  // Click a piece, then a square (or drag); optionally show where the piece can go
  const [showHints, toggleHints] = useShowHints();
  const input = useBoardInput({
    resetKey: `${fen}|${over}|${engineTurn}`,
    color: game.turn(),
    showHints,
    canSelect: (sq) => !over && !engineTurn && game.get(sq)?.color === game.turn(),
    getTargets: (sq) => [...new Set(game.moves({ square: sq, verbose: true }).map((m) => m.to))],
    hasPiece: (sq) => !!game.get(sq),
    isPromotion: (from, to) => game.get(from)?.type === "p" && (to[1] === "8" || to[1] === "1"),
    onMove: (from, to, promo) => tryMove(from, to, promo),
  });

  const undo = () => {
    player.cancel();
    setGame((g) => {
      const c = clone(g);
      c.undo();
      if (s.mode === "pve" && c.turn() !== s.color) c.undo();
      return c;
    });
  };

  const newGame = () => {
    player.cancel();
    setGameTc(selTc);
    clock.reset(selTc);
    setGame(new Chess());
  };

  // Result when a flag falls: win, unless the other side can't mate
  const winner = flagged ? (flagged === "w" ? "b" : "w") : null;
  const flagWin = winner ? hasMatingMaterial(game, winner) : false;

  // Evaluation from White's point of view
  const fresh = info && info.fen === fen;
  const sign = game.turn() === "w" ? 1 : -1;
  let evalText = "…";
  let whitePct = 50;
  if (flagged) {
    evalText = flagWin ? (winner === "w" ? "1-0" : "0-1") : "½-½";
    whitePct = flagWin ? (winner === "w" ? 100 : 0) : 50;
  } else if (over) {
    evalText = game.isCheckmate() ? (game.turn() === "w" ? "0-1" : "1-0") : "½-½";
    whitePct = game.isCheckmate() ? (game.turn() === "w" ? 0 : 100) : 50;
  } else if (fresh) {
    if (info.mate != null) {
      const m = info.mate * sign;
      evalText = `M${Math.abs(m)}`;
      whitePct = m > 0 ? 100 : 0;
    } else if (info.cp != null) {
      const cp = info.cp * sign;
      evalText = `${cp > 0 ? "+" : ""}${(cp / 100).toFixed(2)}`;
      whitePct = 100 / (1 + Math.exp(-cp / 400));
    }
  }

  const last = history[history.length - 1];
  const squareStyles = last
    ? { [last.from]: { background: "rgba(255,214,0,.4)" }, [last.to]: { background: "rgba(255,214,0,.4)" } }
    : {};
  const bestMove = fresh && info.pv[0];
  const arrows = hint && bestMove ? [[bestMove.slice(0, 2), bestMove.slice(2, 4), "rgb(46,158,91)"]] : [];

  const base = s.mode === "pve" ? s.color : "w";
  const orientation = flip ? (base === "w" ? "black" : "white") : base === "w" ? "white" : "black";
  const bottom = orientation === "white" ? "w" : "b";
  const top = bottom === "w" ? "b" : "w";
  const [light, dark] = THEMES[s.theme];
  const nameOf = (c) => `${SIDE[c]}${s.mode === "pve" ? (c === s.color ? " · You" : " · Stockfish") : ""}`;

  const status = flagged
    ? `${SIDE[flagged]} ran out of time — ${flagWin ? `${SIDE[winner]} wins` : "draw (insufficient material)"}`
    : game.isCheckmate() ? `Checkmate — ${game.turn() === "w" ? "Black" : "White"} wins`
    : game.isStalemate() ? "Stalemate"
    : game.isDraw() ? "Draw"
    : `${SIDE[game.turn()]} to move${game.inCheck() ? " (check)" : ""}${engineTurn ? " — engine thinking…" : ""}`;

  const rows = [];
  for (let i = 0; i < history.length; i += 2) rows.push([i / 2 + 1, history[i].san, history[i + 1]?.san ?? ""]);

  return (
    <div className="wrap">
      <Link href="/" className="back">← All variants</Link>
      <h1>♞ Normal Chess</h1>
      <div className="layout">
        <div className="bar" title="Evaluation">
          <div className="white" style={{ height: `${whitePct}%` }} />
        </div>

        <div className="boardcol">
          {timed && <ClockFace clock={clock} color={top} name={nameOf(top)} flagged={flagged === top} />}
          <div className="boardwrap">
            <Chessboard
              position={fen}
              boardOrientation={orientation}
              {...input.boardProps}
              arePiecesDraggable={!over && !engineTurn}
              customLightSquareStyle={{ backgroundColor: light }}
              customDarkSquareStyle={{ backgroundColor: dark }}
              customSquareStyles={input.decorate(squareStyles)}
              customArrows={arrows}
              animationDuration={150}
            />
            {input.promo && <PromotionPicker {...input.promo} />}
          </div>
          {timed && <ClockFace clock={clock} color={bottom} name={nameOf(bottom)} flagged={flagged === bottom} />}
        </div>

        <div className="panel">
          <div className="status">{status}</div>
          <div className="eval">
            Eval {evalText}{fresh && !over ? ` · depth ${info.depth}` : ""}
            {fresh && !over && info.pv.length ? <div>PV: {info.pv.slice(0, 5).join(" ")}</div> : null}
          </div>

          <div className="row">
            <button onClick={newGame}>New game</button>
            <button className="alt" onClick={undo} disabled={!plies}>Undo</button>
            <button className="alt" onClick={() => setFlip((f) => !f)}>Flip</button>
            {s.mode === "pve" && (
              <button className="alt" onClick={() => set("color", s.color === "w" ? "b" : "w")}>Swap sides</button>
            )}
            <button className={hint ? "on" : "alt"} onClick={() => setHint((h) => !h)}>Hint</button>
            <button className={showHints ? "on" : "alt"} onClick={toggleHints} title="Show where the selected piece can move">Legal moves</button>
          </div>

          <TimeControlFields s={s} set={set} />
          {tcKey !== gameKey && plies > 0 && <div className="small">Applies from the next new game.</div>}
          {timed && plies < 2 && <div className="small">Clocks start after both sides have moved.</div>}

          <label>Mode
            <select value={s.mode} onChange={(e) => set("mode", e.target.value)}>
              <option value="pve">vs Stockfish</option>
              <option value="pvp">Pass &amp; play</option>
            </select>
          </label>

          {s.mode === "pve" && (
            <>
              <label>Play as
                <select value={s.color} onChange={(e) => set("color", e.target.value)}>
                  <option value="w">White</option>
                  <option value="b">Black</option>
                </select>
              </label>
              <label>Strength by
                <select value={s.search} onChange={(e) => set("search", e.target.value)}>
                  <option value="skill">Skill level</option>
                  <option value="elo">Elo</option>
                  <option value="depth">Fixed depth</option>
                  <option value="time">Thinking time</option>
                </select>
              </label>
              {s.search === "skill" && (
                <label>Skill (1–20)
                  <input type="number" min="1" max="20" value={s.skill}
                    onChange={(e) => set("skill", Math.min(20, Math.max(1, +e.target.value || 1)))} />
                </label>
              )}
              {s.search === "elo" && (
                <label>Elo (1320–3190)
                  <input type="number" min="1320" max="3190" step="50" value={s.elo}
                    onChange={(e) => set("elo", Math.min(3190, Math.max(1320, +e.target.value || 1320)))} />
                </label>
              )}
              {s.search === "depth" && (
                <label>Depth (1–36)
                  <input type="number" min="1" max="36" value={s.depth}
                    onChange={(e) => set("depth", Math.min(36, Math.max(1, +e.target.value || 1)))} />
                </label>
              )}
              {s.search === "time" && (
                <label>Max time/move (ms)
                  <input type="number" min="100" max="10000" step="100" value={s.time}
                    onChange={(e) => set("time", Math.min(10000, Math.max(100, +e.target.value || 100)))} />
                </label>
              )}
            </>
          )}

          <label>Board
            <select value={s.theme} onChange={(e) => set("theme", e.target.value)}>
              {Object.keys(THEMES).map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>

          <div className="moves">
            {rows.map(([n, w, b]) => (
              <Row key={n} n={n} w={w} b={b} />
            ))}
          </div>
          <div className="small">{player.ready ? "Engine ready" : "Loading engine…"}</div>
        </div>
      </div>
    </div>
  );
}

function Row({ n, w, b }) {
  return (<><span>{n}.</span><span>{w}</span><span>{b}</span></>);
}
