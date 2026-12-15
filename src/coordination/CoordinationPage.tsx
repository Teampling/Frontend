import { useCallback, useEffect, useRef, useState } from 'react'
import { apiErrorMessage, isProjectAccessDenied } from '../api/client'
import type { Project } from '../data'
import { coordinationApi } from './api'
import type { Save, Snapshot } from './api'
import { Portfolio } from './Portfolio'
import { Dependencies, Requests } from './WorkCoordination'
import './coordination.css'

type Props = { project: Project; memberId: string; reload: () => Promise<void>; section?: string; focusId?: string }

const views = [
  ['dependencies', '선행 작업'],
  ['requests', '도움과 인계'],
  ['portfolio', '내 기여'],
] as const

export function CoordinationPage(props: Props) {
  return <CoordinationView key={`${props.project.id}:${props.memberId}:${props.section ?? ''}:${props.focusId ?? ''}`} {...props} />
}

function CoordinationView({ project, memberId, reload, section, focusId }: Props) {
  const [view, setView] = useState<(typeof views)[number][0]>(
    section === 'portfolio' ? 'portfolio' : section === 'inbox' ? 'requests' : 'dependencies')
  const focused = useRef(false)
  const [data, setData] = useState<Snapshot>()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)
  const busy = useRef(false)
  const lifetime = useRef<AbortController | null>(null)
  const projectId = project.id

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
    void coordinationApi(projectId, '', 'GET', undefined, controller.signal).then(next => {
      if (!controller.signal.aborted) setData(next)
    }, reason => {
      if (!controller.signal.aborted) return handleReadError(reason)
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [projectId, refresh, handleReadError])

  useEffect(() => {
    if (!data || !focusId || focused.current) return
    const row = document.getElementById(`coordination-${focusId}`)
    if (!row) return
    focused.current = true
    row.focus()
  }, [data, focusId])

  const save: Save = async (path, method, input, refreshWork) => {
    const signal = lifetime.current?.signal
    if (busy.current || loading || signal?.aborted) return false
    busy.current = true
    setSaving(true)
    setError('')
    setNotice('')
    let saved = false
    try {
      await coordinationApi(projectId, path, method, input, signal)
      saved = true
      if (refreshWork) await reload()
      if (!signal?.aborted) setNotice('변경 사항을 저장했어요.')
    } catch (reason) {
      if (!signal?.aborted) setError(saved ? '저장했지만 프로젝트 화면을 갱신하지 못했어요.' : apiErrorMessage(reason))
    }
    if (!signal?.aborted) {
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
    <header className="tp-coord-header"><h1>작업 조율</h1>
      <button type="button" disabled={saving || loading} onClick={() => {
        setLoading(true); setError(''); setNotice(''); setRefresh(previous => previous + 1)
      }}>새로고침</button>
    </header>
    <nav className="tp-coord-nav" aria-label="작업 조율 보기">
      {views.map(([id, label]) => <button type="button" key={id} aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
    </nav>
    {loading && <p role="status">불러오는 중이에요.</p>}
    {notice && <p className="tp-coord-feedback" role="status">{notice}</p>}
    {error && <p className="tp-coord-feedback tp-coord-attention" role="alert">{error}</p>}
    {data && (view === 'dependencies' ? <Dependencies data={data} save={save} saving={saving || loading} /> :
      view === 'requests' ? <Requests data={data} memberId={memberId} save={save} saving={saving || loading} /> :
        <Portfolio projectName={project.name} data={data} memberId={memberId} save={save} saving={saving || loading} />)}
  </div>
}