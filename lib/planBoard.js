import { fileOf, parseUci, rankOf, squareName, startBoard } from "./premoveRules.mjs";

/** Apply one uci move (e2e4, h12h13q …) to a position map. Returns a new map. */
export function applyMove(pos, uci, color, opts) {
  const out = { ...pos };
  const { from, to, promo } = parseUci(uci);
  const piece = out[from];
  if (!piece) return out;
  delete out[from];
  const step = fileOf(to) - fileOf(from);
  if (piece[1] === "K" && rankOf(from) === rankOf(to) && Math.abs(step) === 2) {
    // castling: bring the rook from the matching corner of the starting block
    const dir = Math.sign(step);
    const corner = squareName(fileOf(from) + (dir > 0 ? 3 : -4), rankOf(from), opts);
    if (out[corner]) {
      out[squareName(fileOf(from) + dir, rankOf(from), opts)] = out[corner];
      delete out[corner];
    }
  }
  const promotes = piece[1] === "P" && rankOf(to) === (color === "w" ? opts.h : 1);
  out[to] = promotes ? color + (promo || "q").toUpperCase() : piece;
  return out;
}

/**
 * Your planning board: only YOUR moves are applied; the opponent's pieces stay on their
 * starting squares (you can't know what they'll do).
 */
export function applyPlan(plan, color, opts) {
  let pos = startBoard(opts);
  for (const u of plan) pos = applyMove(pos, u, color, opts);
  return pos;
}
