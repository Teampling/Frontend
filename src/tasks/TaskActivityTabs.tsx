import type { KeyboardEvent } from 'react'
import { actionCopy, detailTabs, type detailCounts, type DetailTab } from './taskDetailFlow'

export function NextTaskAction({ action, blocked, onAction }: {
  action: keyof typeof actionCopy; blocked: boolean; onAction: () => void
}) {
  return <section className="tp-next" aria-label="지금 해야 할 일">
    <div><h3>지금 해야 할 일</h3><p>{actionCopy[action][1]}</p></div>
    <div className="tp-next-action"><button type="button" className="st-primary" disabled={blocked}
      onClick={onAction}>{actionCopy[action][0]}</button></div>
  </section>
}

export function TaskActivityTabs({ tab, setTab, counts, id }: {
  tab: DetailTab; setTab: (tab: DetailTab) => void; counts: ReturnType<typeof detailCounts>; id: (suffix: string) => string
}) {
  function selectTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? detailTabs.length - 1
      : event.key === 'ArrowLeft' ? (index + detailTabs.length - 1) % detailTabs.length
        : event.key === 'ArrowRight' ? (index + 1) % detailTabs.length : -1
    if (next === -1) return
    event.preventDefault()
    const key = detailTabs[next].key
    setTab(key)
    document.getElementById(id('tab-' + key))?.focus()
  }
  return <div className="tp-task-tabs" role="tablist" aria-label="할 일 상세 탭">
    {detailTabs.map(({ key, label }, index) => <button type="button" key={key} role="tab" id={id('tab-' + key)}
      aria-selected={tab === key} aria-controls={id(key)} tabIndex={tab === key ? 0 : -1}
      onClick={() => setTab(key)} onKeyDown={e => selectTab(e, index)}>
      {label}{key !== 'overview' && <> <span className="tp-tab-count">{counts[key]}</span></>}
    </button>)}
  </div>
}
