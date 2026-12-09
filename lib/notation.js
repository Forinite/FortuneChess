import { PIECE_NAME } from "./position";
import { applyMove } from "./planBoard";
import { START } from "./position";

// Standard algebraic notation (SAN) for moves that may not have been played yet.
//   e4 · Nf3 · exd5 · Nbd2 · O-O · O-O-O · e8=Q · Rxa7
// Check / mate marks (+ #) can't be known for premoves, so they're only present on moves that were
// really played (those come from chess.js on the server).

const LETTER = { P: "", N: "N", B: "B", R: "R", Q: "Q", K: "K" };
const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const FILES = "abcdefgh";

const at = (f, r) => (f < 0 || f > 7 || r < 1 || r > 8 ? null : FILES[f] + r);

/** Squares strictly between two squares on a shared rank/file/diagonal (else null). */
export function between(a, b) {
  const df = b.charCodeAt(0) - a.charCodeAt(0), dr = Number(b[1]) - Number(a[1]);
  if (!(df === 0 || dr === 0 || Math.abs(df) === Math.abs(dr)) || (df === 0 && dr === 0)) return null;
  const sf = Math.sign(df), sr = Math.sign(dr);
  const out = [];
  let f = FILES.indexOf(a[0]) + sf, r = Number(a[1]) + sr;
  while (at(f, r) && at(f, r) !== b) { out.push(at(f, r)); f += sf; r += sr; }
  return out;
}

/** Can the piece on `from` reach `to` on this board (blockers respected)? Used for disambiguation. */
function reaches(pos, from, to) {
  const t = pos[from][1];
  const df = Math.abs(to.charCodeAt(0) - from.charCodeAt(0)), dr = Math.abs(Number(to[1]) - Number(from[1]));
  if (t === "N") return (df === 1 && dr === 2) || (df === 2 && dr === 1);
  if (t === "K") return Math.max(df, dr) === 1;
  const straight = df === 0 || dr === 0, diagonal = df === dr;
  if ((t === "R" && !straight) || (t === "B" && !diagonal) || (t === "Q" && !straight && !diagonal)) return false;
  return (between(from, to) || []).every((s) => !pos[s]);
}

/**
 * SAN of from→to on `pos`. `piece` overrides what stands on `from` (used to show what a player
 * *meant* to move when it's no longer there).
 */
export function sanOf(pos, from, to, promo, piece = pos[from]) {
  if (!piece) return `${from}${to}`;
  const type = piece[1];
  if (type === "K" && from[1] === to[1] && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
    return to[0] === "g" ? "O-O" : "O-O-O";
  }
  if (type === "P") {
    const capture = from[0] !== to[0]; // a pawn only captures diagonally
    const p = promo && (to[1] === "8" || to[1] === "1") ? `=${promo.toUpperCase()}` : "";
    return `${capture ? `${from[0]}x` : ""}${to}${p}`;
  }
  const capture = !!pos[to];
  const others = Object.keys(pos).filter((q) => q !== from && pos[q] === piece && reaches(pos, q, to));
  let dis = "";
  if (others.length) {
    const sameFile = others.some((q) => q[0] === from[0]);
    const sameRank = others.some((q) => q[1] === from[1]);
    dis = !sameFile ? from[0] : !sameRank ? from[1] : from;
  }
  return `${LETTER[type]}${dis}${capture ? "x" : ""}${to}`;
}

/** SAN for each premove of a plan, each read against the planning board at that point. */
export function planSans(plan, color) {
  let pos = START;
  return plan.map((u) => {
    const s = sanOf(pos, u.slice(0, 2), u.slice(2, 4), u[4]);
    pos = applyMove(pos, u, color);
    return s;
  });
}

/** "12. Nf3" for White, "12… Nc6" for Black. */
export const numbered = (i, color, san) => (color === "w" ? `${i + 1}. ${san}` : `${i + 1}… ${san}`);

export { PIECE_NAME };
