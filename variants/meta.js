// Variant registry (metadata only — it must NOT import the game components, or the home page would
// compile every game and the whole chess stack just to show three cards).
//
// To add a variant:
//  1. create variants/<id>/<Component>.js (a client component)
//  2. create app/play/<route>/page.js that renders it
//  3. add an entry below
export const VARIANTS = [
  {
    id: "normal",
    route: "normal",
    name: "Normal Chess",
    piece: "wN",
    blurb: "Classic chess against Stockfish 19, or pass & play on one screen. Optional clocks, adjustable strength, hints.",
    tags: ["vs engine", "pass & play", "clocks"],
  },
  {
    id: "multiplayer",
    route: "multiplayer",
    name: "Multiplayer",
    piece: "wK",
    blurb: "Play a friend over the internet or your local network. Room codes and invite links.",
    tags: ["online", "2 players", "clocks"],
  },
  {
    id: "premove",
    route: "premovechess",
    name: "Premove Chess",
    piece: "wR",
    blurb: "One minute to queue moves blind, then the game plays itself. An illegal premove — or running out — loses.",
    tags: ["online", "2 players", "blind"],
  },
];
