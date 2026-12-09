import '../../styles/loading-skeleton.css'

type LoadingSkeletonProps = {
  variant?: 'list' | 'dashboard' | 'board' | 'messages'
  rows?: number
  label: string
}

export function LoadingSkeleton({ variant = 'list', rows = 4, label }: LoadingSkeletonProps) {
  return <div className="loading-skeleton" data-variant={variant}>
    <span className="loading-skeleton-status" role="status">{label}</span>
    <div className="loading-skeleton-shapes" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => <div className="loading-skeleton-row" key={index}>
        <span className="loading-skeleton-mark" />
        <div className="loading-skeleton-copy">
          <span />
          <span />
        </div>
      </div>)}
    </div>
  </div>
}
