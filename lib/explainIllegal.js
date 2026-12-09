import { PIECE_NAME } from "./position";
import { between } from "./notation";
import { premoveTargets } from "./premoveGeometry";

/**
 * Why was this premove illegal on the real board? `pos` is the position it was tried on,
 * `intended` is what the player meant to move (from their own plan), `color` who tried it.
 * Plain-language answer; wording stays neutral ("the knight on e4").
 */
export function explainIllegal({ pos, from, to, color, intended }) {
  const piece = pos[from];
  const name = (p) => PIECE_NAME[p[1]];

  if (!piece) {
    return intended
      ? `The ${name(intended)} that was meant to move from ${from} wasn't there any more — it had been captured, so there was nothing on ${from} to move.`
      : `There was no piece on ${from} to move.`;
  }
  if (piece[0] !== color) {
    return `The ${intended ? name(intended) : "piece"} that was meant to move from ${from} had been captured, and an enemy ${name(piece)} was standing on ${from} instead.`;
  }
  const type = piece[1];
  if (type === "K" && from[1] === to[1] && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
    return "Castling wasn't possible: the king or that rook had moved, a piece was in the way, or the king would have passed through or into check.";
  }
  if (!premoveTargets(pos, from, []).includes(to) && !(type === "P" && from[0] === to[0])) {
    return `A ${name(piece)} can't move from ${from} to ${to}.`;
  }
  if (pos[to] && pos[to][0] === color) {
    return `The ${name(pos[to])} on ${to} was still there — a premove onto your own piece only works if the opponent has captured it first.`;
  }
  if (type === "P") {
    if (from[0] === to[0]) {
      if (pos[to]) return `A pawn can't capture straight ahead: ${to} was occupied by a ${name(pos[to])}.`;
      const mid = between(from, to) || [];
      const blocker = mid.find((s) => pos[s]);
      if (blocker) return `The pawn was blocked by the ${name(pos[blocker])} on ${blocker}.`;
    } else if (!pos[to]) {
      return `A pawn can only move diagonally to capture, and ${to} was empty.`;
    }
  }
  if (type === "B" || type === "R" || type === "Q") {
    const blocker = (between(from, to) || []).find((s) => pos[s]);
    if (blocker) return `The path from ${from} to ${to} was blocked by the ${name(pos[blocker])} on ${blocker}.`;
  }
  return "That move wasn't legal in this position — most likely it would have left (or put) the king in check.";
}
