// Local development only: sign in as one of two simulated accounts to try Nuestro Libro by hand.
//
//   1. Start the API with the dev launcher:  python backend/scripts/dev_pareja.py   (it needs BOOKTRACKER_DEV_PAREJA=1)
//   2. Open http://127.0.0.1:5000/tertulia/pareja?devpareja=ana   in one window and ?devpareja=bea in another.
//
// The choice lives in sessionStorage (one account per tab). It only works on 127.0.0.1 / localhost and the server
// itself refuses these tokens unless it was started with the dev launcher, so on Render or Cloud Run it does nothing.
import { usePoetry } from '../../store/usePoetry'

const KEY = 'lectio-dev-pareja'
const LOCAL = ['127.0.0.1', 'localhost', '[::1]']

function install() {
  if (typeof window === 'undefined' || !LOCAL.includes(window.location.hostname)) return
  const asked = new URLSearchParams(window.location.search).get('devpareja')
  if (asked && /^[a-z]{2,12}$/.test(asked)) sessionStorage.setItem(KEY, asked)
  const who = sessionStorage.getItem(KEY)
  if (!who) return
  const token = `dev-${who}`
  const native = window.fetch.bind(window)
  window.fetch = (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url
    if (!url.startsWith('/api/')) return native(input, init)
    const headers = new Headers(init.headers || (typeof input !== 'string' ? input.headers : undefined))
    headers.set('Authorization', `Bearer ${token}`)
    return native(input, { ...init, headers })
  }
  usePoetry.setState({ auth: { status: 'signedIn', user: { id: token, email: `${who}@example.com` }, recovery: false } })
}

install()
export const devAccount = () => (typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(KEY))
