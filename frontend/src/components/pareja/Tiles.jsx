import { Link } from 'react-router'
import { SPACES } from '../../lib/pareja/copy'

const BASE = '/tertulia/pareja'

/** The five spaces as photographs on the table: each one a real link, framed, with its brass plate. */
export default function Tiles({ summary }) {
  const news = { carta: summary?.unreadLetters || 0, laboratorio: summary?.proposals || 0 }
  return (
    <nav className="tiles" aria-label="La mesa">
      {SPACES.map(({ key, to, label, photo, plate: [title, line] }, i) => (
        <Link
          key={key}
          to={to ? `${BASE}/${to}` : BASE}
          state={key === 'libro' ? { fromMesa: true } : undefined}
          className="tile"
          aria-label={news[key] > 0 ? `${label}, hay novedades` : label}
          aria-current={to ? undefined : 'page'}
        >
          <span className="tile-window">
            <img src={photo} alt="" width="900" height="900" loading={i < 3 ? 'eager' : 'lazy'} decoding="async" />
          </span>
          <span className="tile-plate" aria-hidden="true">
            <strong>{title}</strong>
            <small>{line}</small>
          </span>
          {news[key] > 0 && <span className="tile-news" aria-hidden="true" />}
        </Link>
      ))}
    </nav>
  )
}
