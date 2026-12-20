// Premove Chess rules for any board from 8×8 to 15×15, with or without check.
// Shared by the game server and the browser (.mjs so that plain Node can import it too).
// chess.js only knows 8×8 with check, which is why Premove Chess has its own engine.

export const FILES = "abcdefghijklmno";
export const MIN_SIZE = 8;
export const MAX_SIZE = FILES.length; // 15
export const DEFAULT_OPTS = { w: 8, h: 8, kingCapture: false };

const size = (n) => (Number.isFinite(Number(n)) ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(Number(n)))) : 8);
export const cleanOpts = (o) => ({ w: size(o?.w), h: size(o?.h), kingCapture: o?.kingCapture === true });
export const optsLabel = (o) => `${o.kingCapture ? "King capture" : "Checkmate"} · ${o.w}×${o.h}`;

export const fileOf = (s) => FILES.indexOf(s[0]);
export const rankOf = (s) => Number(s.slice(1));
export const squareName = (f, r, o) => (f < 0 || f >= o.w || r < 1 || r > o.h ? null : FILES[f] + r);

const UCI = /^([a-o])(1[0-5]|[1-9])([a-o])(1[0-5]|[1-9])([qrbn])?$/;
/** "h12h13q" -> { from, to, promo }, or null. */
export function parseUci(u) {
  const m = typeof u === "string" && UCI.exec(u);
  return m ? { from: m[1] + m[2], to: m[3] + m[4], promo: m[5] } : null;
}

/** Where the normal 8×8 setup sits: centred. With an odd size the spare square goes to the far side. */
export function layout(o) {
  const ox = Math.floor((o.w - 8) / 2);
  const oy = Math.floor((o.h - 8) / 2);
  return {
    ox, oy,
    kingFile: ox + 4,
    rookFiles: { k: ox + 7, q: ox },
    back: { w: oy + 1, b: oy + 8 },
    pawn: { w: oy + 2, b: oy + 7 },
    last: { w: o.h, b: 1 }, // pawns promote on the far edge of the whole board
  };
}

export function startBoard(o) {
  const l = layout(o);
  const pos = {};
  [..."RNBQKBNR"].forEach((t, i) => {
    for (const c of ["w", "b"]) {
      pos[squareName(l.ox + i, l.back[c], o)] = c + t;
      pos[squareName(l.ox + i, l.pawn[c], o)] = c + "P";
    }
  });
  return pos;
}

const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ALL = [...ROOK, ...BISHOP];
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const SLIDES = { R: ROOK, B: BISHOP, Q: ALL };
const STEPS = { N: KNIGHT, K: ALL };
const other = (c) => (c === "w" ? "b" : "w");

export function newGame(opts = DEFAULT_OPTS) {
  const g = {
    opts, pos: startBoard(opts), turn: "w",
    castle: { w: { k: true, q: true }, b: { k: true, q: true } },
    ep: null, half: 0, seen: new Map(),
  };
  g.seen.set(positionKey(g), 1);
  return g;
}

/** Is `sq` attacked by a piece of colour `by`? */
export function attacked(pos, sq, by, o) {
  const f = fileOf(sq), r = rankOf(sq);
  const at = (df, dr) => pos[squareName(f + df, r + dr, o)];
  const pr = by === "w" ? -1 : 1;
  if (at(-1, pr) === by + "P" || at(1, pr) === by + "P") return true;
  if (KNIGHT.some(([a, b]) => at(a, b) === by + "N")) return true;
  if (ALL.some(([a, b]) => at(a, b) === by + "K")) return true;
  for (const [a, b] of ALL) {
    const straight = a === 0 || b === 0;
    for (let k = 1; ; k++) {
      const s = squareName(f + a * k, r + b * k, o);
      if (!s) break;
      const p = pos[s];
      if (!p) continue;
      if (p[0] === by && (p[1] === "Q" || p[1] === (straight ? "R" : "B"))) return true;
      break;
    }
  }
  return false;
}

export function inCheck(g, color = g.turn) {
  if (g.opts.kingCapture) return false;
  for (const s in g.pos) if (g.pos[s] === color + "K") return attacked(g.pos, s, other(color), g.opts);
  return false;
}

/** Moves by piece movement and blockers only (king safety is checked afterwards). */
function pseudo(g, from) {
  const { pos, opts: o } = g;
  const [color, type] = pos[from];
  const f = fileOf(from), r = rankOf(from);
  const l = layout(o);
  const out = [];
  const push = (to, extra) => {
    if (type === "P" && rankOf(to) === l.last[color]) for (const promo of "qrbn") out.push({ from, to, promo, ...extra });
    else out.push({ from, to, ...extra });
  };
  if (type === "P") {
    const d = color === "w" ? 1 : -1;
    const one = squareName(f, r + d, o);
    if (one && !pos[one]) {
      push(one);
      const two = squareName(f, r + 2 * d, o);
      if (r === l.pawn[color] && two && !pos[two]) push(two, { double: one });
    }
    for (const df of [-1, 1]) {
      const to = squareName(f + df, r + d, o);
      if (!to) continue;
      if (pos[to] && pos[to][0] !== color) push(to);
      else if (to === g.ep && !pos[to]) push(to, { enPassant: squareName(f + df, r, o) });
    }
    return out;
  }
  if (STEPS[type]) {
    for (const [a, b] of STEPS[type]) {
      const to = squareName(f + a, r + b, o);
      if (to && pos[to]?.[0] !== color) push(to);
    }
  } else {
    for (const [a, b] of SLIDES[type]) {
      for (let k = 1; ; k++) {
        const to = squareName(f + a * k, r + b * k, o);
        if (!to || pos[to]?.[0] === color) break;
        push(to);
        if (pos[to]) break;
      }
    }
  }
  if (type === "K" && f === l.kingFile && r === l.back[color]) {
    for (const [side, dir] of [["k", 1], ["q", -1]]) {
      const rookFile = l.rookFiles[side];
      const rook = squareName(rookFile, r, o);
      if (!g.castle[color][side] || pos[rook] !== color + "R") continue;
      let clear = true;
      for (let x = f + dir; x !== rookFile; x += dir) if (pos[squareName(x, r, o)]) clear = false;
      if (!clear) continue;
      const mid = squareName(f + dir, r, o);
      if (!o.kingCapture && (attacked(pos, from, other(color), o) || attacked(pos, mid, other(color), o))) continue;
      out.push({ from, to: squareName(f + 2 * dir, r, o), rook: [rook, mid], side });
    }
  }
  return out;
}

export function boardAfter(pos, m) {
  const next = { ...pos };
  const piece = next[m.from];
  delete next[m.from];
  if (m.enPassant) delete next[m.enPassant];
  next[m.to] = m.promo ? piece[0] + m.promo.toUpperCase() : piece;
  if (m.rook) {
    next[m.rook[1]] = next[m.rook[0]];
    delete next[m.rook[0]];
  }
  return next;
}

/** Legal moves of the piece on `from` for the side to move. */
export function movesFrom(g, from) {
  if (g.pos[from]?.[0] !== g.turn) return [];
  const list = pseudo(g, from);
  if (g.opts.kingCapture) return list;
  return list.filter((m) => !inCheck({ ...g, pos: boardAfter(g.pos, m) }, g.turn));
}

export const hasMoves = (g) => Object.keys(g.pos).some((s) => movesFrom(g, s).length > 0);

function positionKey(g) {
  const board = Object.keys(g.pos).sort().map((s) => s + g.pos[s]).join("");
  const c = g.castle;
  // en passant only makes two positions different if the capture can really be made
  const ep = g.ep && Object.keys(g.pos).some((s) => g.pos[s][1] === "P" && movesFrom(g, s).some((m) => m.to === g.ep)) ? g.ep : "-";
  return `${board}|${g.turn}|${+c.w.k}${+c.w.q}${+c.b.k}${+c.b.q}|${ep}`;
}

function insufficient(pos) {
  const rest = Object.keys(pos).filter((s) => pos[s][1] !== "K");
  if (!rest.length) return true;
  if (rest.length === 1 && "NB".includes(pos[rest[0]][1])) return true;
  return rest.every((s) => pos[s][1] === "B") && new Set(rest.map((s) => (fileOf(s) + rankOf(s)) % 2)).size === 1;
}

function sanFor(g, m) {
  if (m.rook) return m.side === "k" ? "O-O" : "O-O-O";
  const type = g.pos[m.from][1];
  const capture = !!g.pos[m.to] || !!m.enPassant;
  const promo = m.promo ? `=${m.promo.toUpperCase()}` : "";
  if (type === "P") return `${capture ? `${m.from[0]}x` : ""}${m.to}${promo}`;
  const others = Object.keys(g.pos).filter((s) => s !== m.from && g.pos[s] === g.pos[m.from] && movesFrom(g, s).some((x) => x.to === m.to));
  let dis = "";
  if (others.length) {
    const sameFile = others.some((s) => fileOf(s) === fileOf(m.from));
    const sameRank = others.some((s) => rankOf(s) === rankOf(m.from));
    dis = !sameFile ? m.from[0] : !sameRank ? String(rankOf(m.from)) : m.from;
  }
  return `${type}${dis}${capture ? "x" : ""}${m.to}`;
}

/** Copy without the repetition table (for planners that simulate many futures). */
export const cloneGame = (g) => ({
  ...g, pos: { ...g.pos }, castle: { w: { ...g.castle.w }, b: { ...g.castle.b } }, seen: new Map(),
});

/** All legal moves of the side to move (move objects; `uci` added). */
export function legalMoves(g) {
  const out = [];
  for (const s in g.pos) {
    if (g.pos[s][0] !== g.turn) continue;
    for (const m of movesFrom(g, s)) {
      m.uci = m.from + m.to + (m.promo || "");
      out.push(m);
    }
  }
  return out;
}

/** Apply a move object from movesFrom in place (no result checks). Returns { mover, type, victim }. */
export function advance(g, m) {
  const mover = g.turn;
  const [, type] = g.pos[m.from];
  const victim = g.pos[m.enPassant || m.to];
  const l = layout(g.opts);
  g.pos = boardAfter(g.pos, m);
  g.half = type === "P" || victim ? 0 : g.half + 1;
  g.ep = m.double || null;
  if (type === "K") g.castle[mover] = { k: false, q: false };
  for (const c of ["w", "b"]) {
    for (const side of ["k", "q"]) {
      if (g.pos[squareName(l.rookFiles[side], l.back[c], g.opts)] !== c + "R") g.castle[c][side] = false;
    }
  }
  g.turn = other(mover);
  return { mover, type, victim };
}

/**
 * Play one uci move. Returns null if it is illegal (the game is left untouched), otherwise
 * { from, to, san, result } where result is null or { winner: "w"|"b"|null, reason }.
 */
export function playMove(g, uci) {
  const u = parseUci(uci);
  if (!u) return null;
  const all = movesFrom(g, u.from).filter((m) => m.to === u.to);
  const m = all.find((x) => !x.promo || x.promo === (u.promo || "q"));
  if (!m) return null;

  const mover = g.turn;
  const [, type] = g.pos[m.from];
  const victim = g.pos[m.enPassant || m.to];
  let san = sanFor(g, m);
  const l = layout(g.opts);

  g.pos = boardAfter(g.pos, m);
  g.half = type === "P" || victim ? 0 : g.half + 1;
  g.ep = m.double || null;
  if (type === "K") g.castle[mover] = { k: false, q: false };
  for (const c of ["w", "b"]) {
    for (const side of ["k", "q"]) {
      if (g.pos[squareName(l.rookFiles[side], l.back[c], g.opts)] !== c + "R") g.castle[c][side] = false;
    }
  }
  g.turn = other(mover);

  const done = (result) => ({ from: m.from, to: m.to, san, result });
  // King capture: the only way to end the game on the board is to take the king.
  if (g.opts.kingCapture) return done(victim?.[1] === "K" ? { winner: mover, reason: "king captured" } : null);

  const key = positionKey(g);
  const times = (g.seen.get(key) || 0) + 1;
  g.seen.set(key, times);
  const check = inCheck(g);
  const stuck = !hasMoves(g);
  if (check) san += stuck ? "#" : "+";
  if (stuck) return done(check ? { winner: mover, reason: "checkmate" } : { winner: null, reason: "stalemate" });
  if (times >= 3) return done({ winner: null, reason: "threefold repetition" });
  if (insufficient(g.pos)) return done({ winner: null, reason: "insufficient material" });
  if (g.half >= 100) return done({ winner: null, reason: "50-move rule" });
  return done(null);
}
