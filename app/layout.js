import "./globals.css";

export const metadata = {
  title: "Stockfish Chess",
  description: "Play Stockfish 19 in your browser (WebAssembly).",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
