// Makes the site installable ("Add to Home screen" / "Install app"). Shown in standalone mode without browser bars.
export default function manifest() {
  return {
    name: "Stockfish Chess",
    short_name: "Chess",
    description: "Play Stockfish 19 in your browser, or a friend online.",
    start_url: "/",
    display: "standalone",
    background_color: "#f3efe5",
    theme_color: "#2563eb",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
