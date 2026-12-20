"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Board from "../../components/Board";
import Icon from "../../components/Icon";
import MoveList from "../../components/MoveList";
import PageHead from "../../components/PageHead";
import PlayerBar from "../../components/PlayerBar";
import { Piece } from "../../components/Pieces";
import { usePref } from "../../hooks/usePref";
import { kingSquare, PIECE_NAME } from "../../lib/position";
import { DEFAULT_THEME, THEMES, themeVars } from "../../lib/themes";
import {
  alive, boardSize, bounds, cleanEvery, cloneGame, DEFAULT_EVERY, holeSquares, inCheck, MAX_EVERY, MAX_LEVEL,
  MIN_EVERY, movesFrom, movesUntilFall, newGame, nextRim, playMove, rankOf,
} from "../../lib/trapdoorRules.mjs";

const SIDE = { w: "White", b: "Black" };
const WARN_WITHIN = 2; // start flagging the doomed squares this many moves before the fall

export default function TrapDoorChess() {
  const [every, setEvery] = usePref("trapdoorEvery", DEFAULT_EVERY);
  const [theme, setTheme] = usePref("boardTheme", DEFAULT_THEME);
  const [showHints, setShowHints] = usePref("moveHints", true);
  const [flip, setFlip] = useState(false);
  // history[i] = the game after i plies; log[i] = what move i was
  const [hist, setHist] = useState(() => ({ games: [newGame(DEFAULT_EVERY)], log: [], result: null }));
  const [falling, setFalling] = useState([]);
  const timer = useRef(null);

  const game = hist.games[hist.games.length - 1];
  const { result, log } = hist;
  const over = !!result;
  const pos = game.pos;
  const level = game.level;
  const b = bounds(level);
  const left = movesUntilFall(game);
  const rim = useMemo(() => nextRim(level), [level]);
  const holes = useMemo(() => holeSquares(level), [level]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const tryMove = (from, to, promo = "q") => {
    if (over) return false;
    const c = cloneGame(game);
    const r = playMove(c, from + to + (promo || ""));
    if (!r) return false;
    const entry = { san: r.san, from: r.from, to: r.to, fall: r.fall };
    setHist((h) => ({ games: [...h.games, c], log: [...h.log, entry], result: r.result }));
    if (r.fall) {
      // the rim that just fell, with whatever was standing on it
      const before = game.level;
      const squares = nextRim(before);
      const carried = { ...r.fall.lost };
      // a piece that stood on the rim might have just moved there / been captured: use the position before the fall
      setFalling(squares.map((sq) => ({ square: sq, piece: carried[sq] })));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setFalling([]), 1500);
    }
    return true;
  };

  const undo = () => {
    clearTimeout(timer.current);
    setFalling([]);
    setHist((h) => {
      if (h.games.length < 2) return h;
      const log = h.log.slice(0, -1);
      return { games: h.games.slice(0, -1), log, result: null };
    });
  };

  const restart = () => {
    clearTimeout(timer.current);
    setFalling([]);
    setHist({ games: [newGame(every)], log: [], result: null });
  };

  const check = !over && inCheck(game);
  const last = log[log.length - 1];
  const highlights = {};
  if (last) { highlights[last.from] = "last"; highlights[last.to] = "last"; }
  if (!over && left !== null && left <= WARN_WITHIN) for (const sq of rim) highlights[sq] = highlights[sq] ? highlights[sq] : "warn";
  if (check) {
    const k = kingSquare(pos, game.turn);
    if (k) highlights[k] = "check";
  }

  const orientation = flip ? "black" : "white";
  const bottom = flip ? "b" : "w";
  const top = bottom === "w" ? "b" : "w";

  const winnerText = result?.winner ? `${SIDE[result.winner]} wins` : "Draw";
  const status = over
    ? `${result.reason[0].toUpperCase()}${result.reason.slice(1)} — ${winnerText}`
    : `${SIDE[game.turn]} to move${check ? " — check" : ""}`;

  const fallen = log.flatMap((e, i) => (e.fall ? [{ i, fall: e.fall }] : []));
  const tally = (lost) => {
    const rows = { w: [], b: [] };
    for (const p of Object.values(lost)) rows[p[0]].push(p);
    const order = "QRBNPK";
    for (const c of ["w", "b"]) rows[c].sort((x, y) => order.indexOf(x[1]) - order.indexOf(y[1]));
    return rows;
  };

  const bar = (c) => <PlayerBar color={c} name={SIDE[c]} sub="Pass & play" turn={!over && game.turn === c} />;
  const size = boardSize(level);
  const nextSize = level < MAX_LEVEL ? boardSize(level + 1) : null;
  const sans = log.map((e) => e.san + (e.fall ? " ↓" : ""));
  const atRisk = rim.filter((sq) => pos[sq]);

  return (
    <div className="page">
      <PageHead title="Trap Door Chess" blurb={`Normal chess, except the outer ring of the board falls away every ${game.every} moves — and takes its pieces with it.`} />
      <div className="game">
        <div className="game-main">
          {bar(top)}
          <div className="boardbox" style={themeVars(theme)}>
            <Board
              position={pos}
              orientation={orientation}
              interactive={!over}
              canSelect={(sq) => pos[sq]?.[0] === game.turn}
              getTargets={(sq) => [...new Set(movesFrom(game, sq).map((m) => m.to))]}
              isPromotion={(from, to) => pos[from]?.[1] === "P" && rankOf(to) === (game.turn === "w" ? b.hi + 1 : b.lo + 1)}
              onMove={(from, to, promo) => tryMove(from, to, promo)}
              showHints={showHints}
              resetKey={`${hist.games.length}|${over}`}
              promoColor={game.turn}
              highlights={highlights}
              holes={holes}
              falling={falling}
            />
          </div>
          {bar(bottom)}
        </div>

        <div className="game-side">
          <div className="card">
            <div className={`status${over ? " over" : ""}`}>{status}</div>
            <div className="evalline">
              <span>Board <b>{size}×{size}</b></span>
              {left !== null && !over && <span>Rim falls in <b>{left}</b> {left === 1 ? "move" : "moves"}</span>}
              {left === null && !over && <span>Smallest board — no more falls</span>}
            </div>
            {!over && left !== null && left <= WARN_WITHIN && (
              <div className="pv">
                {atRisk.length
                  ? `On the doomed edge: ${atRisk.map((sq) => `${PIECE_NAME[pos[sq][1]]} ${sq}`).join(", ")}.`
                  : "Nothing is standing on the doomed edge."}
                {nextSize && ` Next board: ${nextSize}×${nextSize}.`}
              </div>
            )}
          </div>

          <div className="row">
            <button type="button" className="btn" onClick={restart}><Icon name="plus" /> New game</button>
            <button type="button" className="btn secondary" onClick={undo} disabled={!log.length}><Icon name="undo" /> Undo</button>
            <button type="button" className="btn secondary" onClick={() => setFlip((f) => !f)}><Icon name="flip" /> Flip</button>
          </div>
          <div className="row">
            <button type="button" className="btn secondary" aria-pressed={showHints} onClick={() => setShowHints((h) => !h)}><Icon name="dots" /> Move hints</button>
          </div>

          <div className="card">
            <div className="card-title">Moves</div>
            <MoveList sans={sans} />
          </div>

          {fallen.length > 0 && (
            <div className="card">
              <div className="card-title">Lost through the trap door</div>
              {fallen.map(({ i, fall }) => {
                const t = tally(fall.lost);
                return (
                  <div key={i} className="fell">
                    <span className="fell-n">After move {Math.floor(i / 2) + 1}</span>
                    {["w", "b"].map((c) => (
                      <span key={c} className="fell-row">
                        {t[c].length ? t[c].map((p, k) => <span key={k} className="fell-pc"><Piece piece={p} /></span>) : <i className="muted small">none</i>}
                      </span>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          <details className="card settings">
            <summary>Settings &amp; rules</summary>
            <div className="fields">
              <label className="field">Rim falls every (moves)
                <input className="input" type="number" min={MIN_EVERY} max={MAX_EVERY} value={every}
                  onChange={(e) => setEvery(cleanEvery(e.target.value))} />
              </label>
              {every !== game.every && <p className="note">Applies from the next new game.</p>}
              <label className="field">Board
                <select className="input" value={theme} onChange={(e) => setTheme(e.target.value)}>
                  {Object.keys(THEMES).map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
              <ul className="rules">
                <li>A &ldquo;move&rdquo; is one turn by each side. The rim falls right after Black&rsquo;s last move of the block.</li>
                <li>The ring falls three times at most: 8×8 → 6×6 → 4×4.</li>
                <li>Pieces on the falling ring are out of the game.</li>
                <li>A king on the falling ring means that side loses (both kings: draw). Same if the fall exposes the king of the side that just moved.</li>
                <li>Pawns on their new far edge after a fall become queens.</li>
                <li>Rooks start on the rim, so castling is only possible before the first fall.</li>
              </ul>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
