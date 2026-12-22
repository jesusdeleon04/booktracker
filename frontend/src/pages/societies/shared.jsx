import { createContext, useContext, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowLeft, Shield } from 'lucide-react'
import { fetchImage } from '../../lib/societies/api'

export const SocietyContext = createContext(null)
export const useSociety = () => useContext(SocietyContext)

/** An image that lives behind the login: fetched with the session, shown from a local URL. */
export function AuthImg({ src, alt = '', ...rest }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let live = true
    let made = null
    setUrl(null)
    if (src) {
      fetchImage(src)
        .then((u) => {
          made = u
          if (live) setUrl(u)
          else URL.revokeObjectURL(u)
        })
        .catch(() => {})
    }
    return () => {
      live = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [src])
  return url ? <img src={url} alt={alt} {...rest} /> : null
}

export function Crest({ society, big = false }) {
  return (
    <span className={`soc-crest${big ? ' is-big' : ''}`} aria-hidden="true">
      {society?.emblem ? <AuthImg src={society.emblem} /> : <Shield size={big ? 30 : 16} />}
    </span>
  )
}

export function TopBar({ to, label, children }) {
  return (
    <header className="soc-top">
      <Link to={to} className="soc-link" aria-label={label}>
        <ArrowLeft size={16} /> <span>{label}</span>
      </Link>
      {children}
    </header>
  )
}


/** The verse a Guardian pinned by hand, exactly as they typed it. */
export function DayVerse({ verse }) {
  if (!verse) return null
  return (
    <blockquote className="soc-verse soc-verse-pin" aria-label="Verso del día">
      {verse.body}
      {verse.author && <small>{verse.author}</small>}
    </blockquote>
  )
}

/** The heading of a room of the cave: its name and one line, no numbering. */
export function Head({ title, children }) {
  return (
    <header className="soc-head">
      <h1 className="soc-title">{title}</h1>
      {children && <p>{children}</p>}
    </header>
  )
}

export const shortDate = (iso) => new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })
