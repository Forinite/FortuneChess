// Piece set drawn for this project (45×45 grid). Colours come from CSS variables, see globals.css.
// No "use client": usable from server and client components alike.

const base = <rect x="11" y="34.6" width="23" height="4.6" rx="1.8" />;

const SHAPES = {
  P: (
    <>
      <circle cx="22.5" cy="12.5" r="5.4" />
      <rect x="17.2" y="17.6" width="10.6" height="3.4" rx="1.7" />
      <path d="M19.4 21 C19.2 26.5 16.4 30.2 13.6 35 H31.4 C28.6 30.2 25.8 26.5 25.6 21 Z" />
      {base}
    </>
  ),
  R: (
    <>
      <path d="M12.8 7.5 H18.2 V11.6 H20.6 V7.5 H24.4 V11.6 H26.8 V7.5 H32.2 V15.4 L29.6 18 H15.4 L12.8 15.4 Z" />
      <path d="M16 18 H29 L30.2 31.6 H14.8 Z" />
      <rect x="11" y="31.4" width="23" height="7.8" rx="1.8" />
    </>
  ),
  B: (
    <>
      <circle cx="22.5" cy="6.4" r="2.5" />
      <path d="M22.5 8.4 C27.4 11.2 30.2 15.2 30 19 C29.9 21.8 26.8 23.4 22.5 23.4 C18.2 23.4 15.1 21.8 15 19 C14.8 15.2 17.6 11.2 22.5 8.4 Z" />
      <rect x="16.6" y="22.6" width="11.8" height="3.4" rx="1.7" />
      <path d="M19.2 26 C19.6 29.4 17.4 32.2 14.2 35 H30.8 C27.6 32.2 25.4 29.4 25.8 26 Z" />
      {base}
    </>
  ),
  Q: (
    <>
      <path d="M12.6 31 L8.4 14 L14 20.8 L15.6 10.6 L19.6 20 L22.5 8.6 L25.4 20 L29.4 10.6 L31 20.8 L36.6 14 L32.4 31 Z" />
      <circle cx="8.4" cy="12.4" r="2.3" /><circle cx="15.6" cy="8.8" r="2.3" /><circle cx="22.5" cy="6.6" r="2.3" />
      <circle cx="29.4" cy="8.8" r="2.3" /><circle cx="36.6" cy="12.4" r="2.3" />
      <rect x="12" y="30.4" width="21" height="4" rx="1.6" />
      {base}
    </>
  ),
  K: (
    <>
      <path d="M20.6 3.6 H24.4 V6.4 H27.2 V10 H24.4 V12.4 H20.6 V10 H17.8 V6.4 H20.6 Z" />
      <path d="M22.5 12.2 C14.6 12 10.6 18.6 12.4 24.6 C13 26.8 14.2 28.6 15.8 30.4 H29.2 C30.8 28.6 32 26.8 32.6 24.6 C34.4 18.6 30.4 12 22.5 12.2 Z" />
      <rect x="13.4" y="29.6" width="18.2" height="3.8" rx="1.9" />
      <path d="M16.2 33.4 L14.6 35 H30.4 L28.8 33.4 Z" />
      {base}
    </>
  ),
  N: (
    <>
      <path d="M13 35 C12.6 28.6 15.6 24.6 18.8 21.6 C16.8 21.8 15.2 23.2 13.2 25 C11.6 26.4 9.4 26.2 9.2 23.8 C9.1 22.2 10.4 20.8 11.4 19.6 C13.2 17.4 14.4 14.8 17.2 12.4 L16.8 7 L21.4 9.6 C27.6 9.8 33.4 15.4 33.4 24.6 C33.4 28.6 32.4 32 32 35 Z" />
      {base}
    </>
  ),
};

const DETAILS = {
  B: <path d="M20.2 15.8 L25.2 11.2" />,
  N: (
    <>
      <circle cx="19.2" cy="14.8" r="1.25" />
      <path d="M12 22.4 q1.4 .2 2.4 -.6" />
    </>
  ),
  R: <path d="M15.6 18 H29.4" />,
};

/** `piece` like "wN" / "bQ". */
export function Piece({ piece, className = "" }) {
  const [color, type] = piece;
  return (
    <svg className={`pc pc-${color} ${className}`} viewBox="0 0 45 45" aria-hidden="true" focusable="false">
      <g className="shape">{SHAPES[type]}</g>
      {DETAILS[type] && <g className="detail">{DETAILS[type]}</g>}
    </svg>
  );
}
