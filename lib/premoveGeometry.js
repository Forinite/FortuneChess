// Which squares can a piece premove to? Pure piece geometry — NOT real legality.
//
// - Blocking pieces are ignored for knights/bishops/rooks/queens/kings (the board will have changed by the
//   time the move is played), so a rook can still premove "through" a piece.
// - Moving onto one of your OWN pieces is allowed: it is a recapture if the opponent takes there first.
// - Pawns move forward onto empty squares only as far as YOUR OWN pieces are concerned (an own piece
//   straight ahead can never get out of the way), and may go diagonally forward (a capture / en passant).
// - Castling is offered only if the king and that rook haven't been moved in your plan and your own pieces
//   don't stand between them.
// The server still validates every premove with chess.js when it is actually played.

const FILES = "abcdefgh";
const sq = (f, r) => (f < 0 || f > 7 || r < 1 || r > 8 ? null : FILES[f] + r);

const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

/**
 * @param pos   planning board: { e2: "wP", ... }
 * @param from  square of the piece
 * @param plan  your queued moves (uci strings), used to know whether king/rooks have moved
 */
export function premoveTargets(pos, from, plan = []) {
  const piece = pos[from];
  if (!piece) return [];
  const color = piece[0];
  const type = piece[1];
  const f = FILES.indexOf(from[0]);
  const r = Number(from[1]);
  const out = [];
  const add = (df, dr) => {
    const s = sq(f + df, r + dr);
    if (s) out.push(s);
  };
  const slide = (dirs) => {
    for (const [df, dr] of dirs) for (let k = 1; k < 8; k++) add(df * k, dr * k);
  };
  const own = (s) => pos[s]?.[0] === color;

  switch (type) {
    case "N":
      for (const [a, b] of KNIGHT) add(a, b);
      break;
    case "B":
      slide(BISHOP);
      break;
    case "R":
      slide(ROOK);
      break;
    case "Q":
      slide([...ROOK, ...BISHOP]);
      break;
    case "K": {
      for (const [a, b] of [...ROOK, ...BISHOP]) add(a, b);
      const home = color === "w" ? "1" : "8";
      const moved = new Set(plan.map((u) => u.slice(0, 2)));
      if (from === `e${home}` && !moved.has(from)) {
        for (const [rookFile, kingTo, between] of [["h", "g", "fg"], ["a", "c", "bcd"]]) {
          const rs = rookFile + home;
          if (pos[rs] === color + "R" && !moved.has(rs) && ![...between].some((x) => own(x + home))) {
            out.push(kingTo + home);
          }
        }
      }
      break;
    }
    case "P": {
      const dir = color === "w" ? 1 : -1;
      const startRank = color === "w" ? 2 : 7;
      const one = sq(f, r + dir);
      if (one && !own(one)) {
        out.push(one);
        const two = sq(f, r + 2 * dir);
        if (r === startRank && two && !own(two)) out.push(two);
      }
      add(-1, dir);
      add(1, dir);
      break;
    }
  }
  return out;
}
