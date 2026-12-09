"use client";
import { Chess } from "chess.js";
import { useEffect, useMemo, useState } from "react";
import Board from "../../components/Board";
import ConnectionNotice from "../../components/ConnectionNotice";
import Icon from "../../components/Icon";
import InviteBox from "../../components/InviteBox";
import MoveList from "../../components/MoveList";
import { MpLobby, WrongVariant } from "../../components/MpLobby";
import PageHead from "../../components/PageHead";
import PlayerBar from "../../components/PlayerBar";
import { useMultiplayer } from "../../hooks/useMultiplayer";
import { usePref } from "../../hooks/usePref";
import { fenToPos, kingSquare } from "../../lib/position";
import { DEFAULT_THEME, THEMES, themeVars } from "../../lib/themes";
import { tcLabel } from "../../lib/timeControl";

const SIDE = { w: "White", b: "Black" };

export default function MultiplayerChess() {
  const mp = useMultiplayer();
  return (
    <div className="page">
      <PageHead title="Multiplayer" blurb="Normal chess against another person — over the internet or on your network. Share the room code or invite link." />
      {mp.error && <div className="toast" role="alert">{mp.error}</div>}
      <ConnectionNotice mp={mp} />
      {!mp.replaced && (mp.status === "open" || mp.room) && (
        mp.room
          ? (mp.room.variant || "normal") !== "normal" ? <WrongVariant mp={mp} room={mp.room} /> : <Game mp={mp} />
          : <MpLobby mp={mp} />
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
  const [theme, setTheme] = usePref("boardTheme", DEFAULT_THEME);
  const [showHints, setShowHints] = usePref("moveHints", true);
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

  const chess = useMemo(() => new Chess(fen), [fen]);
  const pos = useMemo(() => fenToPos(fen), [fen]);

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

  const nameOf = (c) => {
    const p = room.players[c];
    return p ? p.name : c === you ? "You" : "Opponent";
  };
  const subOf = (c) => `${SIDE[c]}${c === you ? " · you" : ""}${room.players[c] && !room.players[c].connected ? " · offline" : ""}`;
  const flaggedColor = room.result?.reason?.startsWith("timeout") ? room.result.loser : null;

  const status =
    room.status === "waiting" ? "Waiting for an opponent to join…"
    : room.status === "over" ? resultText(room)
    : `${myTurn ? "Your move" : "Opponent's move"} (${SIDE[room.turn]})${room.check ? " — check" : ""}`;

  const highlights = {};
  if (room.last) { highlights[room.last.from] = "last"; highlights[room.last.to] = "last"; }
  if (room.check && room.status !== "over") {
    const k = kingSquare(pos, room.turn);
    if (k) highlights[k] = "check";
  }

  const leave = () => {
    if (playing && !window.confirm("Leaving now counts as a resignation. Leave the game?")) return;
    mp.leave();
  };
  const opponentSeat = room.players[other];

  const bar = (c) => (
    <PlayerBar color={c} name={nameOf(c)} sub={subOf(c)} clock={clock} flagged={flaggedColor === c} turn={playing && room.turn === c} />
  );

  return (
    <div className="game">
      <div className="game-main">
        {bar(top)}
        <div className="boardrow">
          <div className="boardbox" style={themeVars(theme)}>
            <Board
              position={pos}
              orientation={orientation}
              interactive={myTurn}
              canSelect={(sq) => myTurn && chess.turn() === you && chess.get(sq)?.color === you}
              getTargets={(sq) => [...new Set(chess.moves({ square: sq, verbose: true }).map((m) => m.to))]}
              isPromotion={(from, to) => chess.get(from)?.type === "p" && (to[1] === "8" || to[1] === "1")}
              onMove={(from, to, promo) => tryMove(from, to, promo)}
              showHints={showHints}
              resetKey={`${fen}|${myTurn}`}
              promoColor={you}
              highlights={highlights}
            />
          </div>
        </div>
        {bar(bottom)}
      </div>

      <div className="game-side">
        <div className="card">
          <div className={`status${room.status === "over" ? ` over ${room.result?.winner === you ? "win" : room.result?.winner ? "lose" : ""}` : ""}`}>{status}</div>
          <div className="muted small">Room {room.code} · {tcLabel(room.tc)} · you play {SIDE[you]}</div>
          {playing && opponentSeat && !opponentSeat.connected && (
            <p className="notice bad" style={{ marginTop: 10 }}>Opponent disconnected — waiting for them to return…</p>
          )}
          {room.status !== "waiting" && !opponentSeat && <p className="notice bad" style={{ marginTop: 10 }}>Opponent left the game.</p>}
        </div>

        {room.status === "waiting" && <InviteBox room={room} addrs={mp.addrs} pageId="multiplayer" />}

        {playing && room.drawOffer === other && (
          <div className="card offer">
            <span>Opponent offers a draw</span>
            <div className="row">
              <button type="button" className="btn sm" onClick={() => mp.draw("accept")}>Accept</button>
              <button type="button" className="btn secondary sm" onClick={() => mp.draw("decline")}>Decline</button>
            </div>
          </div>
        )}
        {room.status === "over" && room.rematch[other] && !room.rematch[you] && (
          <p className="notice">Opponent wants a rematch (colors swap).</p>
        )}

        <div className="row">
          {playing && (
            <>
              <button type="button" className="btn secondary" onClick={() => window.confirm("Resign this game?") && mp.resign()}>
                <Icon name="flag" /> Resign
              </button>
              {!room.drawOffer && <button type="button" className="btn secondary" onClick={() => mp.draw("offer")}><Icon name="hand" /> Offer draw</button>}
              {room.drawOffer === you && <button type="button" className="btn secondary" onClick={() => mp.draw("cancel")}>Cancel draw offer</button>}
            </>
          )}
          {room.status === "over" && opponentSeat && (
            <button type="button" className="btn" onClick={mp.rematch} disabled={room.rematch[you]}>
              {room.rematch[you] ? "Waiting for opponent…" : room.rematch[other] ? "Accept rematch" : "Rematch"}
            </button>
          )}
        </div>
        <div className="row">
          <button type="button" className="btn secondary" onClick={() => setFlip((f) => !f)}><Icon name="flip" /> Flip</button>
          <button type="button" className="btn secondary" aria-pressed={showHints} onClick={() => setShowHints((h) => !h)}><Icon name="dots" /> Move hints</button>
          <button type="button" className="btn quiet" onClick={leave}>Leave</button>
        </div>

        <div className="card">
          <div className="card-title">Moves</div>
          <MoveList sans={room.sans} />
        </div>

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
