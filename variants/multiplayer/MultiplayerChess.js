"use client";
import { Chess } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "react";
import Board from "../../components/Board";
import ConnectionNotice from "../../components/ConnectionNotice";
import Icon from "../../components/Icon";
import MoveList from "../../components/MoveList";
import PageHead from "../../components/PageHead";
import PlayerBar from "../../components/PlayerBar";
import { useMultiplayer } from "../../hooks/useMultiplayer";
import { usePref } from "../../hooks/usePref";
import { fenToPos, kingSquare } from "../../lib/position";
import { DEFAULT_THEME, THEMES, themeVars } from "../../lib/themes";
import { tcLabel } from "../../lib/timeControl";

const SIDE = { w: "White", b: "Black" };
const BLITZ = ["3+0", "3+2", "5+0", "5+3"];

export default function MultiplayerChess() {
  const mp = useMultiplayer("table");
  return (
    <div className="page">
      <PageHead title="Multiplayer" blurb="One shared board, blitz only. Take a free seat to play; everyone else watches and chats." />
      {mp.error && <div className="toast" role="alert">{mp.error}</div>}
      <ConnectionNotice mp={mp} />
      {!mp.replaced && mp.table && <Game mp={mp} />}
    </div>
  );
}

function resultText(room) {
  const r = room.result;
  if (!r) return "";
  const who = !r.winner ? "Draw" : !room.you ? "Game over" : r.winner === room.you ? "You win" : "You lose";
  const how = r.winner
    ? `${SIDE[r.winner]} wins ${r.reason === "checkmate" ? "by checkmate" : r.reason === "timeout" ? "on time" : "by resignation"}`
    : r.reason;
  return `${who} — ${how}`;
}

/** Spectators only: the server never sends these messages to the two players. */
function Chat({ mp }) {
  const [text, setText] = useState("");
  const box = useRef(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [mp.chat]);
  const submit = (e) => {
    e.preventDefault();
    if (!text.trim() || mp.status !== "open") return;
    mp.say(text);
    setText("");
  };
  return (
    <div className="card stack tight">
      <div className="card-title">Spectator chat</div>
      <div className="chat" ref={box} aria-live="polite">
        {mp.chat.length === 0 && <p className="muted small">No messages yet. The players can&apos;t see this chat.</p>}
        {mp.chat.map((m) => <div key={m.id}><b>{m.name}</b>{m.text}</div>)}
      </div>
      <form className="row nowrap" onSubmit={submit}>
        <input className="input" value={text} maxLength={300} placeholder="Say something…" aria-label="Chat message"
          onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn" disabled={!text.trim()}>Send</button>
      </form>
    </div>
  );
}

/** Name, time control and the two seat buttons, shown to spectators. */
function Seats({ mp }) {
  const { table } = mp;
  const [tc, setTc] = usePref("tableTc", "5+0");
  const [name, setName] = useState(mp.name);
  useEffect(() => setName(mp.name), [mp.name]);

  const playing = table.status === "playing";
  const occupied = !!(table.players.w || table.players.b);
  const full = !!(table.players.w && table.players.b);
  const sit = (color) => {
    const [min, inc] = tc.split("+").map(Number);
    mp.sit(color, { min, inc });
  };
  return (
    <div className="card stack tight">
      <label className="field">Your name
        <input className="input" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} onBlur={() => mp.rename(name)} />
      </label>
      {playing || full ? (
        <p className="muted small">
          {playing ? "Both seats are taken. They open up after this game." : "The players have a moment to agree a rematch, then both seats open."}
        </p>
      ) : (
        <>
          {occupied ? (
            <p className="muted small">Time control: {tcLabel(table.tc)}. The game starts as soon as you sit.</p>
          ) : (
            <label className="field">Time control (blitz)
              <select className="input" value={tc} onChange={(e) => setTc(e.target.value)}>
                {BLITZ.map((v) => <option key={v} value={v}>{v.replace("+", " + ")}</option>)}
              </select>
            </label>
          )}
          <div className="seats">
            {["w", "b"].map((c) => (
              <button type="button" className="btn" key={c} disabled={!!table.players[c]} onClick={() => sit(c)}>
                {table.players[c] ? `${SIDE[c]} taken` : `Play ${SIDE[c]}`}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Game({ mp }) {
  const room = mp.table;
  const you = room.you; // null = spectator
  const other = you === "w" ? "b" : "w";
  const [flip, setFlip] = useState(false);
  const [theme, setTheme] = usePref("boardTheme", DEFAULT_THEME);
  const [showHints, setShowHints] = usePref("moveHints", true);
  const [fen, setFen] = useState(room.fen);

  // Server is the source of truth: every snapshot (even a rejected move) resyncs the board
  useEffect(() => setFen(room.fen), [room]);

  const playing = room.status === "playing";
  const myTurn = playing && room.turn === you;
  const orientation = (you !== "b") !== flip ? "white" : "black";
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

  const nameOf = (c) => room.players[c]?.name ?? `${SIDE[c]} — free seat`;
  const subOf = (c) => `${SIDE[c]}${c === you ? " · you" : ""}${room.players[c] && !room.players[c].connected ? " · offline" : ""}`;
  const flaggedColor = room.result?.reason?.startsWith("timeout") ? room.result.loser : null;

  const status =
    room.status === "open" ? (you ? "Waiting for an opponent…" : room.players.w || room.players.b ? "One seat is free" : "The board is free")
    : room.status === "over" ? resultText(room)
    : `${you ? (myTurn ? "Your move" : "Opponent's move") : "To move"} (${SIDE[room.turn]})${room.check ? " — check" : ""}`;

  const highlights = {};
  if (room.last) { highlights[room.last.from] = "last"; highlights[room.last.to] = "last"; }
  if (room.check && room.status !== "over") {
    const k = kingSquare(pos, room.turn);
    if (k) highlights[k] = "check";
  }

  const stand = () => {
    if (playing && !window.confirm("Leaving your seat now counts as a resignation. Leave it?")) return;
    mp.stand();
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
              promoColor={you || "w"}
              highlights={highlights}
            />
          </div>
        </div>
        {bar(bottom)}
      </div>

      <div className="game-side">
        <div className="card">
          <div className={`status${room.status === "over" ? ` over ${you && room.result?.winner === you ? "win" : you && room.result?.winner ? "lose" : ""}` : ""}`}>{status}</div>
          <div className="muted small">
            {room.status === "open" && !room.players.w && !room.players.b ? "Blitz" : tcLabel(room.tc)} · {you ? `you play ${SIDE[you]}` : "you're spectating"} · {room.watching} watching
          </div>
          {playing && you && opponentSeat && !opponentSeat.connected && (
            <p className="notice bad" style={{ marginTop: 10 }}>Opponent disconnected. They have a minute to return.</p>
          )}
          {playing && you && room.sans.length < 2 && <p className="notice" style={{ marginTop: 10 }}>Each side has 30 seconds to make its first move.</p>}
          {you && <p className="muted small" style={{ marginTop: 6 }}>Spectator chat is hidden while you have a seat.</p>}
        </div>

        {!you && <Seats mp={mp} />}

        {playing && you && room.drawOffer === other && (
          <div className="card offer">
            <span>Opponent offers a draw</span>
            <div className="row">
              <button type="button" className="btn sm" onClick={() => mp.draw("accept")}>Accept</button>
              <button type="button" className="btn secondary sm" onClick={() => mp.draw("decline")}>Decline</button>
            </div>
          </div>
        )}
        {you && room.status === "over" && room.rematch[other] && !room.rematch[you] && (
          <p className="notice">Opponent wants a rematch (colors swap).</p>
        )}

        <div className="row">
          {playing && you && (
            <>
              <button type="button" className="btn secondary" onClick={() => window.confirm("Resign this game?") && mp.resign()}>
                <Icon name="flag" /> Resign
              </button>
              {!room.drawOffer && <button type="button" className="btn secondary" onClick={() => mp.draw("offer")}><Icon name="hand" /> Offer draw</button>}
              {room.drawOffer === you && <button type="button" className="btn secondary" onClick={() => mp.draw("cancel")}>Cancel draw offer</button>}
            </>
          )}
          {you && room.status === "over" && opponentSeat && (
            <button type="button" className="btn" onClick={mp.rematch} disabled={room.rematch[you]}>
              {room.rematch[you] ? "Waiting for opponent…" : room.rematch[other] ? "Accept rematch" : "Rematch"}
            </button>
          )}
        </div>
        <div className="row">
          <button type="button" className="btn secondary" onClick={() => setFlip((f) => !f)}><Icon name="flip" /> Flip</button>
          {you && <button type="button" className="btn secondary" aria-pressed={showHints} onClick={() => setShowHints((h) => !h)}><Icon name="dots" /> Move hints</button>}
          {you && <button type="button" className="btn quiet" onClick={stand}>Leave seat</button>}
        </div>

        {!you && <Chat mp={mp} />}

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
