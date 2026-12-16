import { useEffect, useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { Spinner } from '../ui/Bits'
import { socialApi } from '../../lib/social'
import { useStore } from '../../store/useStore'

/** Follow / following / requested, for a person. `person.following` is none | active | pending. */
export function FollowPersonButton({ person, onChanged, size = 'md' }) {
  const toast = useStore((s) => s.toast)
  const [busy, setBusy] = useState(false)
  const state = person.following || 'none'
  const cls = size === 'sm' ? 'btn btn-sm' : 'btn'
  const toggle = async () => {
    setBusy(true)
    try {
      const r = state === 'none' ? await socialApi.follow(person.id) : await socialApi.unfollow(person.id)
      onChanged?.({ ...person, following: r.state })
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  if (person.relationship === 'self' || person.relationship === 'blocked') return null
  return (
    <button className={`${cls} ${state === 'none' ? 'btn-primary' : ''}`} onClick={toggle} disabled={busy} aria-pressed={state !== 'none'}>
      {busy ? <Spinner size={13} /> : state === 'active' ? <Check size={14} /> : <Plus size={14} />}
      {state === 'active' ? 'Siguiendo' : state === 'pending' ? 'Solicitud enviada' : 'Seguir'}
    </button>
  )
}

/** Follow a classic poet of the catalogue (by Wikidata id). */
export function FollowPoetButton({ qid, size = 'md' }) {
  const toast = useStore((s) => s.toast)
  const [following, setFollowing] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    socialApi
      .poetFollows()
      .then((list) => live && setFollowing(list.includes(qid)))
      .catch(() => live && setFollowing(false))
    return () => {
      live = false
    }
  }, [qid])
  const toggle = async () => {
    setBusy(true)
    try {
      if (following) await socialApi.unfollowPoet(qid)
      else await socialApi.followPoet(qid)
      setFollowing(!following)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  if (following === null) return null
  return (
    <button className={`${size === 'sm' ? 'btn btn-sm' : 'btn'} ${following ? '' : 'btn-primary'}`} onClick={toggle} disabled={busy} aria-pressed={following}>
      {busy ? <Spinner size={13} /> : following ? <Check size={14} /> : <Plus size={14} />}
      {following ? 'Siguiendo' : 'Seguir poeta'}
    </button>
  )
}
