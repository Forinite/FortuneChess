import { START } from "./position";

/** Apply one uci move (e2e4, e7e8q …) to a position map. Returns a new map. */
export function applyMove(pos, uci, color) {
  const out = { ...pos };
  const from = uci.slice(0, 2), to = uci.slice(2, 4), promo = uci[4];
  const piece = out[from];
  if (!piece) return out;
  delete out[from];
  if (piece[1] === "K" && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
    const r = from[1];
    const [rf, rt] = to[0] === "g" ? [`h${r}`, `f${r}`] : [`a${r}`, `d${r}`];
    if (out[rf]) { out[rt] = out[rf]; delete out[rf]; }
  }
  out[to] = piece[1] === "P" && (to[1] === "8" || to[1] === "1") ? color + (promo || "q").toUpperCase() : piece;
  return out;
}

/**
 * Your planning board: only YOUR moves are applied; the opponent's pieces stay on their
 * starting squares (you can't know what they'll do).
 */
export function applyPlan(plan, color) {
  let pos = START;
  for (const u of plan) pos = applyMove(pos, u, color);
  return pos;
}
