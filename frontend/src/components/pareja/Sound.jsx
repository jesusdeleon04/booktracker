import { useState } from 'react'
import { usePhoto } from './Pieces'
import { R } from '../../lib/pareja/reliquias'

/** 'track/ID' from a Spotify address or URI, or null. Nothing else is ever put in a frame. */
export function spotifyRef(value) {
  const m = /^(?:https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?|spotify:)(track|album|playlist|episode)[/:]([A-Za-z0-9]{10,40})(?:[?#].*)?$/.exec(value?.trim() || '')
  return m && `${m[1]}/${m[2]}`
}

/** The hybrid player: your own audio, and Spotify folded away until you ask for it. */
export default function Sound({ audioUrl, spotify }) {
  const src = usePhoto(audioUrl)
  const [shown, setShown] = useState(false)
  return (
    <>
      {src && <audio controls src={src} className="w-full" />}
      {spotify && <button type="button" className="btn min-h-11 w-fit" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? R.hideSpotify : R.showSpotify}</button>}
      {shown && <iframe title="Spotify" src={`https://open.spotify.com/embed/${spotify}`} className="h-[152px] w-full rounded-xl border-0" allow="encrypted-media" referrerPolicy="no-referrer" />}
    </>
  )
}
