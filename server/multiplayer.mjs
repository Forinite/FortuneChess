// LAN multiplayer server: authoritative chess rooms over WebSocket.
// Run via `npm run dev` / `npm start` (scripts/run.js starts it next to Next.js).
import http from "node:http";
import os from "node:os";
import { Chess } from "chess.js";
import { WebSocketServer } from "ws";

// Hosting platforms (Render, Railway, Fly...) hand the port over as PORT. Locally WS_PORT / 3738 is used.
const PORT = Number(process.env.PORT || process.env.WS_PORT) || 3738;
// Online: ALLOWED_ORIGINS="https://my-chess.vercel.app,https://*.vercel.app" - only pages from these sites may connect.
// Not set = anybody (fine on a LAN, set it when the server is public).
const ALLOWED = (process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const originOk = (origin) => {
  if (!ALLOWED.length) return true;
  const o = String(origin || "").toLowerCase();
  return ALLOWED.some((a) => (a.includes("*") ? new RegExp("^" + a.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*") + "$").test(o) : a === o));
};
const MAX_PER_IP = Number(process.env.MAX_CONN_PER_IP) || 20;
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 1000;
const ipOf = (req) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
const perIp = new Map();

// Plain HTTP answers health checks ("is it up?") and wakes a sleeping free-tier host; everything else is the WebSocket.
const server = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/plain", "cache-control": "no-store" });
  res.end("chess game server: ok\n");
});
const wss = new WebSocketServer({
  server,
  maxPayload: 16384,
  verifyClient: ({ origin, req }) => originOk(origin) && (perIp.get(ipOf(req)) || 0) < MAX_PER_IP,
});
server.listen(PORT, "0.0.0.0");

const rooms = new Map(); // code -> room
const players = new Map(); // token -> { token, name, ws, roomCode }

const PLAN_MS = 60_000; // Premove Chess: planning time
const STEP_MS = 1_000; // Premove Chess: one ply per second while the game plays itself
const PLAN_GRACE_MS = 500; // lag allowance for the very last premoves
const UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const inProgress = (room) => room.status === "playing" || room.status === "planning";
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const opp = (c) => (c === "w" ? "b" : "w");
const now = () => Date.now();
const send = (ws, msg) => ws && ws.readyState === 1 && ws.send(JSON.stringify(msg));
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const err = (p, message) => send(p.ws, { t: "error", message });

function lanAddrs() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => i.address);
}

function cleanName(n) {
  const s = String(n ?? "").replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 20);
  return s || "Player";
}

function cleanTc(tc) {
  const min = Number(tc?.min);
  const inc = Number(tc?.inc);
  if (min === 0) return { min: 0, inc: 0 };
  return {
    min: Number.isFinite(min) ? clamp(min, 0.25, 180) : 10,
    inc: Number.isFinite(inc) ? clamp(inc, 0, 60) : 0,
  };
}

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

const colorOf = (room, token) => (room.seats.w === token ? "w" : room.seats.b === token ? "b" : null);
const roomOf = (p) => (p.roomCode ? rooms.get(p.roomCode) : null);
const isConnected = (token) => players.get(token)?.ws?.readyState === 1;

function freshClock(tc) {
  const ms = tc.min * 60000;
  return { w: ms, b: ms, active: null, since: 0 };
}

function remaining(room, c) {
  const k = room.clock;
  return k[c] - (k.active === c ? now() - k.since : 0);
}

function seatInfo(room, c) {
  const token = room.seats[c];
  return token ? { name: players.get(token)?.name ?? "Player", connected: isConnected(token) } : null;
}

function snapshot(room, you) {
  return {
    code: room.code,
    you,
    v: ++room.v,
    status: room.status,
    result: room.result,
    tc: room.tc,
    fen: room.chess.fen(),
    turn: room.chess.turn(),
    check: room.chess.inCheck(),
    sans: room.sans,
    last: room.last,
    players: { w: seatInfo(room, "w"), b: seatInfo(room, "b") },
    clock: {
      w: Math.max(0, remaining(room, "w")),
      b: Math.max(0, remaining(room, "b")),
      active: room.clock.active,
    },
    drawOffer: room.drawOffer,
    rematch: room.rematch,
    variant: room.variant,
    round: room.round,
    planTotal: PLAN_MS,
    planLeft: room.status === "planning" ? Math.max(0, room.planEnds - now()) : 0,
    plan: room.plans[you], // your own premoves (the opponent's stay secret until the game is over)
    executed: room.idx[you],
    ...(room.status === "over" ? { plans: room.plans, idx: room.idx } : {}),
  };
}

function pushState(room) {
  for (const c of ["w", "b"]) {
    const token = room.seats[c];
    if (token) send(players.get(token)?.ws, { t: "state", room: snapshot(room, c) });
  }
}

function lobbyList() {
  return [...rooms.values()]
    .filter((r) => r.status === "waiting" && isConnected(r.seats[r.hostColor]))
    .map((r) => ({
      code: r.code,
      host: players.get(r.seats[r.hostColor])?.name ?? "Player",
      yourColor: opp(r.hostColor),
      tc: r.tc,
      variant: r.variant,
    }));
}

function broadcastLobby() {
  const list = lobbyList();
  for (const p of players.values()) {
    if (!p.roomCode && p.ws) send(p.ws, { t: "lobby", rooms: list });
  }
}

function newCode() {
  let code;
  do {
    code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function endGame(room, result) {
  if (room.status === "over") return;
  clearTimeout(room.flagTimer);
  clearTimeout(room.planTimer);
  clearInterval(room.execTimer);
  const k = room.clock;
  if (k.active) {
    k[k.active] = Math.max(0, k[k.active] - (now() - k.since));
    k.active = null;
  }
  room.status = "over";
  room.result = result;
  room.drawOffer = null;
  room.rematch = { w: false, b: false };
  pushState(room);
}

function flagResult(room, loser) {
  const winner = opp(loser);
  return hasMatingMaterial(room.chess, winner)
    ? { winner, loser, reason: "timeout" }
    : { winner: null, loser, reason: "timeout vs insufficient material" };
}

function scheduleFlag(room) {
  clearTimeout(room.flagTimer);
  const c = room.clock.active;
  if (room.status !== "playing" || !c) return;
  room.flagTimer = setTimeout(() => {
    if (room.status !== "playing" || !room.clock.active) return;
    const a = room.clock.active;
    if (remaining(room, a) <= 0) {
      room.clock[a] = 0;
      endGame(room, flagResult(room, a));
    } else scheduleFlag(room);
  }, Math.max(0, remaining(room, c)) + 30);
}

function newGameInRoom(room) {
  room.chess = new Chess();
  room.sans = [];
  room.last = null;
  room.status = "playing";
  room.result = null;
  room.drawOffer = null;
  room.rematch = { w: false, b: false };
  room.clock = freshClock(room.tc);
  clearTimeout(room.flagTimer);
}

// ---------- message handlers ----------
function hello(ws, m) {
  if (typeof m.token !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(m.token)) return ws.close(4001, "bad token");
  let p = players.get(m.token);
  if (!p) {
    p = { token: m.token, name: "Player", ws: null, roomCode: null };
    players.set(m.token, p);
  }
  if (p.ws && p.ws !== ws) {
    const old = p.ws;
    old.player = null;
    old.close(4000, "replaced");
  }
  p.ws = ws;
  ws.player = p;
  p.name = cleanName(m.name);
  send(ws, { t: "info", addrs: lanAddrs() });
  const room = roomOf(p);
  if (room && colorOf(room, p.token)) pushState(room);
  else p.roomCode = null;
  broadcastLobby();
}

function create(p, m) {
  if (roomOf(p)) return err(p, "You are already in a game");
  if (rooms.size >= MAX_ROOMS) return err(p, "The server is full right now, try again in a few minutes");
  const variant = m.variant === "premove" ? "premove" : "normal";
  const tc = variant === "premove" ? { min: 0, inc: 0 } : cleanTc(m.tc);
  const color = m.color === "w" || m.color === "b" ? m.color : Math.random() < 0.5 ? "w" : "b";
  const code = newCode();
  const room = {
    code, tc, variant, hostColor: color, seats: { w: null, b: null },
    chess: new Chess(), sans: [], last: null, status: "waiting", result: null,
    clock: freshClock(tc), flagTimer: null, drawOffer: null,
    rematch: { w: false, b: false }, v: 0, emptySince: null,
    plans: { w: [], b: [] }, idx: { w: 0, b: 0 }, round: 0, planEnds: 0, planTimer: null, execTimer: null,
  };
  room.seats[color] = p.token;
  rooms.set(code, room);
  p.roomCode = code;
  pushState(room);
  broadcastLobby();
}

function join(p, m) {
  if (roomOf(p)) return err(p, "You are already in a game");
  const room = rooms.get(String(m.code ?? "").toUpperCase().trim());
  if (!room) return err(p, "Game not found — check the code");
  if (room.status !== "waiting" || (room.seats.w && room.seats.b)) return err(p, "That game is already full");
  const wanted = m.variant === "premove" ? "premove" : "normal";
  if (room.variant !== wanted)
    return err(p, `That code is for ${room.variant === "premove" ? "Premove Chess" : "Multiplayer chess"}`);
  const color = room.seats.w ? "b" : "w";
  room.seats[color] = p.token;
  p.roomCode = room.code;
  if (room.variant === "premove") startPlanning(room);
  else {
    room.status = "playing";
    pushState(room);
  }
  broadcastLobby();
}

function move(p, m) {
  const room = roomOf(p);
  if (!room || room.status !== "playing" || room.variant === "premove") return;
  const color = colorOf(room, p.token);
  if (!color || room.chess.turn() !== color) return pushState(room);
  const sq = /^[a-h][1-8]$/;
  if (!sq.test(m.from) || !sq.test(m.to)) return pushState(room);
  const promotion = typeof m.promotion === "string" && /^[qrbn]$/.test(m.promotion) ? m.promotion : undefined;

  const timed = room.tc.min > 0;
  if (timed && room.clock.active === color && remaining(room, color) <= 0) {
    room.clock[color] = 0;
    return endGame(room, flagResult(room, color));
  }

  let mv;
  try {
    mv = room.chess.move({ from: m.from, to: m.to, promotion });
  } catch {
    err(p, "Illegal move");
    return pushState(room);
  }
  room.sans.push(mv.san);
  room.last = { from: mv.from, to: mv.to };
  room.drawOffer = null;
  const plies = room.sans.length;
  const t = now();

  if (timed) {
    const k = room.clock;
    if (k.active === color) k[color] -= t - k.since;
    k.active = null;
    if (plies > 2) k[color] += room.tc.inc * 1000;
  }

  const chess = room.chess;
  if (chess.isGameOver()) {
    let result;
    if (chess.isCheckmate()) result = { winner: color, reason: "checkmate" };
    else if (chess.isStalemate()) result = { winner: null, reason: "stalemate" };
    else if (chess.isThreefoldRepetition()) result = { winner: null, reason: "threefold repetition" };
    else if (chess.isInsufficientMaterial()) result = { winner: null, reason: "insufficient material" };
    else result = { winner: null, reason: "50-move rule" };
    return endGame(room, result);
  }

  if (timed && plies >= 2) {
    room.clock.active = chess.turn();
    room.clock.since = t;
  }
  scheduleFlag(room);
  pushState(room);
}

function resign(p) {
  const room = roomOf(p);
  const color = room && colorOf(room, p.token);
  if (!room || !color || room.status !== "playing" || room.variant === "premove") return;
  endGame(room, { winner: opp(color), reason: "resignation" });
}

function draw(p, action) {
  const room = roomOf(p);
  const color = room && colorOf(room, p.token);
  if (!room || !color || room.status !== "playing" || room.variant === "premove") return;
  if (action === "offer") {
    if (room.drawOffer || !room.seats[opp(color)]) return;
    room.drawOffer = color;
  } else if (action === "accept") {
    if (room.drawOffer && room.drawOffer !== color) return endGame(room, { winner: null, reason: "agreement" });
    return;
  } else if (action === "decline") {
    if (room.drawOffer && room.drawOffer !== color) room.drawOffer = null;
  } else if (action === "cancel") {
    if (room.drawOffer === color) room.drawOffer = null;
  }
  pushState(room);
}

function rematch(p) {
  const room = roomOf(p);
  const color = room && colorOf(room, p.token);
  if (!room || !color || room.status !== "over" || !room.seats.w || !room.seats.b) return;
  room.rematch[color] = true;
  if (room.rematch.w && room.rematch.b) {
    [room.seats.w, room.seats.b] = [room.seats.b, room.seats.w]; // swap colours
    if (room.variant === "premove") return startPlanning(room);
    newGameInRoom(room);
  }
  pushState(room);
}

function leave(p) {
  const room = roomOf(p);
  p.roomCode = null;
  if (room) {
    const color = colorOf(room, p.token);
    if (color) {
      if (inProgress(room)) endGame(room, { winner: opp(color), reason: "resignation" });
      room.seats[color] = null;
      if (room.status === "waiting" || (!room.seats.w && !room.seats.b)) destroyRoom(room);
      else pushState(room);
    }
  }
  send(p.ws, { t: "left" });
  broadcastLobby();
}

function destroyRoom(room) {
  clearTimeout(room.flagTimer);
  clearTimeout(room.planTimer);
  clearInterval(room.execTimer);
  rooms.delete(room.code);
}

// ---------- Premove Chess ----------
// Both players secretly queue moves for PLAN_MS, then the game plays itself, alternating
// White/Black premoves. Illegal premove or an empty queue on your turn = you lose.
function startPlanning(room) {
  clearTimeout(room.planTimer);
  clearInterval(room.execTimer);
  room.chess = new Chess();
  room.sans = [];
  room.last = null;
  room.result = null;
  room.drawOffer = null;
  room.rematch = { w: false, b: false };
  room.plans = { w: [], b: [] };
  room.idx = { w: 0, b: 0 };
  room.round += 1;
  room.status = "planning";
  room.planEnds = now() + PLAN_MS;
  room.planTimer = setTimeout(() => startExecution(room), PLAN_MS + PLAN_GRACE_MS + 100);
  pushState(room);
}

function plan(p, m) {
  const room = roomOf(p);
  const color = room && colorOf(room, p.token);
  if (!room || !color || room.variant !== "premove") return;
  if (room.status !== "planning" || now() > room.planEnds + PLAN_GRACE_MS) {
    err(p, "Planning time is over");
    return pushState(room);
  }
  if (!Array.isArray(m.moves) || m.moves.length > 300 || !m.moves.every((u) => typeof u === "string" && UCI_RE.test(u))) {
    err(p, "Invalid premove list");
    return pushState(room);
  }
  room.plans[color] = m.moves; // no echo needed: the client already shows its own list
}

function startExecution(room) {
  if (room.status !== "planning") return;
  room.status = "playing";
  room.idx = { w: 0, b: 0 };
  if (!room.plans.w.length && !room.plans.b.length) {
    return endGame(room, { winner: null, reason: "nobody entered any premoves" });
  }
  pushState(room);
  room.execTimer = setInterval(() => step(room), STEP_MS);
}

function boardResult(chess, mover) {
  if (chess.isCheckmate()) return { winner: mover, reason: "checkmate" };
  if (chess.isStalemate()) return { winner: null, reason: "stalemate" };
  if (chess.isThreefoldRepetition()) return { winner: null, reason: "threefold repetition" };
  if (chess.isInsufficientMaterial()) return { winner: null, reason: "insufficient material" };
  return { winner: null, reason: "50-move rule" };
}

function step(room) {
  if (room.status !== "playing") return clearInterval(room.execTimer);
  const mover = room.chess.turn();
  const list = room.plans[mover];
  const i = room.idx[mover];
  if (i >= list.length) {
    return endGame(room, {
      winner: opp(mover), loser: mover, reason: "out of premoves",
      failed: { color: mover, index: i, move: null },
    });
  }
  const uci = list[i];
  let mv;
  try {
    mv = room.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return endGame(room, {
      winner: opp(mover), loser: mover, reason: "illegal premove",
      failed: { color: mover, index: i, move: uci },
    });
  }
  room.idx[mover] = i + 1;
  room.sans.push(mv.san);
  room.last = { from: mv.from, to: mv.to };
  if (room.chess.isGameOver()) endGame(room, boardResult(room.chess, mover));
  else pushState(room);
}

function handle(ws, m) {
  if (m.t === "hello") return hello(ws, m);
  const p = ws.player;
  if (!p || p.ws !== ws) return;
  switch (m.t) {
    case "create": return create(p, m);
    case "join": return join(p, m);
    case "move": return move(p, m);
    case "resign": return resign(p);
    case "draw": return draw(p, m.action);
    case "rematch": return rematch(p);
    case "leave": return leave(p);
    case "plan": return plan(p, m);
  }
}

wss.on("connection", (ws, req) => {
  const ip = ipOf(req);
  perIp.set(ip, (perIp.get(ip) || 0) + 1);
  ws.on("close", () => { const n = (perIp.get(ip) || 1) - 1; if (n > 0) perIp.set(ip, n); else perIp.delete(ip); });
  ws.isAlive = true;
  ws.player = null;
  ws.budget = 40;                                   // message allowance: refills 20 per second, a burst of 40
  ws.refilled = Date.now();
  ws.on("pong", () => (ws.isAlive = true));
  ws.on("message", (data) => {
    const t = Date.now();
    ws.budget = Math.min(40, ws.budget + ((t - ws.refilled) / 1000) * 20);
    ws.refilled = t;
    if (ws.budget < 1) return;                      // flooding: ignore
    ws.budget -= 1;
    let m;
    try { m = JSON.parse(data.toString()); } catch { return; }
    if (!m || typeof m.t !== "string") return;
    try {
      handle(ws, m);
    } catch (e) {
      console.error("[multiplayer] handler error:", e);
      send(ws, { t: "error", message: "Server error" });
    }
  });
  ws.on("close", () => {
    const p = ws.player;
    if (!p || p.ws !== ws) return;
    p.ws = null;
    p.lastSeen = now();
    const room = roomOf(p);
    if (room) pushState(room);
    broadcastLobby();
  });
});

// Heartbeat + cleanup
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
  for (const [code, room] of rooms) {
    const anyone = ["w", "b"].some((c) => room.seats[c] && isConnected(room.seats[c]));
    if (anyone) { room.emptySince = null; continue; }
    room.emptySince ??= now();
    if (now() - room.emptySince > (room.status === "waiting" ? 30_000 : 10 * 60_000)) {
      destroyRoom(room);
    }
  }
  for (const [token, p] of players) {
    if (!p.ws && (!p.roomCode || !rooms.has(p.roomCode))) players.delete(token);
  }
  broadcastLobby();
}, 15_000);

console.log(`[multiplayer] game server listening on port ${PORT}${ALLOWED.length ? ` (origins: ${ALLOWED.join(", ")})` : " (any origin)"}`);
