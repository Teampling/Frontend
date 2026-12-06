import { useRef, useState } from 'react'
import { apiErrorMessage } from './client'

export function useApiAction() {
  const busy = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function run(action: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    setPending(true)
    setError('')
    try { await action() }
    catch (failure) { setError(apiErrorMessage(failure)) }
    finally {
      busy.current = false
      setPending(false)
    }
  }

  return { pending, error, run }
}
