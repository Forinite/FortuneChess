// Tiny board helpers (no chess.js needed): a position is a plain map { e4: "wP", ... }.
export const FILES = "abcdefgh";

export function fenToPos(fen) {
  const pos = {};
  fen.split(" ")[0].split("/").forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (ch >= "1" && ch <= "8") f += Number(ch);
      else pos[FILES[f++] + (8 - i)] = (ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase();
    }
  });
  return pos;
}

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
export const START = fenToPos(START_FEN);

export const PIECE_NAME = { P: "pawn", N: "knight", B: "bishop", R: "rook", Q: "queen", K: "king" };

/** Square of the king of `color`, or null. */
export function kingSquare(pos, color) {
  for (const sq in pos) if (pos[sq] === color + "K") return sq;
  return null;
}
