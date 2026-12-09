import Link from "next/link";
import Icon from "./Icon";

export default function PageHead({ title, blurb }) {
  return (
    <div className="pagehead">
      <Link href="/" className="back"><Icon name="back" size={16} /> All games</Link>
      <h1>{title}</h1>
      {blurb && <p className="muted">{blurb}</p>}
    </div>
  );
}
