import './submission.css'

export function CheckProgress({ passed, total }: { passed: number; total: number }) {
  if (!total) return null
  return <div className="check-progress" role="progressbar" aria-label={`완료 점검 ${total}개 중 ${passed}개 확인`}
    aria-valuemin={0} aria-valuemax={total} aria-valuenow={passed}>
    <span style={{ width: `${passed / total * 100}%` }} />
  </div>
}
