// Makes the site installable ("Add to Home screen" / "Install app"). Shown in standalone mode without browser bars.
export default function manifest() {
  return {
    name: "Paper Chess",
    short_name: "Paper Chess",
    description: "Chess and chess variants: play the engine or a friend online.",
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
