import Link from "next/link";
import { VARIANTS } from "../variants";

export default function Home() {
  return (
    <div className="wrap">
      <h1>♞ Stockfish Chess</h1>
      <p className="small">Choose a variant to play.</p>
      <div className="cards">
        {VARIANTS.map((v) => (
          <Link key={v.id} href={`/play/${v.id}`} className="card">
            <span className="icon">{v.icon}</span>
            <strong>{v.name}</strong>
            <span className="small">{v.description}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
