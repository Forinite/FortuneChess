"use client";
import { Chess } from "chess.js";
import { useEffect, useMemo, useState } from "react";
import Board from "../../components/Board";
import Icon from "../../components/Icon";
import MoveList from "../../components/MoveList";
import PageHead from "../../components/PageHead";
import PlayerBar from "../../components/PlayerBar";
import TimeControlFields from "../../components/TimeControlFields";
import { useChessClock } from "../../hooks/useChessClock";
import { usePref } from "../../hooks/usePref";
import { useStockfish } from "../../hooks/useStockfish";
import { fenToPos, kingSquare } from "../../lib/position";
import { pvToSan } from "../../lib/pv";
import { DEFAULT_THEME, THEMES, themeVars } from "../../lib/themes";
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
    skill: 10, elo: 1600, depth: 12, time: 1000,
    tcId: "none", cMin: "10", cInc: "0",
  });
  const [theme, setTheme] = usePref("boardTheme", DEFAULT_THEME);
  const [showHints, setShowHints] = usePref("moveHints", true);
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
  const player = useStockfish(Math.min(4, cores), s.mode === "pve"); // only loaded when playing the engine
  const analyst = useStockfish(1, true);

  const set = (k, v) => setS((p) => ({ ...p, [k]: v }));
  const fen = game.fen();
  const pos = useMemo(() => fenToPos(fen), [fen]);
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
  const highlights = {};
  if (last) { highlights[last.from] = "last"; highlights[last.to] = "last"; }
  if (!over && game.inCheck()) {
    const k = kingSquare(pos, game.turn());
    if (k) highlights[k] = "check";
  }
  const bestMove = fresh && info.pv[0];
  const arrows = hint && bestMove && !over ? [{ from: bestMove.slice(0, 2), to: bestMove.slice(2, 4), tone: "hint" }] : [];
  const pv = fresh && !over && info.pv.length ? pvToSan(fen, info.pv, 6) : "";

  const base = s.mode === "pve" ? s.color : "w";
  const orientation = (base === "w") !== flip ? "white" : "black";
  const bottom = orientation === "white" ? "w" : "b";
  const top = bottom === "w" ? "b" : "w";

  const engineSub =
    s.search === "elo" ? `Elo ${s.elo}` : s.search === "depth" ? `Depth ${s.depth}` : s.search === "time" ? `${s.time} ms / move` : `Skill ${s.skill}`;
  const bar = (c) => (
    <PlayerBar
      color={c}
      name={s.mode === "pve" ? (c === s.color ? "You" : "Stockfish 19") : SIDE[c]}
      sub={s.mode === "pve" ? (c === s.color ? SIDE[c] : `${SIDE[c]} · ${engineSub}`) : "Pass & play"}
      clock={timed ? clock : null}
      flagged={flagged === c}
      turn={!over && game.turn() === c}
    />
  );

  const status = flagged
    ? `${SIDE[flagged]} ran out of time — ${flagWin ? `${SIDE[winner]} wins` : "draw (insufficient material)"}`
    : game.isCheckmate() ? `Checkmate — ${game.turn() === "w" ? "Black" : "White"} wins`
    : game.isStalemate() ? "Stalemate — draw"
    : game.isDraw() ? "Draw"
    : `${SIDE[game.turn()]} to move${game.inCheck() ? " — check" : ""}${engineTurn ? " · engine thinking…" : ""}`;

  return (
    <div className="page">
      <PageHead title="Normal Chess" blurb="Standard chess against Stockfish 19, or pass & play on one screen." />
      <div className="game">
        <div className="game-main">
          {bar(top)}
          <div className="boardrow">
            <div className="evalbar" title={`Evaluation ${evalText}`} data-flip={orientation === "black"}>
              <div className="fill" style={{ height: `${whitePct}%` }} />
            </div>
            <div className="boardbox" style={themeVars(theme)}>
              <Board
                position={pos}
                orientation={orientation}
                interactive={!over && !engineTurn}
                canSelect={(sq) => game.get(sq)?.color === game.turn()}
                getTargets={(sq) => [...new Set(game.moves({ square: sq, verbose: true }).map((m) => m.to))]}
                isPromotion={(from, to) => game.get(from)?.type === "p" && (to[1] === "8" || to[1] === "1")}
                onMove={(from, to, promo) => tryMove(from, to, promo)}
                showHints={showHints}
                resetKey={`${fen}|${over}|${engineTurn}`}
                promoColor={game.turn()}
                highlights={highlights}
                arrows={arrows}
              />
            </div>
          </div>
          {bar(bottom)}
        </div>

        <div className="game-side">
          <div className="seg" role="group" aria-label="Mode">
            <button type="button" aria-pressed={s.mode === "pve"} onClick={() => set("mode", "pve")}>vs Stockfish</button>
            <button type="button" aria-pressed={s.mode === "pvp"} onClick={() => set("mode", "pvp")}>Pass &amp; play</button>
          </div>

          <div className="card">
            <div className={`status${over ? " over" : ""}`}>{status}</div>
            <div className="evalline">
              <span>Eval <b>{evalText}</b></span>
              {fresh && !over && <span>depth {info.depth}</span>}
            </div>
            {pv && <div className="pv">{pv}</div>}
          </div>

          <div className="row">
            <button type="button" className="btn" onClick={newGame}><Icon name="plus" /> New game</button>
            <button type="button" className="btn secondary" onClick={undo} disabled={!plies}><Icon name="undo" /> Undo</button>
            <button type="button" className="btn secondary" onClick={() => setFlip((f) => !f)}><Icon name="flip" /> Flip</button>
          </div>
          <div className="row">
            <button type="button" className="btn secondary" aria-pressed={hint} onClick={() => setHint((h) => !h)}><Icon name="bulb" /> Best move</button>
            <button type="button" className="btn secondary" aria-pressed={showHints} onClick={() => setShowHints((h) => !h)}><Icon name="dots" /> Move hints</button>
          </div>

          <div className="card">
            <div className="card-title">Moves</div>
            <MoveList sans={history.map((h) => h.san)} />
          </div>

          <details className="card settings">
            <summary>Settings</summary>
            <div className="fields">
              {s.mode === "pve" && (
                <>
                  <div className="field">Play as
                    <div className="seg" role="group" aria-label="Play as">
                      <button type="button" aria-pressed={s.color === "w"} onClick={() => set("color", "w")}>White</button>
                      <button type="button" aria-pressed={s.color === "b"} onClick={() => set("color", "b")}>Black</button>
                    </div>
                  </div>
                  <label className="field">Engine strength by
                    <select className="input" value={s.search} onChange={(e) => set("search", e.target.value)}>
                      <option value="skill">Skill level</option>
                      <option value="elo">Elo</option>
                      <option value="depth">Fixed depth</option>
                      <option value="time">Thinking time</option>
                    </select>
                  </label>
                  {s.search === "skill" && (
                    <label className="field">Skill (1–20)
                      <input className="input" type="number" min="1" max="20" value={s.skill}
                        onChange={(e) => set("skill", Math.min(20, Math.max(1, +e.target.value || 1)))} />
                    </label>
                  )}
                  {s.search === "elo" && (
                    <label className="field">Elo (1320–3190)
                      <input className="input" type="number" min="1320" max="3190" step="50" value={s.elo}
                        onChange={(e) => set("elo", Math.min(3190, Math.max(1320, +e.target.value || 1320)))} />
                    </label>
                  )}
                  {s.search === "depth" && (
                    <label className="field">Depth (1–36)
                      <input className="input" type="number" min="1" max="36" value={s.depth}
                        onChange={(e) => set("depth", Math.min(36, Math.max(1, +e.target.value || 1)))} />
                    </label>
                  )}
                  {s.search === "time" && (
                    <label className="field">Max time per move (ms)
                      <input className="input" type="number" min="100" max="10000" step="100" value={s.time}
                        onChange={(e) => set("time", Math.min(10000, Math.max(100, +e.target.value || 100)))} />
                    </label>
                  )}
                </>
              )}

              <TimeControlFields s={s} set={set} />
              {tcKey !== gameKey && plies > 0 && <p className="note">Applies from the next new game.</p>}
              {timed && plies < 2 && <p className="note">Clocks start after both sides have moved.</p>}

              <label className="field">Board
                <select className="input" value={theme} onChange={(e) => setTheme(e.target.value)}>
                  {Object.keys(THEMES).map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
            </div>
          </details>

          {s.mode === "pve" && <p className="muted small">{player.ready ? "Engine ready." : "Loading engine…"}</p>}
        </div>
      </div>
    </div>
  );
}
