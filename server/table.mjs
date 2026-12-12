// The one shared board for normal multiplayer: two seats, everybody else watches.
// Spectators have a chat that is never sent to the two seated players.
import { Chess } from "chess.js";

const BLITZ = [[3, 0], [3, 2], [5, 0], [5, 3]];
const DEFAULT_TC = { min: 5, inc: 0 };
const env = (name, fallback) => Number(process.env[name]) || fallback;
const FIRST_MOVE_MS = env("FIRST_MOVE_MS", 30_000); // each side must make its first move within this
const WAIT_GONE_MS = env("WAIT_GONE_MS", 20_000); //   seated, no game yet, disconnected -> seat freed
const PLAY_GONE_MS = env("PLAY_GONE_MS", 60_000); //   disconnected mid-game -> forfeit
const RELEASE_MS = env("RELEASE_MS", 30_000); //       after a game: time to agree a rematch before both seats open
const CHAT_KEEP = 100;

const opp = (c) => (c === "w" ? "b" : "w");
const now = () => Date.now();
const cleanTc = (tc) => {
  const hit = BLITZ.find(([m, i]) => m === Number(tc?.min) && i === Number(tc?.inc));
  return hit ? { min: hit[0], inc: hit[1] } : DEFAULT_TC;
};

function hasMatingMaterial(chess, color) {
  let minors = 0;
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.color !== color) continue;
      if (p.type === "p" || p.type === "r" || p.type === "q") return true;
      if (p.type === "n" || p.type === "b") minors++;
    }
  }
  return minors >= 2;
}

/** `players` is the server's token -> player map; `send(ws, msg)` writes one message. */
export function createTable({ players, send }) {
  const t = { seats: { w: null, b: null }, tc: DEFAULT_TC, chat: [], v: 0 };
  const gone = { w: null, b: null }; // disconnect timers
  let flagTimer, idleTimer, releaseTimer;
  reset();

  function reset() {
    clearTimeout(flagTimer);
    clearTimeout(idleTimer);
    clearTimeout(releaseTimer);
    const ms = t.tc.min * 60000;
    Object.assign(t, {
      chess: new Chess(), sans: [], last: null, status: "open", result: null,
      clock: { w: ms, b: ms, active: null, since: 0 }, drawOffer: null, rematch: { w: false, b: false },
    });
  }

  const colorOf = (token) => (t.seats.w === token ? "w" : t.seats.b === token ? "b" : null);
  const watchers = () => [...players.values()].filter((p) => p.ws?.readyState === 1 && p.view === "table");
  const connected = (token) => watchers().some((p) => p.token === token);
  const remaining = (c) => t.clock[c] - (t.clock.active === c ? now() - t.clock.since : 0);
  const seatInfo = (c) => (t.seats[c] ? { name: players.get(t.seats[c])?.name ?? "Player", connected: connected(t.seats[c]) } : null);

  function push() {
    const list = watchers();
    const base = {
      status: t.status, result: t.result, tc: t.tc, fen: t.chess.fen(), turn: t.chess.turn(), check: t.chess.inCheck(),
      sans: t.sans, last: t.last, drawOffer: t.drawOffer, rematch: t.rematch,
      players: { w: seatInfo("w"), b: seatInfo("b") },
      clock: { w: Math.max(0, remaining("w")), b: Math.max(0, remaining("b")), active: t.clock.active },
      watching: list.filter((p) => !colorOf(p.token)).length,
      v: ++t.v,
    };
    for (const p of list) send(p.ws, { t: "table", table: { ...base, you: colorOf(p.token) } });
  }

  /** Full chat history for a spectator, nothing at all for a seated player. */
  const sendChat = (p) => p?.view === "table" && send(p.ws, { t: "chat", messages: colorOf(p.token) ? [] : t.chat });

  function vacate(color) {
    const token = t.seats[color];
    t.seats[color] = null;
    clearTimeout(gone[color]);
    sendChat(players.get(token)); // a spectator again: may read the chat
  }

  function end(result) {
    if (t.status !== "playing") return;
    clearTimeout(flagTimer);
    clearTimeout(idleTimer);
    const k = t.clock;
    if (k.active) k[k.active] = Math.max(0, remaining(k.active));
    k.active = null;
    t.status = "over";
    t.result = result;
    t.drawOffer = null;
    t.rematch = { w: false, b: false };
    releaseTimer = setTimeout(() => {
      vacate("w");
      vacate("b");
      push();
    }, RELEASE_MS);
    push();
  }

  const flagResult = (loser) =>
    hasMatingMaterial(t.chess, opp(loser))
      ? { winner: opp(loser), loser, reason: "timeout" }
      : { winner: null, loser, reason: "timeout vs insufficient material" };

  function scheduleFlag() {
    clearTimeout(flagTimer);
    const c = t.clock.active;
    if (t.status !== "playing" || !c) return;
    flagTimer = setTimeout(() => {
      if (remaining(c) <= 0) end(flagResult(c));
      else scheduleFlag();
    }, Math.max(0, remaining(c)) + 30);
  }

  // Before both sides have moved no clock runs, so someone who walks away would block the table for good.
  function watchFirstMove() {
    clearTimeout(idleTimer);
    if (t.status !== "playing" || t.sans.length >= 2) return;
    idleTimer = setTimeout(() => {
      const absent = t.chess.turn();
      vacate(absent);
      reset(); // the other player keeps their seat and waits for a new opponent
      push();
    }, FIRST_MOVE_MS);
  }

  function start() {
    reset();
    t.status = "playing";
    watchFirstMove();
  }

  function sit(p, m) {
    const color = m.color === "b" ? "b" : "w";
    if (colorOf(p.token) || t.seats[color] || t.status === "playing") return push();
    if (!t.seats[opp(color)]) t.tc = cleanTc(m.tc); // first to sit chooses the time control
    if (t.status === "over" || !t.seats[opp(color)]) reset();
    t.seats[color] = p.token;
    sendChat(p); // clears it on the new player's screen
    if (t.seats.w && t.seats.b) start();
    push();
  }

  function stand(p) {
    const color = colorOf(p.token);
    if (!color) return;
    if (t.status === "playing") end({ winner: opp(color), reason: "resignation" });
    vacate(color);
    push(); // a finished game stays on screen; the next player to sit gets a fresh board
  }

  function move(p, m) {
    const color = colorOf(p.token);
    const sq = /^[a-h][1-8]$/;
    if (t.status !== "playing" || !color || t.chess.turn() !== color || !sq.test(m.from) || !sq.test(m.to)) return push();
    const timed = t.clock.active === color;
    if (timed && remaining(color) <= 0) return end(flagResult(color));
    let mv;
    try {
      mv = t.chess.move({ from: m.from, to: m.to, promotion: /^[qrbn]$/.test(m.promotion) ? m.promotion : undefined });
    } catch {
      return push();
    }
    if (timed) t.clock[color] = remaining(color);
    t.clock.active = null;
    t.sans.push(mv.san);
    t.last = { from: mv.from, to: mv.to };
    t.drawOffer = null;
    if (t.sans.length > 2) t.clock[color] += t.tc.inc * 1000;

    const c = t.chess;
    if (c.isGameOver()) {
      return end(
        c.isCheckmate() ? { winner: color, reason: "checkmate" }
        : { winner: null, reason: c.isStalemate() ? "stalemate" : c.isThreefoldRepetition() ? "threefold repetition" : c.isInsufficientMaterial() ? "insufficient material" : "50-move rule" });
    }
    if (t.sans.length >= 2) {
      t.clock.active = c.turn();
      t.clock.since = now();
    }
    watchFirstMove();
    scheduleFlag();
    push();
  }

  function draw(p, action) {
    const color = colorOf(p.token);
    if (!color || t.status !== "playing") return;
    if (action === "offer" && !t.drawOffer) t.drawOffer = color;
    else if (action === "accept" && t.drawOffer === opp(color)) return end({ winner: null, reason: "agreement" });
    else if (action === "decline" && t.drawOffer === opp(color)) t.drawOffer = null;
    else if (action === "cancel" && t.drawOffer === color) t.drawOffer = null;
    push();
  }

  function rematch(p) {
    const color = colorOf(p.token);
    if (!color || t.status !== "over" || !t.seats.w || !t.seats.b) return;
    t.rematch[color] = true;
    if (t.rematch.w && t.rematch.b) {
      [t.seats.w, t.seats.b] = [t.seats.b, t.seats.w];
      start();
    }
    push();
  }

  function chat(p, text) {
    if (colorOf(p.token) || p.view !== "table") return;
    const clean = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
    if (!clean) return;
    // at most 5 messages in a burst, then one per second
    p.chatBudget = Math.min(5, (p.chatBudget ?? 5) + (now() - (p.chatAt ?? now())) / 1000);
    p.chatAt = now();
    if (p.chatBudget < 1) return send(p.ws, { t: "error", message: "You're sending messages too fast" });
    p.chatBudget -= 1;
    const line = { id: (t.chat.at(-1)?.id ?? 0) + 1, name: p.name, text: clean };
    t.chat.push(line);
    if (t.chat.length > CHAT_KEEP) t.chat.shift();
    for (const w of watchers()) if (!colorOf(w.token)) send(w.ws, { t: "chatline", line });
  }

  return {
    isSeated: (token) => !!colorOf(token),
    /** A connection that shows the table page arrived (or renamed itself). */
    enter(p) {
      const color = colorOf(p.token);
      if (color) clearTimeout(gone[color]);
      sendChat(p);
      push();
    },
    /** A connection left the table page. */
    leave(token) {
      const color = colorOf(token);
      if (color) {
        clearTimeout(gone[color]);
        gone[color] = setTimeout(() => {
          if (t.seats[color] === token && !connected(token)) stand({ token });
        }, t.status === "playing" ? PLAY_GONE_MS : WAIT_GONE_MS);
      }
      push();
    },
    handle(p, m) {
      switch (m.t) {
        case "sit": return sit(p, m);
        case "stand": return stand(p);
        case "move": return move(p, m);
        case "resign": {
          const color = colorOf(p.token);
          return color && end({ winner: opp(color), reason: "resignation" });
        }
        case "draw": return draw(p, m.action);
        case "rematch": return rematch(p);
        case "chat": return chat(p, m.text);
      }
    },
  };
}
