"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FILES } from "../lib/position";
import { Piece } from "./Pieces";

/**
 * Dependency-free chess board.
 *
 *  position      { e4: "wP", … }
 *  orientation   "white" | "black" (which side is at the bottom)
 *  interactive   false -> display only
 *  canSelect     (square) => may the piece on this square be picked up right now?
 *  getTargets    (square) => squares it can go to
 *  isPromotion   (from, to) => needs a promotion choice?
 *  onMove        (from, to, promo?) => boolean (accepted?)
 *  showHints     draw dots / rings on the target squares of the selected piece
 *  resetKey      changes -> clears selection
 *  promoColor    "w" | "b", colour of the promotion choices
 *  highlights    { e4: "last" | "plan" | "bad" | "check" }
 *  arrows        [{ from, to, tone: "hint" | "plan" | "bad", dashed? }]
 *  marks         [{ square, tone: "bad" }]   small ✕ badge in the square's corner
 *  ghosts        [{ square, piece, tone? }]  faded pieces (what a player *meant* to play)
 *
 * Move input: drag a piece, or click it and then click a destination square.
 */
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
const xy = (sq, flipped) => {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]);
  return flipped ? { x: 7 - f, y: r - 1 } : { x: f, y: 8 - r };
};
const squareAt = (x, y, flipped) => FILES[flipped ? 7 - x : x] + (flipped ? y + 1 : 8 - y);
const cell = (sq, flipped) => {
  const { x, y } = xy(sq, flipped);
  return { left: `${x * 12.5}%`, top: `${y * 12.5}%` };
};
const DARK_SQUARES = (() => {
  let d = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2 === 1) d += `M${x} ${y}h1v1h-1z`;
  return d;
})();
const ORDER = [];
for (let r = 8; r >= 1; r--) for (const f of FILES) ORDER.push(f + r);
const signature = (pos) => ORDER.map((s) => pos[s] || "-").join("");

/** Which pieces moved? -> { toSquare: fromSquare }, so they can slide instead of jumping. */
function slideMap(prev, now) {
  const gone = [];
  for (const s of ORDER) if (prev[s] && prev[s] !== now[s]) gone.push(s);
  if (gone.length > 3) return {}; // big jump (new game, several undos): no animation
  const out = {};
  for (const s of ORDER) {
    if (!now[s] || prev[s] === now[s]) continue;
    const i = gone.findIndex((g) => prev[g] === now[s]);
    if (i >= 0) out[s] = gone.splice(i, 1)[0];
  }
  return out;
}

function Arrow({ a, flipped }) {
  const p = xy(a.from, flipped), q = xy(a.to, flipped);
  const x1 = p.x + 0.5, y1 = p.y + 0.5, x2 = q.x + 0.5, y2 = q.y + 0.5;
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const head = 0.34, halfW = 0.19, start = 0.2;
  const bx = x2 - ux * head, by = y2 - uy * head;
  return (
    <g className={`arrow ${a.tone || "hint"}`}>
      <line x1={x1 + ux * start} y1={y1 + uy * start} x2={bx} y2={by} strokeWidth="0.15" strokeLinecap="round"
        strokeDasharray={a.dashed ? "0.28 0.2" : undefined} />
      <polygon points={`${x2},${y2} ${bx - uy * halfW},${by + ux * halfW} ${bx + uy * halfW},${by - ux * halfW}`} />
    </g>
  );
}

export default function Board({
  position,
  orientation = "white",
  interactive = true,
  canSelect = () => false,
  getTargets = () => [],
  isPromotion = () => false,
  onMove = () => false,
  showHints = true,
  resetKey = "",
  promoColor = "w",
  highlights = {},
  arrows = [],
  marks = [],
  ghosts = [],
  className = "",
}) {
  const flipped = orientation === "black";
  const boardRef = useRef(null);
  const floatRef = useRef(null);
  const down = useRef(null);
  const pointer = useRef({ x: 0, y: 0 });
  const dropped = useRef(null);
  const [selected, setSelected] = useState(null);
  const [drag, setDrag] = useState(null); // { sq, piece }
  const [promo, setPromo] = useState(null); // { from, to }
  const [hover, setHover] = useState(null);

  // Remember what moved so pieces slide to their new squares (kept until the position changes again)
  const anim = useRef({ sig: signature(position), prev: position, slides: {} });
  const sig = signature(position);
  if (sig !== anim.current.sig) {
    const slides = slideMap(anim.current.prev, position);
    if (dropped.current) delete slides[dropped.current];
    dropped.current = null;
    anim.current = { sig, prev: position, slides };
  }
  const slides = anim.current.slides;

  useEffect(() => {
    setSelected(null);
    setPromo(null);
    setDrag(null);
    down.current = null;
  }, [resetKey]);

  useEffect(() => {
    if (!selected && !promo) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setSelected(null);
        setPromo(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, promo]);

  const active = interactive && selected && canSelect(selected) ? selected : null;
  const targets = active ? getTargets(active) : [];

  const locate = (e) => {
    const r = boardRef.current.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * 8);
    const y = Math.floor(((e.clientY - r.top) / r.height) * 8);
    const inside = x >= 0 && x < 8 && y >= 0 && y < 8;
    return { sq: inside ? squareAt(x, y, flipped) : null, rect: r };
  };

  const placeFloat = () => {
    const el = floatRef.current;
    if (!el) return;
    const r = boardRef.current.getBoundingClientRect();
    const size = r.width / 8;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.transform = `translate(${pointer.current.x - r.left - size / 2}px, ${pointer.current.y - r.top - size / 2}px)`;
  };
  useIsoLayoutEffect(placeFloat, [drag]);

  const attempt = (from, to, wasDragged) => {
    if (isPromotion(from, to)) {
      setPromo({ from, to });
      return;
    }
    dropped.current = wasDragged ? to : null;
    onMove(from, to);
    setSelected(null);
  };

  const onPointerDown = (e) => {
    if (!interactive || e.button > 0 || promo) return;
    const { sq } = locate(e);
    if (!sq) return;
    const selectable = !!position[sq] && canSelect(sq);
    const isTarget = !!active && targets.includes(sq);
    down.current = { id: e.pointerId, sq, x: e.clientX, y: e.clientY, selectable, wasSelected: active === sq, dragging: false };
    pointer.current = { x: e.clientX, y: e.clientY };
    if (selectable && !isTarget) setSelected(sq);
    try { boardRef.current.setPointerCapture(e.pointerId); } catch {}
  };

  const onPointerMove = (e) => {
    pointer.current = { x: e.clientX, y: e.clientY };
    const d = down.current;
    if (!d) {
      if (interactive && e.pointerType === "mouse") {
        const { sq } = locate(e);
        const hot = !!sq && ((!!position[sq] && canSelect(sq)) || (!!active && targets.includes(sq)));
        setHover(hot ? sq : null);
      }
      return;
    }
    if (d.id !== e.pointerId) return;
    if (!d.dragging) {
      if (!d.selectable || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
      d.dragging = true;
      setSelected(d.sq);
      setDrag({ sq: d.sq, piece: position[d.sq] });
      return;
    }
    placeFloat();
  };

  const onPointerUp = (e) => {
    const d = down.current;
    if (!d || d.id !== e.pointerId) return;
    down.current = null;
    try { boardRef.current.releasePointerCapture(e.pointerId); } catch {}
    const { sq } = locate(e);
    if (d.dragging) {
      setDrag(null);
      if (sq && sq !== d.sq && getTargets(d.sq).includes(sq)) attempt(d.sq, sq, true);
      else setSelected(null);
      return;
    }
    // a click
    const to = sq ?? d.sq;
    if (active && targets.includes(to)) return attempt(active, to, false);
    if (to === active) {
      if (d.wasSelected) setSelected(null);
      return;
    }
    setSelected(position[to] && canSelect(to) ? to : null);
  };

  const onPointerCancel = () => {
    down.current = null;
    setDrag(null);
  };

  const chosen = (p) => {
    const { from, to } = promo;
    setPromo(null);
    setSelected(null);
    onMove(from, to, p);
  };

  const squares = Object.keys(position);
  return (
    <div
      ref={boardRef}
      className={`board${interactive ? " interactive" : ""}${hover ? " hot" : ""}${className ? ` ${className}` : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={() => setHover(null)}
      role="img"
      aria-label="Chess board"
    >
      <svg className="squares" viewBox="0 0 8 8" preserveAspectRatio="none" shapeRendering="crispEdges" aria-hidden="true">
        <rect width="8" height="8" />
        <path d={DARK_SQUARES} />
      </svg>

      {/* coordinates */}
      {Array.from({ length: 8 }, (_, i) => (
        <span key={`f${i}`} className={`coord file ${(i + 7) % 2 === 0 ? "on-light" : "on-dark"}`} style={{ left: `${i * 12.5}%` }}>
          {FILES[flipped ? 7 - i : i]}
        </span>
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <span key={`r${i}`} className={`coord rank ${i % 2 === 0 ? "on-light" : "on-dark"}`} style={{ top: `${i * 12.5}%` }}>
          {flipped ? i + 1 : 8 - i}
        </span>
      ))}

      {Object.entries(highlights).map(([sq, kind]) => (
        <div key={`h${sq}`} className={`cell hl ${kind}`} style={cell(sq, flipped)} />
      ))}
      {active && <div className="cell hl selected" style={cell(active, flipped)} />}
      {active && showHints && targets.map((t) => (
        <div key={`t${t}`} className={`cell hint${position[t] ? " cap" : ""}`} style={cell(t, flipped)}><i /></div>
      ))}

      {squares.map((sq) => {
        const from = slides[sq];
        const style = cell(sq, flipped);
        if (from) {
          const a = xy(from, flipped), b = xy(sq, flipped);
          style["--dx"] = a.x - b.x;
          style["--dy"] = a.y - b.y;
        }
        return (
          <div key={sq} className={`cell piece${from ? " slide" : ""}${drag?.sq === sq ? " lifted" : ""}`} style={style}>
            <Piece piece={position[sq]} />
          </div>
        );
      })}

      {ghosts.map((g) => (
        <div key={`g${g.square}${g.piece}`} className={`cell ghost ${g.tone || ""}`} style={cell(g.square, flipped)}>
          <Piece piece={g.piece} />
        </div>
      ))}

      <svg className="arrows" viewBox="0 0 8 8" aria-hidden="true">
        {arrows.map((a, i) => <Arrow key={i} a={a} flipped={flipped} />)}
      </svg>

      {marks.map((m) => (
        <div key={`m${m.square}`} className={`cell mark ${m.tone || "bad"}`} style={cell(m.square, flipped)}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" /><path d="M6.5 6.5l7 7M13.5 6.5l-7 7" /></svg>
        </div>
      ))}

      {drag && (
        <div ref={floatRef} className="float">
          <Piece piece={drag.piece} />
        </div>
      )}

      {promo && (
        <div className="promo" onPointerDown={(e) => { e.stopPropagation(); setPromo(null); setSelected(null); }}>
          <div className="promo-box" onPointerDown={(e) => e.stopPropagation()}>
            {["q", "r", "b", "n"].map((p) => (
              <button key={p} type="button" className="promo-pick" onClick={() => chosen(p)} aria-label={`Promote to ${p}`}>
                <Piece piece={promoColor + p.toUpperCase()} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
