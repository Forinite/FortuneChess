"use client";

const GLYPHS = {
  w: { q: "♕", r: "♖", b: "♗", n: "♘" },
  b: { q: "♛", r: "♜", b: "♝", n: "♞" },
};
const NAMES = { q: "Queen", r: "Rook", b: "Bishop", n: "Knight" };

/** Overlay shown on top of the board when a click-to-move pawn move needs a promotion choice. */
export default function PromotionPicker({ color, onPick, onCancel }) {
  return (
    <div className="promo-overlay" onClick={onCancel}>
      <div className="promo-box" onClick={(e) => e.stopPropagation()}>
        {["q", "r", "b", "n"].map((p) => (
          <button key={p} className="promo-btn" title={NAMES[p]} onClick={() => onPick(p)}>
            {GLYPHS[color][p]}
          </button>
        ))}
      </div>
    </div>
  );
}
