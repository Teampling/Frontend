import { useEffect, useState } from 'react'
import type { Project } from '../data'
import { projectUrl } from '../shared/navigation'
import { submissionApi, type Status } from '../submission/api'
import { observeVisibleRefresh } from '../submission/freshness'

export function TaskSubmissionSummary({ project, workId, filename, hasFile, ready, showFile }: {
  project: Project; workId: string; filename?: string | null; hasFile: boolean; ready: boolean; showFile: () => void
}) {
  const [status, setStatus] = useState<Status>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!ready) return
    let read: AbortController | undefined
    function refresh() {
      read?.abort()
      const controller = new AbortController()
      read = controller
      void submissionApi(project.id).read(controller.signal).then(next => {
        if (!controller.signal.aborted) { setStatus(next); setFailed(false) }
      }, () => { if (!controller.signal.aborted) setFailed(true) })
    }
    refresh()
    const stop = observeVisibleRefresh(refresh)
    return () => { read?.abort(); stop() }
  }, [project.id, ready, attempt])
  const attached = status?.plan?.conditions.filter(condition => condition.work_id === workId) ?? []
  const checks = new Map(status?.checks.map(check => [check.id, check.issue]))
  return <section aria-label="제출 조건과 최신 파일">
    <h3>제출 조건·최신 파일</h3>
    {hasFile ? <button type="button" className="tp-summary-file" onClick={showFile}>{filename || '최신 첨부 보기'}</button>
      : <p className="tp-muted">{ready ? '아직 올라온 파일이 없어요.' : '최신 파일 확인 중…'}</p>}
    {failed ? <><p className="tp-muted">제출 조건을 불러오지 못했어요.</p><button type="button" onClick={() => setAttempt(n => n + 1)}>다시 확인</button></>
      : !status ? <p className="tp-muted">제출 조건 확인 중…</p>
        : !status.plan ? <p className="tp-muted">등록된 제출 조건이 없어요.</p>
          : attached.length ? <><p className="tp-muted">연결된 조건 {attached.filter(item => checks.get(item.id) === null).length}/{attached.length}개 통과</p>
            <ul>{attached.map(item => <li key={item.id}>{item.label} · {checks.get(item.id) === null ? '통과' : '확인 필요'}</li>)}</ul></>
            : <p className="tp-muted">이 할 일에 연결된 조건은 없어요.</p>}
    <a href={projectUrl(project, 'submission')}>제출 점검 열기 →</a>
  </section>
}
