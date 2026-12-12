// Paper Chess game server (LAN or online): Premove Chess rooms and the shared table, over WebSocket.
// Run via `npm run dev` / `npm start` (scripts/run.js starts it next to Next.js).
import http from "node:http";
import os from "node:os";
import { WebSocketServer } from "ws";
import { cleanOpts, newGame, parseUci, playMove, FILES } from "../lib/premoveRules.mjs";
import { createTable } from "./table.mjs";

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
const inProgress = (room) => room.status === "playing" || room.status === "planning";
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const opp = (c) => (c === "w" ? "b" : "w");
const now = () => Date.now();
const send = (ws, msg) => ws && ws.readyState === 1 && ws.send(JSON.stringify(msg));
const err = (p, message) => send(p.ws, { t: "error", message });
const table = createTable({ players, send });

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

const colorOf = (room, token) => (room.seats.w === token ? "w" : room.seats.b === token ? "b" : null);
const roomOf = (p) => (p.roomCode ? rooms.get(p.roomCode) : null);
const isConnected = (token) => players.get(token)?.ws?.readyState === 1 && players.get(token).view === "premove";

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
    opts: room.opts,
    pos: room.game.pos,
    turn: room.game.turn,
    sans: room.sans,
    last: room.last,
    players: { w: seatInfo(room, "w"), b: seatInfo(room, "b") },
    rematch: room.rematch,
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
      opts: r.opts,
    }));
}

function broadcastLobby() {
  const list = lobbyList();
  for (const p of players.values()) {
    if (!p.roomCode && p.ws && p.view === "premove") send(p.ws, { t: "lobby", rooms: list });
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
  clearTimeout(room.planTimer);
  clearInterval(room.execTimer);
  room.status = "over";
  room.result = result;
  room.rematch = { w: false, b: false };
  pushState(room);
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
  p.view = m.view === "table" ? "table" : "premove";
  send(ws, { t: "info", addrs: lanAddrs() });
  if (p.view === "table") return table.enter(p);
  if (table.isSeated(p.token)) table.leave(p.token); // a seated player moved to another page
  const room = roomOf(p);
  if (room && colorOf(room, p.token)) pushState(room);
  else p.roomCode = null;
  broadcastLobby();
}

function create(p, m) {
  if (roomOf(p)) return err(p, "You are already in a game");
  if (rooms.size >= MAX_ROOMS) return err(p, "The server is full right now, try again in a few minutes");
  const color = m.color === "w" || m.color === "b" ? m.color : Math.random() < 0.5 ? "w" : "b";
  const code = newCode();
  const opts = cleanOpts(m.opts); // the host's setup: board size and rules
  const room = {
    code, opts, hostColor: color, seats: { w: null, b: null },
    game: newGame(opts), sans: [], last: null, status: "waiting", result: null,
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
  const color = room.seats.w ? "b" : "w";
  room.seats[color] = p.token;
  p.roomCode = room.code;
  startPlanning(room);
  broadcastLobby();
}

function rematch(p) {
  const room = roomOf(p);
  const color = room && colorOf(room, p.token);
  if (!room || !color || room.status !== "over" || !room.seats.w || !room.seats.b) return;
  room.rematch[color] = true;
  if (room.rematch.w && room.rematch.b) {
    [room.seats.w, room.seats.b] = [room.seats.b, room.seats.w]; // swap colours
    return startPlanning(room);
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
  room.game = newGame(room.opts);
  room.sans = [];
  room.last = null;
  room.result = null;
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
  if (!room || !color) return;
  if (room.status !== "planning" || now() > room.planEnds + PLAN_GRACE_MS) {
    err(p, "Planning time is over");
    return pushState(room);
  }
  const onBoard = (s) => FILES.indexOf(s[0]) < room.opts.w && Number(s.slice(1)) <= room.opts.h;
  const valid = (u) => { const x = parseUci(u); return !!x && onBoard(x.from) && onBoard(x.to); };
  if (!Array.isArray(m.moves) || m.moves.length > 300 || !m.moves.every(valid)) {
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

function step(room) {
  if (room.status !== "playing") return clearInterval(room.execTimer);
  const mover = room.game.turn;
  const list = room.plans[mover];
  const i = room.idx[mover];
  if (i >= list.length) {
    return endGame(room, {
      winner: opp(mover), loser: mover, reason: "out of premoves",
      failed: { color: mover, index: i, move: null },
    });
  }
  const uci = list[i];
  const played = playMove(room.game, uci);
  if (!played) {
    return endGame(room, {
      winner: opp(mover), loser: mover, reason: "illegal premove",
      failed: { color: mover, index: i, move: uci },
    });
  }
  room.idx[mover] = i + 1;
  room.sans.push(played.san);
  room.last = { from: played.from, to: played.to };
  if (played.result) endGame(room, played.result);
  else pushState(room);
}

function handle(ws, m) {
  if (m.t === "hello") return hello(ws, m);
  const p = ws.player;
  if (!p || p.ws !== ws) return;
  if (p.view === "table") return table.handle(p, m);
  switch (m.t) {
    case "create": return create(p, m);
    case "join": return join(p, m);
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
    if (p.view === "table") table.leave(p.token);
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
    if (!p.ws && !table.isSeated(token) && (!p.roomCode || !rooms.has(p.roomCode))) players.delete(token);
  }
  broadcastLobby();
}, 15_000);

console.log(`[multiplayer] game server listening on port ${PORT}${ALLOWED.length ? ` (origins: ${ALLOWED.join(", ")})` : " (any origin)"}`);
