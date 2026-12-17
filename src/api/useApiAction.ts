import { useRef, useState } from 'react'
import { apiErrorMessage } from './client'

export function useApiAction() {
  const busy = useRef(false)
  const lastAction = useRef<(() => Promise<void>) | undefined>(undefined)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function run(action: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    lastAction.current = action
    setPending(true)
    setError('')
    try { await action() }
    catch (failure) { setError(apiErrorMessage(failure)) }
    finally {
      busy.current = false
      setPending(false)
    }
  }

  // Re-run the exact action that failed, so a retry button next to the error
  // repeats that write instead of merely reloading the screen.
  function retry() {
    if (lastAction.current) void run(lastAction.current)
  }

  return { pending, error, run, retry, clearError: () => setError('') }
}
