import { Chess } from "chess.js";

/** Engine principal variation (uci moves) -> standard notation with move numbers: "12. Nf3 Nc6 13. Bb5". */
export function pvToSan(fen, pv, max = 6) {
  const out = [];
  try {
    const c = new Chess(fen);
    for (const u of pv.slice(0, max)) {
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      out.push(m.san);
    }
  } catch {}
  const [, turn, , , , full] = fen.split(" ");
  let n = Number(full) || 1;
  let white = turn === "w";
  const parts = [];
  out.forEach((san, i) => {
    if (white) parts.push(`${n}.`);
    else if (i === 0) parts.push(`${n}...`);
    parts.push(san);
    if (!white) n++;
    white = !white;
  });
  return parts.join(" ");
}
