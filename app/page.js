import Link from "next/link";
import Icon from "../components/Icon";
import { Piece } from "../components/Pieces";
import { VARIANTS } from "../variants/meta";

export default function Home() {
  return (
    <div className="page">
      <section className="hero">
        <p className="eyebrow">Chess and its variants</p>
        <h1>Paper Chess</h1>
        <p className="lede">
          Play the engine, take a seat at the live board, or commit to your moves before you see the board change.
        </p>
      </section>

      <div className="tiles">
        {VARIANTS.map((v, i) => (
          <Link key={v.id} href={`/play/${v.route}`} className="tile">
            <span className="tile-top">
              <span className="tile-art"><Piece piece={v.piece} /></span>
              <span className="tile-num">0{i + 1}</span>
            </span>
            <h2>{v.name}</h2>
            <p>{v.blurb}</p>
            <span className="tags">{v.tags.map((t) => <i key={t}>{t}</i>)}</span>
            <span className="tile-go">Play <Icon name="arrow" size={16} /></span>
          </Link>
        ))}
      </div>

      <p className="foot muted small">
        Stockfish 19 runs inside your browser. Online games only talk to the Paper Chess game server.
      </p>
    </div>
  );
}
