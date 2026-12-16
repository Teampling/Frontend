import { useCallback, useEffect, useRef, useState } from 'react'
import { apiErrorMessage, isProjectAccessDenied } from '../api/client'
import type { Project } from '../data'
import { observeVisibleRefresh } from '../submission/freshness'
import { coordinationApi } from './api'
import type { Save, Snapshot } from './api'
import { Portfolio } from './Portfolio'
import { Dependencies, Requests } from './WorkCoordination'
import './coordination.css'

type Props = { project: Project; memberId: string; reload: () => Promise<void>; section?: string; focusId?: string }

const views = [
  ['dependencies', '먼저 끝낼 일'],
  ['requests', '도움과 인계'],
  ['portfolio', '내가 한 일'],
] as const

export function CoordinationPage(props: Props) {
  return <CoordinationView key={`${props.project.id}:${props.memberId}:${props.section ?? ''}:${props.focusId ?? ''}`} {...props} />
}

function CoordinationView({ project, memberId, reload, section, focusId }: Props) {
  const [view, setView] = useState<(typeof views)[number][0]>(
    section === 'portfolio' ? 'portfolio' : section === 'inbox' || section === 'help' ? 'requests' : 'dependencies')
  const focused = useRef(false)
  const [data, setData] = useState<Snapshot>()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)
  const busy = useRef(false)
  const lifetime = useRef<AbortController | null>(null)
  const reading = useRef<AbortController | null>(null)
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
    if (!data || !focusId || focused.current) return
    const row = document.getElementById(section === 'help' ? 'coordination-compose' : `coordination-${focusId}`)
    if (!row) return
    focused.current = true
    row.focus()
  }, [data, focusId, section])

  const save: Save = async (path, method, input, refreshWork) => {
    const signal = lifetime.current?.signal
    if (busy.current || loading || signal?.aborted) return false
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
    <header className="tp-coord-header"><h1>팀 작업</h1>
      <button type="button" disabled={saving || loading} onClick={() => {
        setLoading(true); setError(''); setNotice(''); setRefresh(previous => previous + 1)
      }}>새로고침</button>
    </header>
    <nav className="tp-coord-nav" aria-label="팀 작업 보기">
      {views.map(([id, label]) => <button type="button" key={id} aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
    </nav>
    {loading && <p role="status">불러오는 중이에요.</p>}
    {notice && <p className="tp-coord-feedback" role="status">{notice}</p>}
    {error && <p className="tp-coord-feedback tp-coord-attention" role="alert">{error}</p>}
    {data && (view === 'dependencies' ? <Dependencies data={data} projectId={projectId} save={save} saving={saving || loading} /> :
      view === 'requests' ? <Requests data={data} projectId={projectId} memberId={memberId} initialWorkId={section === 'help' ? focusId : undefined}
        save={save} saving={saving || loading} /> :
        <Portfolio projectName={project.name} data={data} memberId={memberId} save={save} saving={saving || loading} />)}
  </div>
}