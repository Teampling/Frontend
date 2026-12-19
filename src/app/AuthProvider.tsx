import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { apiErrorMessage, apiRequest, clearTabLogout, endSession, logoutKey, logoutPending, replaceSession, restoreSession, sessionTokens, subscribeSession } from '../api/client'
import { getMe } from '../api/members'
import type { Account } from '../api/members'

type LoginResponse = { access_token: string; refresh_token?: string }

type Auth = {
  member: Account | null
  accessToken: string | null
  loading: boolean
  logoutFailed: boolean
  error: string
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<Auth | null>(null)

export function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('AuthProvider is missing')
  return auth
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [member, setMember] = useState<Account | null>(null)
  const [accessToken, setAccessToken] = useState(() => sessionTokens()?.access_token ?? null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const generation = useRef(0)
  const intentionalLogout = useRef(false)
  const [logoutFailed, setLogoutFailed] = useState(logoutPending)

  async function refresh() {
    const request = ++generation.current
    if (!member) setLoading(true)
    setError('')
    try {
      const account = await getMe()
      if (request === generation.current && sessionTokens()) setMember(account)
    } catch (err) {
      if (request === generation.current) setError(apiErrorMessage(err))
      throw err
    } finally {
      if (request === generation.current) setLoading(false)
    }
  }

  useEffect(() => {
    const unsubscribe = subscribeSession(() => {
      const tokens = sessionTokens()
      setAccessToken(tokens?.access_token ?? null)
      if (!tokens) {
        generation.current++
        setMember(null)
        setLoading(false)
        setError(intentionalLogout.current ? '' : '로그인이 만료됐어요. 다시 로그인해 주세요.')
      }
    })
    async function restore() {
      try {
        // The access token lives in memory only, so a reload asks the server to read the HttpOnly cookie.
        if (!sessionTokens() && !(await restoreSession())) {
          setLoading(false)
          return
        }
        await refresh()
      } catch {
        setLoading(false)
      }
    }
    function syncLogout(event?: StorageEvent) {
      if (event && event.key !== logoutKey) return
      if (event?.newValue === null) clearTabLogout()
      intentionalLogout.current = true
      replaceSession(null)
      intentionalLogout.current = false
      setLogoutFailed(logoutPending())
    }
    window.addEventListener('storage', syncLogout)
    if (logoutPending()) syncLogout()
    else void restore()
    return () => {
      unsubscribe()
      window.removeEventListener('storage', syncLogout)
    }
  }, [])

  async function login(email: string, password: string) {
    // The server also sets the HttpOnly refresh cookie on this response.
    const tokens = await apiRequest<LoginResponse>('/members/login', {
      method: 'POST', body: new URLSearchParams({ username: email, password }),
    })
    if (!tokens?.access_token) throw new Error('Invalid login response')
    replaceSession({ access_token: tokens.access_token })
    await refresh()
  }

  async function logout() {
    if (intentionalLogout.current) return
    intentionalLogout.current = true
    try {
      const request = endSession()
      setLoading(true)
      await request
      setLogoutFailed(false)
    } catch {
      setLogoutFailed(true)
    } finally {
      intentionalLogout.current = false
      setLoading(false)
    }
  }

  return <AuthContext.Provider value={{ member, accessToken, loading, error, logoutFailed, login, logout, refresh }}>{children}</AuthContext.Provider>
}
