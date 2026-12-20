/** Turns a useStockfish() worker into `scoreMoves(fen, ucis) => { uci: centipawns }` (side to move's view). */
export function makeSfScorer(sf, movetime = 300) {
  return (fen, ucis) =>
    new Promise((resolve) => {
      const best = {};
      sf.request({
        fen, skill: 20, multipv: ucis.length, searchmoves: ucis, movetime,
        onInfo: (i) => {
          const v = i.mate != null ? Math.sign(i.mate) * (30000 - Math.abs(i.mate) * 100) : i.cp;
          if (i.pv[0] && v != null) best[i.pv[0]] = v;
        },
        onDone: () => resolve(best),
      });
    });
}
