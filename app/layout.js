import Link from "next/link";
import "./globals.css";
import ThemeToggle from "../components/ThemeToggle";
import { Piece } from "../components/Pieces";

export const metadata = {
  title: "Paper Chess",
  description: "Chess and chess variants: play the engine, a friend online, or try Premove Chess.",
  applicationName: "Paper Chess",
  appleWebApp: { capable: true, title: "Paper Chess", statusBarStyle: "default" },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#161512" }, { media: "(prefers-color-scheme: light)", color: "#f3efe5" }],
};

// Runs before first paint so the page never flashes the wrong theme.
const themeScript = `(function(){try{var t=localStorage.getItem('theme');if(!t)t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t}catch(e){}})()`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <header className="topbar">
          <div className="topbar-in">
            <Link href="/" className="brand">
              <span className="brand-mark"><Piece piece="wN" /></span>
              <span>Paper Chess</span>
            </Link>
            <ThemeToggle />
          </div>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
