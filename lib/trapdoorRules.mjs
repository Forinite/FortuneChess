// Trap Door Chess rules: normal chess on 8×8, but every N full moves the outer ring of the
// remaining board falls away and every piece standing on it is lost.
//
//   level 0: a1–h8 (8×8)   level 1: b2–g7 (6×6)   level 2: c3–f6 (4×4, the smallest board)
//
// House rules (also shown on the page):
//  - The rim falls right after Black completes the Nth move (so after 24 plies by default).
//  - A king standing on the rim falls with it and that side loses (both kings fall: draw).
//  - If the fall leaves the side that just moved in check (a rim piece was shielding it), that side loses.
//  - Pawns that end up on their new far edge after a fall promote to a queen.
//  - Castling needs the rook, which stands on the rim, so it is gone after the first fall.
// Everything else is standard chess (check, mate, stalemate, en passant, promotion, 50-move rule, repetition).

import { FILES, fileOf, parseUci, rankOf } from "./premoveRules.mjs";

export { FILES, fileOf, rankOf };
export const SIZE = 8;
export const MAX_LEVEL = 2; // 8×8 -> 6×6 -> 4×4
export const DEFAULT_EVERY = 12;
export const MIN_EVERY = 1;
export const MAX_EVERY = 40;

const other = (c) => (c === "w" ? "b" : "w");
export const cleanEvery = (n) => (Number.isFinite(Number(n)) ? Math.min(MAX_EVERY, Math.max(MIN_EVERY, Math.round(Number(n)))) : DEFAULT_EVERY);

/** Bounds of the squares still standing: files lo..hi, ranks lo+1..hi+1. */
export const bounds = (level) => ({ lo: level, hi: SIZE - 1 - level });
export const boardSize = (level) => SIZE - 2 * level;
export const alive = (sq, level) => {
  const { lo, hi } = bounds(level);
  const f = fileOf(sq), r = rankOf(sq) - 1;
  return f >= lo && f <= hi && r >= lo && r <= hi;
};
const squareName = (f, r, b) => (f < b.lo || f > b.hi || r - 1 < b.lo || r - 1 > b.hi ? null : FILES[f] + r);

/** Every square of the 8×8 grid that has already fallen. */
export function holeSquares(level) {
  const out = [];
  for (let r = 1; r <= SIZE; r++) for (let f = 0; f < SIZE; f++) if (!alive(FILES[f] + r, level)) out.push(FILES[f] + r);
  return out;
}
/** Squares that fall next (the ring of the current board), or [] when the board is as small as it gets. */
export function nextRim(level) {
  if (level >= MAX_LEVEL) return [];
  const out = [];
  for (let r = 1; r <= SIZE; r++) for (let f = 0; f < SIZE; f++) {
    const sq = FILES[f] + r;
    if (alive(sq, level) && !alive(sq, level + 1)) out.push(sq);
  }
  return out;
}

const START = {};
[..."RNBQKBNR"].forEach((t, i) => {
  START[FILES[i] + 1] = "w" + t;
  START[FILES[i] + 2] = "wP";
  START[FILES[i] + 7] = "bP";
  START[FILES[i] + 8] = "b" + t;
});

const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ALL = [...ROOK, ...BISHOP];
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const SLIDES = { R: ROOK, B: BISHOP, Q: ALL };
const STEPS = { N: KNIGHT, K: ALL };

export function newGame(every = DEFAULT_EVERY) {
  const g = {
    every: cleanEvery(every), level: 0, pos: { ...START }, turn: "w", plies: 0,
    castle: { w: { k: true, q: true }, b: { k: true, q: true } },
    ep: null, half: 0, seen: new Map(),
  };
  g.seen.set(positionKey(g), 1);
  return g;
}

export const cloneGame = (g) => ({
  ...g, pos: { ...g.pos }, castle: { w: { ...g.castle.w }, b: { ...g.castle.b } }, seen: new Map(g.seen),
});

/** Full moves left until the next fall (1 = the fall comes after the next ply pair completes). */
export function movesUntilFall(g) {
  if (g.level >= MAX_LEVEL) return null;
  const n = g.every * 2;
  const into = g.plies % n; // plies played since the last fall (plies is only reset by falls: see playMove)
  return Math.ceil((n - into) / 2);
}

function attacked(pos, sq, by, b) {
  const f = fileOf(sq), r = rankOf(sq);
  const at = (df, dr) => pos[squareName(f + df, r + dr, b)];
  const pr = by === "w" ? -1 : 1;
  if (at(-1, pr) === by + "P" || at(1, pr) === by + "P") return true;
  if (KNIGHT.some(([a, c]) => at(a, c) === by + "N")) return true;
  if (ALL.some(([a, c]) => at(a, c) === by + "K")) return true;
  for (const [a, c] of ALL) {
    const straight = a === 0 || c === 0;
    for (let k = 1; ; k++) {
      const s = squareName(f + a * k, r + c * k, b);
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
  const b = bounds(g.level);
  for (const s in g.pos) if (g.pos[s] === color + "K") return attacked(g.pos, s, other(color), b);
  return false;
}

function pseudo(g, from) {
  const { pos } = g;
  const b = bounds(g.level);
  const [color, type] = pos[from];
  const f = fileOf(from), r = rankOf(from);
  const last = color === "w" ? b.hi + 1 : b.lo + 1;
  const out = [];
  const push = (to, extra) => {
    if (type === "P" && rankOf(to) === last) for (const promo of "qrbn") out.push({ from, to, promo, ...extra });
    else out.push({ from, to, ...extra });
  };
  if (type === "P") {
    const d = color === "w" ? 1 : -1;
    const one = squareName(f, r + d, b);
    if (one && !pos[one]) {
      push(one);
      const two = squareName(f, r + 2 * d, b);
      if (r === (color === "w" ? 2 : 7) && two && !pos[two]) push(two, { double: one });
    }
    for (const df of [-1, 1]) {
      const to = squareName(f + df, r + d, b);
      if (!to) continue;
      if (pos[to] && pos[to][0] !== color) push(to);
      else if (to === g.ep && !pos[to]) push(to, { enPassant: squareName(f + df, r, b) });
    }
    return out;
  }
  if (STEPS[type]) {
    for (const [a, c] of STEPS[type]) {
      const to = squareName(f + a, r + c, b);
      if (to && pos[to]?.[0] !== color) push(to);
    }
  } else {
    for (const [a, c] of SLIDES[type]) {
      for (let k = 1; ; k++) {
        const to = squareName(f + a * k, r + c * k, b);
        if (!to || pos[to]?.[0] === color) break;
        push(to);
        if (pos[to]) break;
      }
    }
  }
  // Castling only exists on the full board (the rooks stand on the rim)
  if (type === "K" && g.level === 0 && f === 4 && r === (color === "w" ? 1 : 8)) {
    for (const [side, dir, rookFile] of [["k", 1, 7], ["q", -1, 0]]) {
      const rook = FILES[rookFile] + r;
      if (!g.castle[color][side] || pos[rook] !== color + "R") continue;
      let clear = true;
      for (let x = f + dir; x !== rookFile; x += dir) if (pos[FILES[x] + r]) clear = false;
      if (!clear) continue;
      const mid = FILES[f + dir] + r;
      if (attacked(pos, from, other(color), b) || attacked(pos, mid, other(color), b)) continue;
      out.push({ from, to: FILES[f + 2 * dir] + r, rook: [rook, mid], side });
    }
  }
  return out;
}

function boardAfter(pos, m) {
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

export function movesFrom(g, from) {
  if (g.pos[from]?.[0] !== g.turn) return [];
  return pseudo(g, from).filter((m) => !inCheck({ ...g, pos: boardAfter(g.pos, m) }, g.turn));
}
export const hasMoves = (g) => Object.keys(g.pos).some((s) => movesFrom(g, s).length > 0);

function positionKey(g) {
  const board = Object.keys(g.pos).sort().map((s) => s + g.pos[s]).join("");
  const c = g.castle;
  const ep = g.ep && Object.keys(g.pos).some((s) => g.pos[s][1] === "P" && movesFrom(g, s).some((m) => m.to === g.ep)) ? g.ep : "-";
  return `${board}|${g.turn}|${g.level}|${+c.w.k}${+c.w.q}${+c.b.k}${+c.b.q}|${ep}`;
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

/**
 * The rim falls. Returns { lost: { sq: piece }, promoted: [sq], result } and updates g in place.
 * `mover` is the side that just moved (g.turn is already the other side).
 */
function dropRim(g, mover) {
  const rim = nextRim(g.level);
  const lost = {};
  for (const sq of rim) {
    if (g.pos[sq]) {
      lost[sq] = g.pos[sq];
      delete g.pos[sq];
    }
  }
  g.level += 1;
  g.ep = null;
  g.half = 0;
  g.seen = new Map();
  const b = bounds(g.level);
  const promoted = [];
  for (const sq of Object.keys(g.pos)) {
    const p = g.pos[sq];
    if (p[1] === "P" && rankOf(sq) === (p[0] === "w" ? b.hi + 1 : b.lo + 1)) {
      g.pos[sq] = p[0] + "Q";
      promoted.push(sq);
    }
  }
  const wKing = Object.values(g.pos).includes("wK");
  const bKing = Object.values(g.pos).includes("bK");
  let result = null;
  if (!wKing && !bKing) result = { winner: null, reason: "both kings fell" };
  else if (!wKing) result = { winner: "b", reason: "the white king fell" };
  else if (!bKing) result = { winner: "w", reason: "the black king fell" };
  else if (inCheck(g, mover)) result = { winner: g.turn, reason: `the fall left the ${mover === "w" ? "white" : "black"} king in check` };
  return { lost, promoted, result };
}

/** Cheap copy for search (shares the repetition table, which applyMove never touches except by replacing it). */
export const cloneLight = (g) => ({ ...g, pos: { ...g.pos }, castle: { w: { ...g.castle.w }, b: { ...g.castle.b } } });

/** Every legal move of the side to move (move objects from movesFrom; `uci` added). */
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

/**
 * Apply a move object (from movesFrom) to `g` in place: board, castling rights, en passant, turn,
 * and — after Black's last move of a block — the fall of the rim. No result checks.
 * Returns { mover, type, victim, fall, fallResult }.
 */
export function applyMove(g, m) {
  const mover = g.turn;
  const [, type] = g.pos[m.from];
  const victim = g.pos[m.enPassant || m.to];
  g.pos = boardAfter(g.pos, m);
  g.half = type === "P" || victim ? 0 : g.half + 1;
  g.ep = m.double || null;
  g.plies += 1;
  if (type === "K") g.castle[mover] = { k: false, q: false };
  for (const c of ["w", "b"]) {
    for (const [side, file] of [["k", 7], ["q", 0]]) {
      if (g.pos[FILES[file] + (c === "w" ? 1 : 8)] !== c + "R") g.castle[c][side] = false;
    }
  }
  g.turn = other(mover);
  let fall = null, fallResult = null;
  // The rim falls after Black has played the last move of the block
  if (g.level < MAX_LEVEL && mover === "b" && g.plies % (g.every * 2) === 0) {
    const fell = dropRim(g, mover);
    fall = { level: g.level, lost: fell.lost, promoted: fell.promoted };
    fallResult = fell.result;
  }
  return { mover, type, victim, fall, fallResult };
}

/**
 * Play one uci move ("e2e4", "e7e8q"). Returns null if illegal (game untouched), otherwise
 * { from, to, san, result, fall } — result is null or { winner: "w"|"b"|null, reason };
 * fall is null or { level, lost: {sq: piece}, promoted: [sq] } when the rim fell after this move.
 */
export function playMove(g, uci) {
  const u = parseUci(uci);
  if (!u || u.from.length > 2 || u.to.length > 2) return null;
  const all = movesFrom(g, u.from).filter((m) => m.to === u.to);
  const m = all.find((x) => !x.promo || x.promo === (u.promo || "q"));
  if (!m) return null;

  const san = sanFor(g, m);
  const a = applyMove(g, m);
  if (a.fallResult) return { from: m.from, to: m.to, san, result: a.fallResult, fall: a.fall };
  return finish(g, a.mover, san, m, a.fall);
}

function finish(g, mover, san, m, fall) {
  const key = positionKey(g);
  const times = (g.seen.get(key) || 0) + 1;
  g.seen.set(key, times);
  const check = inCheck(g);
  const stuck = !hasMoves(g);
  if (check) san += stuck ? "#" : "+";
  const tail = { from: m.from, to: m.to, san, fall };
  if (stuck) return { ...tail, result: check ? { winner: mover, reason: "checkmate" } : { winner: null, reason: "stalemate" } };
  if (times >= 3) return { ...tail, result: { winner: null, reason: "threefold repetition" } };
  if (insufficient(g.pos)) return { ...tail, result: { winner: null, reason: "insufficient material" } };
  if (g.half >= 100) return { ...tail, result: { winner: null, reason: "50-move rule" } };
  return { ...tail, result: null };
}
