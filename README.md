# Paper Chess

Stockfish 19 (WebAssembly) in a Web Worker, a dependency-free React chess board, a shared live board with spectators, a blind "Premove Chess" variant and "Trap Door Chess" (the board shrinks).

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
- `lib/` — `trapdoorRules.mjs` (Trap Door Chess engine, 8×8 that shrinks), `premoveRules.mjs` (Premove engine for any board size, used by server and browser), `position.js` (FEN → map), `premoveGeometry.js`, `planBoard.js`, `notation.js` (SAN), `explainIllegal.js`, `themes.js`, `timeControl.js`
- `hooks/` — `useStockfish.js`, `useChessClock.js`, `useMultiplayer.js`, `usePref.js`
- `server/multiplayer.mjs` — WebSocket game server (authoritative) · `server/table.mjs` — the shared board (uses chess.js)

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
3. Back on Render set **`ALLOWED_ORIGINS`** to your site address (e.g. `https://paperchess.vercel.app`; several separated by commas; `*` wildcards like `https://*.vercel.app` work but then **any** Vercel project could use your server). Without it anyone's page may connect.
4. Open `https://paperchess.vercel.app/play/multiplayer`; anyone who opens it can watch, chat, or take a free seat.

Things to know:
- Run **one** game-server instance: games live in its memory, so a restart/redeploy ends running games. Render's free plan sleeps after ~15 minutes without visitors; the first connection then takes up to a minute (the page shows "Connecting…" and keeps retrying).
- Server settings (environment variables): `ALLOWED_ORIGINS`, `MAX_CONN_PER_IP` (20), `MAX_ROOMS` (1000). It also drops clients that flood it with messages. Nothing is stored or logged; there are no accounts.
- Stockfish multi-threading needs the cross-origin isolation headers set in `next.config.js`; Vercel serves them. Keep any other embedded content same-origin.
- **Installable web app:** the site has a manifest and icon, so phones/Chrome/Edge offer *Install app* / *Add to Home screen*. It still needs a connection (no offline mode).

## Multiplayer: the shared board (`server/table.mjs`)
- One table for the whole site: two seats, everyone else is a spectator. Blitz only (3+0, 3+2, 5+0, 5+3; default 5+0). The first player to sit picks the time control.
- Spectator chat is never sent to seated players. There are no accounts, so a player could still read it from a second device or tab.
- First move within 30 s or the seat is freed. Disconnected mid-game for 60 s = forfeit. After a game the players have 30 s to agree a rematch, then both seats open.
- Each browser **tab** is its own visitor. On a LAN, others open `http://<your-LAN-IP>:3737/play/multiplayer`; allow ports 3737 and 3738 through the firewall.

## Premove Chess
Private rooms with a code or invite link. Before creating one the host chooses:
- **Rules:** *Checkmate* (standard) or *King capture* (no checks or draws; take the king to win).
- **Board:** 8×8, 15×15, or any width and height from 8 to 15. The normal setup sits in a centred 8×8 block (with an odd size the spare row/column is on Black's side / the h-side), sliding pieces cross the whole board, and pawns promote on the far edge.

Both players get **60 s** (`PLAN_MS` in the server) to queue moves without seeing the other's pieces move. Then the game plays itself, one ply per second. An **illegal premove**, or **no premove left on your turn**, loses.
- Premoves must follow how the piece moves (`lib/premoveGeometry.js`). Blockers are ignored (the board will have changed) and you may "capture" your own piece — a recapture if the opponent takes there first.
- Whether a premove is really legal is decided when it is played, by the server.
- When the game ends the opponent's list is revealed. If it ended on an illegal premove, the board shows **what was tried**: a dashed red arrow, a ✕ on the target square, a faded piece where it would have landed, and a plain-language reason (blocked path, piece already captured, own piece still there, castling not possible, king in check…).

## Trap Door Chess
Normal chess against Stockfish (or pass & play on one screen), except that every **N moves** (default 12, changeable in *Settings & rules*) the outer ring of the board falls away and every piece on it is out of the game.
- A "move" is a turn by each side; the rim falls right after Black's last move of the block (24 plies by default). The ring falls at most twice more after the first: 8×8 → 6×6 → 4×4, then the board stays.
- The edge that is about to fall is striped orange for the last two moves, and the side panel lists the pieces standing on it.
- A **king on the rim** falls too and that side loses (both kings: draw). If the fall removes a blocker and leaves the king of the side that just moved in check, that side loses.
- Pawns that end up on their new far edge become queens. Castling is only possible before the first fall (the rooks start on the rim).
- Everything else is standard (check, mate, stalemate, en passant, promotion, 50-move rule, repetition).
- Code: `lib/trapdoorRules.mjs` (rules), `variants/trapdoor/TrapDoorChess.js` (page), `Board.js` got `holes` and `falling` props.

## Playing Stockfish in the variants
Stockfish only understands normal 8×8 chess, so both variants pair it with extra logic (`lib/trapdoorAI.mjs`, `lib/premoveAI.mjs`; shared helpers in `lib/engineEval.mjs`, `lib/fen.mjs`, `lib/sfScore.js`). Everything runs in the browser.
- **Trap Door Chess.** Candidates are the legal Trap Door moves only (`searchmoves`). A *fall planner* estimates how much material each side will lose at the next fall, given how many moves it has left to get its rim pieces to safety (the king first, with spare moves). While the board is whole and the fall is more than a few plies away, Stockfish scores every legal move (MultiPV) and the fall planner adjusts those scores. On a shrunken board, and just before a fall, a built-in alpha-beta search that plays by the real rules (including the fall) decides instead, because Stockfish can't see the holes. Strength 1–20 adds noise and search depth.
- **Premove Chess.** The engine writes its whole list blind: it replays the game against ~26 imagined opponents (sensible, sloppy, random) and only adds moves that are legal in *every* imagined game, avoiding king walks, captures and anything left hanging. On 8×8 checkmate games Stockfish scores those robust candidates. Other sizes and king-capture use the built-in evaluation. The plan is written in a few seconds; use *I'm ready — start now* to skip the rest of the minute.
- Limits: the engine's premoves can still turn out illegal against an unusual opponent (that is the game), and on shrunken boards it is a modest search, not Stockfish.

## Credits
Piece artwork, board and UI were drawn for this project. Stockfish 19 (GPL-3.0) is bundled in `public/engine/`.
