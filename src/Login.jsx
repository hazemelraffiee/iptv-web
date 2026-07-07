import { useState } from 'react'
import * as api from './api.js'
import { setCreds, getLastUrl, getEnvCreds } from './creds.js'
import { navigate } from './router.js'
import Logo from './components/Logo.jsx'

// Credentials entry screen. Validates the provider URL + username/password by
// hitting the account endpoint THROUGH the proxy before storing anything. Only
// on a confirmed-active account do we persist creds to localStorage.
export default function Login() {
  // Prefill order: build-time env creds (VITE_XTREAM_*, for self-hosters) win,
  // else the provider URL remembered from a previous session (logout keeps the
  // URL but forgets username/password). Empty on a first-ever visit with no env.
  const env = getEnvCreds()
  const remembered = env.url || getLastUrl()
  // All three env creds present → the form is fully prefilled, so skip the
  // fields and focus the Connect button (the only thing left to do).
  const envComplete = !!(env.url && env.username && env.password)
  const [url, setUrl] = useState(remembered)
  const [username, setUsername] = useState(env.username)
  const [password, setPassword] = useState(env.password)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  // Accept "host:port" too — default to http:// (Xtream panels are HTTP-only).
  function normalizeUrl(raw) {
    let v = raw.trim().replace(/\/+$/, '')
    if (!v) return ''
    if (!/^https?:\/\//i.test(v)) v = 'http://' + v
    return v
  }

  async function onSubmit(e) {
    e.preventDefault()
    setError(null)

    const base = normalizeUrl(url)
    if (!base || !username.trim() || !password) {
      setError('Please fill in all fields.')
      return
    }
    try {
      new URL(base)
    } catch {
      setError('That provider URL doesn’t look valid.')
      return
    }

    const candidate = { url: base, username: username.trim(), password }
    setBusy(true)
    try {
      const data = await api.getAccount(candidate)
      const info = data && data.user_info
      // Xtream returns user_info.auth === 1 on success; 0 on bad credentials.
      if (!info || Number(info.auth) !== 1) {
        setError('Login failed — check your username and password.')
        return
      }
      if (info.status && info.status !== 'Active') {
        setError(`This account is "${info.status}", not Active.`)
        return
      }
      setCreds(candidate) // success → persist creds…
      navigate('/app') // …and route into the catalog
    } catch (err) {
      // fetch() rejects (TypeError) on network / mixed-content / CORS failures.
      // A non-2xx upstream (some panels 404/401 on bad creds) surfaces as
      // "API <status>" from api.js — read that as a credentials/URL problem.
      const httpMatch = /API (\d{3})/.exec(err.message || '')
      if (err instanceof TypeError) {
        setError(
          'Could not reach the provider. Check the URL, or the server may be down / unreachable from your network.',
        )
      } else if (httpMatch) {
        setError(
          `Login failed (HTTP ${httpMatch[1]}) — check your username, password, and provider URL.`,
        )
      } else {
        setError(`Login error: ${err.message}`)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={onSubmit}>
        <a
          href="/"
          className="login-brand"
          onClick={(e) => {
            e.preventDefault()
            navigate('/')
          }}
        >
          <Logo className="lg" />
        </a>
        <p className="login-sub muted">
          Enter your Xtream Codes provider details. They’re stored only in this
          browser.
        </p>

        <label className="login-field">
          <span>Provider URL</span>
          <input
            type="text"
            inputMode="url"
            autoComplete="off"
            placeholder="http://example.com:8080"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={busy}
            autoFocus={!remembered && !envComplete}
          />
        </label>

        <label className="login-field">
          <span>Username</span>
          <input
            type="text"
            autoComplete="username"
            placeholder="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={busy}
            autoFocus={!!remembered && !envComplete}
          />
        </label>

        <label className="login-field">
          <span>Password</span>
          <input
            type="password"
            autoComplete="current-password"
            placeholder="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
          />
        </label>

        {error && <div className="login-error">{error}</div>}

        <button
          className="login-submit"
          type="submit"
          disabled={busy}
          autoFocus={envComplete}
        >
          {busy ? 'Checking…' : 'Connect'}
        </button>
      </form>
    </div>
  )
}
