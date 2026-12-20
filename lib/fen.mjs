// FEN for positions that fit on the standard 8×8 board (used to talk to Stockfish).
export const FILES8 = "abcdefgh";

export function posToFen(pos, { turn = "w", castle, ep = null, half = 0, full = 1 }) {
  const rows = [];
  for (let r = 8; r >= 1; r--) {
    let row = "", empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = pos[FILES8[f] + r];
      if (!p) { empty++; continue; }
      if (empty) { row += empty; empty = 0; }
      row += p[0] === "w" ? p[1] : p[1].toLowerCase();
    }
    rows.push(row + (empty || ""));
  }
  const c = castle || { w: { k: false, q: false }, b: { k: false, q: false } };
  const rights = `${c.w.k ? "K" : ""}${c.w.q ? "Q" : ""}${c.b.k ? "k" : ""}${c.b.q ? "q" : ""}` || "-";
  return `${rows.join("/")} ${turn} ${rights} ${ep || "-"} ${half} ${full}`;
}
