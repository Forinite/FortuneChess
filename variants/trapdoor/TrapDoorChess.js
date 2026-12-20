"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Board from "../../components/Board";
import Icon from "../../components/Icon";
import MoveList from "../../components/MoveList";
import PageHead from "../../components/PageHead";
import PlayerBar from "../../components/PlayerBar";
import { Piece } from "../../components/Pieces";
import { usePref } from "../../hooks/usePref";
import { useStockfish } from "../../hooks/useStockfish";
import { chooseTrapdoorMove } from "../../lib/trapdoorAI.mjs";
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
  const [mode, setMode] = useState("pve"); // "pve" = against Stockfish, "pvp" = pass & play
  const [human, setHuman] = useState("w");
  const [skill, setSkill] = usePref("trapdoorSkill", 10);
  const [thinking, setThinking] = useState(false);
  const sf = useStockfish(1, mode === "pve"); // only loaded when playing the engine
  const engineColor = mode === "pve" ? (human === "w" ? "b" : "w") : null;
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

  const commit = (uci) => {
    if (over) return false;
    const c = cloneGame(game);
    const r = playMove(c, uci);
    if (!r) return false;
    const entry = { san: r.san, from: r.from, to: r.to, fall: r.fall };
    setHist((h) => ({ games: [...h.games, c], log: [...h.log, entry], result: r.result }));
    if (r.fall) {
      // the rim that just fell, with whatever was standing on it
      const carried = { ...r.fall.lost };
      setFalling(nextRim(game.level).map((sq) => ({ square: sq, piece: carried[sq] })));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setFalling([]), 1500);
    }
    return true;
  };
  const tryMove = (from, to, promo) => (engineColor && game.turn === engineColor ? false : commit(from + to + (promo || "")));

  // The engine's turn: Stockfish scores the legal moves while the board is whole, the built-in search
  // (which knows about the fall) takes over on shrunken boards and just before a fall.
  useEffect(() => {
    if (!engineColor || over || game.turn !== engineColor || !sf.ready) return;
    let stop = false;
    setThinking(true);
    const scoreWithStockfish = (fen, ucis) =>
      new Promise((resolve) => {
        const best = {};
        sf.request({
          fen, skill: 20, multipv: ucis.length, searchmoves: ucis, movetime: Math.min(1800, 300 + skill * 80),
          onInfo: (i) => {
            const v = i.mate != null ? Math.sign(i.mate) * (30000 - Math.abs(i.mate) * 100) : i.cp;
            if (i.pv[0] && v != null) best[i.pv[0]] = v;
          },
          onDone: () => resolve(best),
        });
      });
    chooseTrapdoorMove(game, { skill, scoreWithStockfish, shouldStop: () => stop }).then((r) => {
      if (stop || !r) return;
      setThinking(false);
      commit(r.uci);
    });
    return () => { stop = true; sf.cancel(); setThinking(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist.games.length, over, engineColor, sf.ready]);

  const undo = () => {
    clearTimeout(timer.current);
    setFalling([]);
    setHist((h) => {
      if (h.games.length < 2) return h;
      // against the engine: take back to the human's turn (their move and the reply)
      const cur = h.games[h.games.length - 1];
      const n = Math.min(h.games.length - 1, engineColor && cur.turn === human ? 2 : 1);
      return { games: h.games.slice(0, -n), log: h.log.slice(0, -n), result: null };
    });
  };

  const restart = () => {
    clearTimeout(timer.current);
    setFalling([]);
    setHist({ games: [newGame(every)], log: [], result: null });
  };
  const pick = (setter) => (v) => { setter(v); setFlip(false); setTimeout(restart, 0); };

  const check = !over && inCheck(game);
  const last = log[log.length - 1];
  const highlights = {};
  if (last) { highlights[last.from] = "last"; highlights[last.to] = "last"; }
  if (!over && left !== null && left <= WARN_WITHIN) for (const sq of rim) highlights[sq] = highlights[sq] ? highlights[sq] : "warn";
  if (check) {
    const k = kingSquare(pos, game.turn);
    if (k) highlights[k] = "check";
  }

  const faceBlack = (engineColor ? human === "b" : false) !== flip;
  const orientation = faceBlack ? "black" : "white";
  const bottom = faceBlack ? "b" : "w";
  const top = bottom === "w" ? "b" : "w";

  const winnerText = result?.winner ? (engineColor ? (result.winner === human ? "You win" : "Stockfish wins") : `${SIDE[result.winner]} wins`) : "Draw";
  const status = over
    ? `${result.reason[0].toUpperCase()}${result.reason.slice(1)} — ${winnerText}`
    : engineColor && game.turn === engineColor
      ? (sf.ready ? "Stockfish is thinking…" : "Loading the engine…")
      : `${SIDE[game.turn]} to move${check ? " — check" : ""}`;

  const fallen = log.flatMap((e, i) => (e.fall ? [{ i, fall: e.fall }] : []));
  const tally = (lost) => {
    const rows = { w: [], b: [] };
    for (const p of Object.values(lost)) rows[p[0]].push(p);
    const order = "QRBNPK";
    for (const c of ["w", "b"]) rows[c].sort((x, y) => order.indexOf(x[1]) - order.indexOf(y[1]));
    return rows;
  };

  const bar = (c) => (
    <PlayerBar color={c} name={engineColor ? (c === engineColor ? "Stockfish" : "You") : SIDE[c]}
      sub={engineColor ? (c === engineColor ? `Skill ${skill} · fall-aware` : SIDE[c]) : "Pass & play"} turn={!over && game.turn === c} />
  );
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
              interactive={!over && !thinking}
              canSelect={(sq) => pos[sq]?.[0] === game.turn && !(engineColor && game.turn === engineColor)}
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
              <div className="field">Opponent
                <div className="seg" role="group" aria-label="Opponent">
                  {[["pve", "Stockfish"], ["pvp", "Pass & play"]].map(([v, label]) => (
                    <button type="button" key={v} aria-pressed={mode === v} onClick={() => pick(setMode)(v)}>{label}</button>
                  ))}
                </div>
              </div>
              {mode === "pve" && (
                <>
                  <div className="field">You play
                    <div className="seg" role="group" aria-label="Your colour">
                      {[["w", "White"], ["b", "Black"]].map(([v, label]) => (
                        <button type="button" key={v} aria-pressed={human === v} onClick={() => pick(setHuman)(v)}>{label}</button>
                      ))}
                    </div>
                  </div>
                  <label className="field">Engine strength (1–20)
                    <input className="input" type="number" min={1} max={20} value={skill}
                      onChange={(e) => setSkill(Math.min(20, Math.max(1, Math.round(Number(e.target.value)) || 1)))} />
                    <span className="note">Stockfish can only play normal chess, so it is paired with a fall planner: legal moves only, rim pieces evacuated in time, and a built-in search that knows the real rules once the board has shrunk.</span>
                  </label>
                </>
              )}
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
