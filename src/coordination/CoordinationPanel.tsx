import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { apiErrorMessage, isProjectAccessDenied } from '../api/client'
import type { ReactNode } from 'react'
import { observeVisibleRefresh } from '../submission/freshness'
import { coordinationApi } from './api'
import type { Save, Snapshot } from './api'
import './coordination.css'

type Props = {
  projectId: string; reload: () => Promise<void>; focusId?: string
  children: (props: { data: Snapshot; save: Save; saving: boolean }) => ReactNode
}

export function CoordinationPanel(props: Props) {
  return <Panel key={props.projectId} {...props} />
}

function Panel({ projectId, reload: onReload, focusId, children }: Props) {
  const reloadRef = useRef(onReload)
  useLayoutEffect(() => { reloadRef.current = onReload }, [onReload])
  const reload = useCallback(() => reloadRef.current(), [])
  const focused = useRef<string | undefined>(undefined)
  const [data, setData] = useState<Snapshot>()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)
  const busy = useRef(false)
  const lifetime = useRef<AbortController | null>(null)
  const reading = useRef<AbortController | null>(null)


  const handleReadError = useCallback(async (reason: unknown, fallback = apiErrorMessage(reason)) => {
    if (isProjectAccessDenied(reason)) {
      setData(undefined)
      setNotice('')
      setError(apiErrorMessage(reason))
      await reload().catch(() => {})
      return
    }
    setError(previous => previous || fallback)
  }, [reload])

  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    function read() {
      if (busy.current) return
      reading.current?.abort()
      const request = reading.current = new AbortController()
      void coordinationApi(projectId, '', 'GET', undefined, request.signal).then(next => {
        if (!request.signal.aborted) setData(next)
      }, reason => {
        if (!request.signal.aborted) return handleReadError(reason)
      }).finally(() => { if (!request.signal.aborted) setLoading(false) })
    }
    read()
    const stop = observeVisibleRefresh(read)
    return () => { controller.abort(); reading.current?.abort(); stop() }
  }, [projectId, refresh, handleReadError])

  useEffect(() => {
    if (!data || !focusId || focused.current === focusId) return
    const row = document.getElementById(`coordination-${focusId}`)
    if (row) {
      focused.current = focusId
      row.focus()
    }
  }, [data, focusId])

  const save: Save = async (path, method, input, refreshWork, successMessage) => {
    const signal = lifetime.current?.signal
    if (busy.current || loading || !signal || signal.aborted) return false
    busy.current = true
    reading.current?.abort()
    setSaving(true)
    setError('')
    setNotice('')
    let saved = false
    try {
      await coordinationApi(projectId, path, method, input, signal)
      saved = true
      window.dispatchEvent(new Event('teampling:activity'))
      if (refreshWork) await reload()
      if (!signal?.aborted) setNotice(successMessage ?? '변경 사항을 저장했어요.')
    } catch (reason) {
      if (!signal?.aborted) setError(saved ? '저장했지만 프로젝트 화면을 갱신하지 못했어요.' : apiErrorMessage(reason))
    }
    if (!signal.aborted) {
      try {
        const next = await coordinationApi(projectId, '', 'GET', undefined, signal)
        if (!signal?.aborted) setData(next)
      } catch (reason) {
        if (!signal?.aborted) await handleReadError(reason, '최신 상태를 불러오지 못했어요. 새로고침해 주세요.')
      }
    }
    busy.current = false
    if (!signal?.aborted) setSaving(false)
    return saved
  }

  return <div className="tp-coord">
    {loading && <p role="status">기록을 불러오는 중이에요.</p>}
    {notice && <p className="tp-coord-feedback" role="status">{notice}</p>}
    {error && <p className="tp-coord-feedback tp-coord-attention" role="alert">{error} <button type="button"
      disabled={saving || loading} onClick={() => {
        setLoading(true); setError(''); setNotice(''); setRefresh(value => value + 1)
      }}>다시 불러오기</button></p>}
    {data && children({ data, save, saving: saving || loading })}
  </div>
}
