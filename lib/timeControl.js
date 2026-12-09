/** Presets as [minutes, incrementSeconds]. */
export const TC_GROUPS = [
  { label: "Bullet", items: [[1, 0], [2, 1]] },
  { label: "Blitz", items: [[3, 0], [3, 2], [5, 0], [5, 3]] },
  { label: "Rapid", items: [[10, 0], [10, 5], [15, 10]] },
  { label: "Classical", items: [[30, 0], [60, 0]] },
];

/** Settings -> { min: minutes (0 = unlimited), inc: seconds per move }. */
export function resolveTc(s) {
  if (s.tcId === "none") return { min: 0, inc: 0 };
  if (s.tcId === "custom") {
    const m = parseFloat(s.cMin);
    const i = parseFloat(s.cInc);
    return {
      min: Math.min(180, Math.max(0.25, Number.isFinite(m) ? m : 1)),
      inc: Math.min(60, Math.max(0, Number.isFinite(i) ? i : 0)),
    };
  }
  const [min, inc] = s.tcId.split("+").map(Number);
  return { min, inc };
}

export function fmtClock(ms) {
  ms = Math.max(0, ms);
  const pad = (n) => String(n).padStart(2, "0");
  if (ms < 20000) return `0:${pad(Math.floor(ms / 1000))}.${Math.floor(ms / 100) % 10}`;
  const t = Math.ceil(ms / 1000);
  const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** Can `color` still deliver checkmate? (used to decide win vs draw on timeout) */
export function hasMatingMaterial(game, color) {
  let minors = 0;
  for (const row of game.board()) {
    for (const p of row) {
      if (!p || p.color !== color) continue;
      if (p.type === "p" || p.type === "r" || p.type === "q") return true;
      if (p.type === "n" || p.type === "b") minors++;
    }
  }
  return minors >= 2;
}

export const tcLabel = (tc) => (tc.min > 0 ? `${tc.min}+${tc.inc}` : "Unlimited");
