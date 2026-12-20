// Shared evaluation helpers for the two built-in planners (Trap Door Chess and Premove Chess).
// Stockfish only understands the standard 8×8 board, so on shrinking / oversized boards the
// position is scored with this small evaluation instead.
import { FILES, fileOf, rankOf } from "./premoveRules.mjs";

export const VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 100000 };
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ALL = [...ROOK, ...BISHOP];

/** Static evaluation in centipawns from White's point of view. box = { x0, x1, y0, y1 } (0-based, inclusive). */
export function evalPos(pos, box) {
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const span = Math.max(1, box.x1 - box.x0, box.y1 - box.y0);
  const ys = Math.max(1, box.y1 - box.y0);
  let score = 0;
  for (const sq in pos) {
    const p = pos[sq];
    const white = p[0] === "w";
    const f = fileOf(sq), r = rankOf(sq) - 1;
    const centre = 1 - Math.max(Math.abs(f - cx), Math.abs(r - cy)) / (span / 2 + 0.5);
    const progress = white ? (r - box.y0) / ys : (box.y1 - r) / ys;
    let v = p[1] === "K" ? 0 : VAL[p[1]];
    switch (p[1]) {
      case "P": v += progress * 45 + centre * 10; break;
      case "N": v += centre * 32; break;
      case "B": v += centre * 18; break;
      case "Q": v += centre * 8; break;
      case "R": v += progress * 6; break;
      case "K": v += centre * -6; break;
    }
    score += white ? v : -v;
  }
  return score;
}

/**
 * Value of the cheapest piece of colour `by` that attacks square (f, r); Infinity if none.
 * `name(f, r)` returns the square name or null when it is off the board / fallen.
 */
export function lowestAttacker(pos, f, r, by, name) {
  let best = Infinity;
  const at = (df, dr) => {
    const s = name(f + df, r + dr);
    return s ? pos[s] : undefined;
  };
  const pr = by === "w" ? -1 : 1;
  if (at(-1, pr) === by + "P" || at(1, pr) === by + "P") best = VAL.P;
  if (KNIGHT.some(([a, b]) => at(a, b) === by + "N")) best = Math.min(best, VAL.N);
  for (const [a, b] of ALL) {
    const straight = a === 0 || b === 0;
    for (let k = 1; ; k++) {
      const s = name(f + a * k, r + b * k);
      if (!s) break;
      const p = pos[s];
      if (!p) continue;
      if (p[0] === by) {
        const t = p[1];
        if (t === "K" && k === 1) best = Math.min(best, VAL.K);
        else if (t === "Q") best = Math.min(best, VAL.Q);
        else if (t === (straight ? "R" : "B")) best = Math.min(best, VAL[t]);
      }
      break;
    }
  }
  return best;
}

/** What would the owner of the piece on `sq` stand to lose right now if the opponent took it? (0 when it is safe) */
export function hangValue(pos, sq, name) {
  const p = pos[sq];
  if (!p) return 0;
  const f = fileOf(sq), r = rankOf(sq);
  const enemy = p[0] === "w" ? "b" : "w";
  const a = lowestAttacker(pos, f, r, enemy, name);
  if (a === Infinity) return 0;
  const mine = VAL[p[1]];
  if (a < mine) return mine - a;
  const defended = lowestAttacker(pos, f, r, p[0], name) !== Infinity;
  return defended ? 0 : mine;
}

/** The most valuable thing `color` has hanging in this position. */
export function worstHang(pos, color, name) {
  let worst = 0;
  for (const sq in pos) if (pos[sq][0] === color) worst = Math.max(worst, hangValue(pos, sq, name));
  return worst;
}

export { FILES };
