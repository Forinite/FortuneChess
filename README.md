# Stockfish Chess — Next.js

Stockfish 19 (WebAssembly) in a Web Worker, a dependency-free React chess board, online/LAN multiplayer, and a blind "Premove Chess" variant.

## Run
```bash
npm install
npm start          # fast: production build (built automatically the first time and whenever sources change)
npm run dev        # for editing code: hot reload (Turbopack, falls back to webpack) — warms up every page on start
```
Both open http://localhost:3737 and also start the multiplayer server on :3738 (`scripts/run.js`). The terminal prints **“Ready in …s”** when the pages can be opened, plus your LAN addresses. Requires Node 18.17+.
`NO_TURBO=1 npm run dev` forces webpack. `PORT` / `WS_PORT` change the ports.

### Why it starts fast now
- The home page used to import every game (and the chess board library, its drag-and-drop stack and chess.js), so the dev server compiled all of it before showing anything. It now only reads `variants/meta.js` and imports no game code. Each game is its own route (`app/play/<route>/page.js`) and only compiles when opened.
- `react-chessboard` (+ react-dnd) was replaced by `components/Board.js` (no dependencies, pointer-event drag, SVG pieces drawn for this project).
- `npm start` serves an optimized build; `npm run dev` uses Turbopack and requests every page once at startup so the first browser visit isn't a cold compile.
- The Stockfish engine is only loaded when it's needed (not in pass & play / multiplayer), and engine files are cached by the browser.

## Structure
- `app/` — `layout.js` (header, theme), `page.js` (home), `play/<route>/page.js` (one per game), `globals.css` (the whole design system: tokens, light/dark, board, layout)
- `variants/meta.js` — registry used by the home page; `variants/<id>/…` — the game components
- `components/Board.js` — the board (drag **or** click-to-move, hints, arrows, markers, promotion picker) · `Pieces.js` · `PlayerBar.js` · `MoveList.js` …
- `lib/` — `position.js` (FEN → map), `premoveGeometry.js`, `planBoard.js`, `notation.js` (SAN), `explainIllegal.js`, `themes.js`, `timeControl.js`
- `hooks/` — `useStockfish.js`, `useChessClock.js`, `useMultiplayer.js`, `usePref.js`
- `server/multiplayer.mjs` — WebSocket game server (authoritative, uses chess.js)

To add a variant: create `variants/<id>/<Name>.js` (a `"use client"` component), a route `app/play/<route>/page.js` that renders it, and an entry in `variants/meta.js`.

## Moving pieces (all variants)
Drag a piece, **or click it and then click a destination square**. Click the piece again (or elsewhere) to deselect; Esc cancels. Promotions show a picker over the board. **Move hints** (button under the board) toggles dots/rings on the selected piece's destinations; it's remembered. The board theme is remembered too.

## Notation
Everything uses standard algebraic notation: `e4`, `Nf3`, `exd5`, `Nbd2`, `O-O`, `e8=Q`, `Rxa7`. Move lists show `1. e4 e5`; Black's premoves are numbered `1… e5`. Engine lines are shown in SAN too. Premoves are written against your planning board (check/mate marks can't be known in advance, so they only appear on moves that were really played).

## Time controls (Normal Chess)
- Presets Bullet / Blitz / Rapid / Classical, **Custom** minutes + increment, or **Unlimited**.
- Clocks start once both sides have moved; Fischer increment after each move from then on.
- Flag fall loses, unless the opponent can't possibly mate (then it's a draw). Undo restores the clocks.
- Stockfish reads the real clock (`go wtime/btime/winc/binc`) and budgets its own time.

## Put it online (Vercel + a small game server)
Two parts, because Vercel only runs short-lived functions and the multiplayer server must stay running and keep games in memory:
1. **The website** (pages + Stockfish in the browser) → **Vercel**. Single-player and Premove-vs-engine pages work with nothing else.
2. **The game server** (`server/multiplayer.mjs`, the same file as for LAN) → any Node host that allows WebSockets: Render (free plan, `render.yaml` included), Railway, Fly.io, a VPS.

Steps:
1. Push this folder to GitHub. On Render: *New → Blueprint* → pick the repo (or *New → Web Service*: build `npm install --omit=dev --ignore-scripts`, start `node server/multiplayer.mjs`). Note the address it gives you, e.g. `https://chess-game-server.onrender.com` (open it: it says "ok").
2. On Vercel: *Add New → Project* → import the same repo (framework: Next.js, nothing else to set). Before deploying add the environment variable **`NEXT_PUBLIC_WS_URL` = `wss://chess-game-server.onrender.com`** (note `wss://`, not `https://`). It is read when the site is built, so after changing it press *Redeploy*.
3. Back on Render set **`ALLOWED_ORIGINS`** to your site address (e.g. `https://my-chess.vercel.app`; several separated by commas; `*` wildcards like `https://*.vercel.app` work but then **any** Vercel project could use your server). Without it anyone's page may connect.
4. Open `https://my-chess.vercel.app/play/multiplayer`; the invite link is the public address, so friends anywhere can join with it or the room code.

Things to know:
- Run **one** game-server instance: games live in its memory, so a restart/redeploy ends running games. Render's free plan sleeps after ~15 minutes without visitors; the first connection then takes up to a minute (the page shows "Connecting…" and keeps retrying).
- Server settings (environment variables): `ALLOWED_ORIGINS`, `MAX_CONN_PER_IP` (20), `MAX_ROOMS` (1000). It also drops clients that flood it with messages. Nothing is stored or logged; there are no accounts.
- Stockfish multi-threading needs the cross-origin isolation headers set in `next.config.js`; Vercel serves them. Keep any other embedded content same-origin.
- **Installable web app:** the site has a manifest and icon, so phones/Chrome/Edge offer *Install app* / *Add to Home screen*. It still needs a connection (no offline mode).

## Multiplayer (LAN)
- Lobby with room codes, an open-games list and invite links; resign, draw offers, rematch (colours swap), reconnects. Rooms live in memory.
- Each browser **tab** is its own player. Other devices open `http://<your-LAN-IP>:3737/play/multiplayer`; allow Node through the firewall for ports 3737 and 3738.
- Play vs Stockfish should be opened via `localhost` (the engine's multi-threading needs a secure context).

## Premove Chess
Both players get **60 s** (`PLAN_MS` in the server) to queue moves without seeing the other's pieces move. Then the game plays itself, one ply per second. An **illegal premove**, or **no premove left on your turn**, loses.
- Premoves must follow how the piece moves (`lib/premoveGeometry.js`). Blockers are ignored (the board will have changed) and you may "capture" your own piece — a recapture if the opponent takes there first.
- Whether a premove is really legal is decided when it is played, by the server.
- When the game ends the opponent's list is revealed. If it ended on an illegal premove, the board shows **what was tried**: a dashed red arrow, a ✕ on the target square, a faded piece where it would have landed, and a plain-language reason (blocked path, piece already captured, own piece still there, castling not possible, king in check…).

## Credits
Piece artwork, board and UI were drawn for this project. Stockfish 19 (GPL-3.0) is bundled in `public/engine/`.
