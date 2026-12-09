import Link from "next/link";
import Icon from "../components/Icon";
import { Piece } from "../components/Pieces";
import { VARIANTS } from "../variants/meta";

export default function Home() {
  return (
    <div className="page">
      <section className="hero">
        <p className="eyebrow">Stockfish 19 · runs in your browser</p>
        <h1>Chess, three ways.</h1>
        <p className="lede">
          Play the engine, a friend online, or a game where you have to commit to your moves before you see the board change.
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
        The engine runs inside your browser. Multiplayer games only talk to the small game server (yours: on this network, or the one this site is set up with).
      </p>
    </div>
  );
}
