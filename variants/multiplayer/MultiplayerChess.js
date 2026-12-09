"use client";
import { Chess } from "chess.js";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Chessboard } from "react-chessboard";
import ClockFace from "../../components/ClockFace";
import InviteBox from "../../components/InviteBox";
import PromotionPicker from "../../components/PromotionPicker";
import { MpLobby, WrongVariant } from "../../components/MpLobby";
import { useBoardInput, useShowHints } from "../../hooks/useBoardInput";
import { useMultiplayer } from "../../hooks/useMultiplayer";
import { THEMES } from "../../lib/themes";
import { tcLabel } from "../../lib/timeControl";

const SIDE = { w: "White", b: "Black" };

export default function MultiplayerChess() {
  const mp = useMultiplayer();
  return (
    <div className="wrap">
      <Link href="/" className="back">← All variants</Link>
      <h1>⚔ Multiplayer (LAN)</h1>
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
                  : <>Can't reach the game server. Start the app with <code>npm run dev</code> (not plain <code>next dev</code>) and make sure port 3738 is allowed through your firewall.</>}
            </p>
          )}
          {mp.status === "open" || mp.room ? (mp.room
            ? (mp.room.variant || "normal") !== "normal" ? <WrongVariant mp={mp} room={mp.room} /> : <Game mp={mp} />
            : <MpLobby mp={mp} />) : null}
        </>
      )}
    </div>
  );
}

function resultText(room) {
  const r = room.result;
  if (!r) return "";
  const who = r.winner === room.you ? "You win" : r.winner ? "You lose" : "Draw";
  const how = r.winner
    ? `${SIDE[r.winner]} wins ${r.reason === "checkmate" ? "by checkmate" : r.reason === "timeout" ? "on time" : "by resignation"}`
    : r.reason;
  return `${who} — ${how}`;
}

function Game({ mp }) {
  const { room } = mp;
  const you = room.you;
  const other = you === "w" ? "b" : "w";
  const [flip, setFlip] = useState(false);
  const [theme, setTheme] = useState("Brown Wood");
  const [fen, setFen] = useState(room.fen);

  // Server is the source of truth: every snapshot (even a rejected move) resyncs the board
  useEffect(() => setFen(room.fen), [room.v]);

  const playing = room.status === "playing";
  const myTurn = playing && room.turn === you;
  const orientation = (you === "w") !== flip ? "white" : "black";
  const bottom = orientation === "white" ? "w" : "b";
  const top = bottom === "w" ? "b" : "w";
  const timed = room.tc.min > 0;
  const clock = timed
    ? {
        remaining: (c) => room.clock[c] - (room.clock.active === c ? performance.now() - room.recvAt : 0),
        activeColor: () => room.clock.active,
      }
    : null;
  const [light, dark] = THEMES[theme];

  const tryMove = (from, to, promo = "q") => {
    if (!myTurn) return false;
    try {
      const c = new Chess(fen);
      if (c.turn() !== you) return false;
      c.move({ from, to, promotion: promo });
      setFen(c.fen());
      mp.move(from, to, promo);
      return true;
    } catch {
      return false;
    }
  };

  // Click a piece, then a square (or drag); optionally show where the piece can go
  const [showHints, toggleHints] = useShowHints();
  const chessNow = useMemo(() => new Chess(fen), [fen]);
  const input = useBoardInput({
    resetKey: `${fen}|${myTurn}`,
    color: you,
    showHints,
    canSelect: (sq) => myTurn && chessNow.turn() === you && chessNow.get(sq)?.color === you,
    getTargets: (sq) => [...new Set(chessNow.moves({ square: sq, verbose: true }).map((m) => m.to))],
    hasPiece: (sq) => !!chessNow.get(sq),
    isPromotion: (from, to) => chessNow.get(from)?.type === "p" && (to[1] === "8" || to[1] === "1"),
    onMove: (from, to, promo) => tryMove(from, to, promo),
  });

  const nameOf = (c) => {
    const p = room.players[c];
    const base = p ? p.name : c === you ? "You" : "Opponent";
    return `${base}${c === you ? " (you)" : ""} · ${SIDE[c]}${p && !p.connected ? " · offline" : ""}`;
  };
  const flaggedColor = room.result?.reason?.startsWith("timeout") ? room.result.loser : null;

  const status =
    room.status === "waiting" ? "Waiting for an opponent to join…"
    : room.status === "over" ? resultText(room)
    : `${myTurn ? "Your move" : "Opponent's move"} (${SIDE[room.turn]})${room.check ? " — check" : ""}`;

  const last = room.last;
  const squareStyles = last
    ? { [last.from]: { background: "rgba(255,214,0,.4)" }, [last.to]: { background: "rgba(255,214,0,.4)" } }
    : {};

  const rows = [];
  for (let i = 0; i < room.sans.length; i += 2) rows.push([i / 2 + 1, room.sans[i], room.sans[i + 1] ?? ""]);

  const leave = () => {
    if (playing && !window.confirm("Leaving now counts as a resignation. Leave the game?")) return;
    mp.leave();
  };
  const opponentSeat = room.players[other];

  return (
    <div className="layout fairy">
      <div className="boardcol">
        <ClockFace clock={clock} color={top} name={nameOf(top)} flagged={flaggedColor === top} />
        <div className="boardwrap">
          <Chessboard
            position={fen}
            boardOrientation={orientation}
            {...input.boardProps}
            isDraggablePiece={({ piece }) => piece[0] === you}
            arePiecesDraggable={myTurn}
            customLightSquareStyle={{ backgroundColor: light }}
            customDarkSquareStyle={{ backgroundColor: dark }}
            customSquareStyles={input.decorate(squareStyles)}
            animationDuration={150}
          />
          {input.promo && <PromotionPicker {...input.promo} />}
        </div>
        <ClockFace clock={clock} color={bottom} name={nameOf(bottom)} flagged={flaggedColor === bottom} />
      </div>

      <div className="panel">
        <div className="status">{status}</div>
        {room.status === "playing" && opponentSeat && !opponentSeat.connected && (
          <div className="small err">Opponent disconnected — waiting for them to return…</div>
        )}
        {room.status !== "waiting" && !opponentSeat && <div className="small err">Opponent left the game.</div>}

        {room.status === "waiting" && <InviteBox room={room} addrs={mp.addrs} pageId="multiplayer" />}

        <div className="small">Room {room.code} · {tcLabel(room.tc)} · you play {SIDE[you]}</div>

        <div className="row">
          {playing && (
            <>
              <button className="alt" onClick={() => window.confirm("Resign this game?") && mp.resign()}>Resign</button>
              {!room.drawOffer && <button className="alt" onClick={() => mp.draw("offer")}>Offer draw</button>}
              {room.drawOffer === you && <button className="alt" onClick={() => mp.draw("cancel")}>Cancel draw offer</button>}
            </>
          )}
          {room.status === "over" && opponentSeat && (
            <button onClick={mp.rematch} disabled={room.rematch[you]}>
              {room.rematch[you] ? "Waiting for opponent…" : room.rematch[other] ? "Accept rematch" : "Rematch"}
            </button>
          )}
          <button className="alt" onClick={() => setFlip((f) => !f)}>Flip</button>
          <button className={showHints ? "on" : "alt"} onClick={toggleHints} title="Show where the selected piece can move">Legal moves</button>
          <button className="alt" onClick={leave}>Leave</button>
        </div>

        {playing && room.drawOffer === other && (
          <div className="offer">
            <span>Opponent offers a draw</span>
            <button onClick={() => mp.draw("accept")}>Accept</button>
            <button className="alt" onClick={() => mp.draw("decline")}>Decline</button>
          </div>
        )}
        {room.status === "over" && room.rematch[other] && !room.rematch[you] && (
          <div className="small">Opponent wants a rematch (colors swap).</div>
        )}

        <label>Board
          <select value={theme} onChange={(e) => setTheme(e.target.value)}>
            {Object.keys(THEMES).map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>

        <div className="moves">
          {rows.map(([n, w, b]) => (
            <Row key={n} n={n} w={w} b={b} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Row({ n, w, b }) {
  return (<><span>{n}.</span><span>{w}</span><span>{b}</span></>);
}
