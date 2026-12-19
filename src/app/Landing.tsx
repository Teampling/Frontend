import { useState } from 'react'
import { workStates, type Status } from '../data'
import { Icon } from '../shared/ui/Icon'

const views = [
  { label: '할 일', icon: 'list', Content: TaskList },
  { label: '팀원 요청과 자료', icon: 'clip', Content: TeamWork },
  { label: '달력과 완료 점검', icon: 'cal', Content: Deadline },
] as const
const tasks: { title: string; owner: string; date: string; state: Status }[] = [
  { title: '산책 코스 답사', owner: '윤서', date: '5월 12일', state: '완료' },
  { title: '골목길 지도 그리기', owner: '지호', date: '5월 15일', state: '진행 중' },
  { title: '인쇄용 PDF 만들기', owner: '다은', date: '5월 16일', state: '할 일' },
]

function TaskList() {
  return <table className="sample-tasks" aria-label="할 일과 담당자, 마감일">
    <thead><tr><th>할 일</th><th>담당자</th><th>마감일</th><th>상태</th></tr></thead>
    <tbody>{tasks.map(task => <tr key={task.title}>
      <th scope="row">{task.title}</th>
      <td><span className="sample-owner" aria-hidden="true">{task.owner[0]}</span>{task.owner}</td>
      <td>{task.date}</td>
      <td><span className={`sample-state is-${workStates[task.state]}`}>{task.state}</span></td>
    </tr>)}</tbody>
  </table>
}

function TeamWork() {
  return <div className="sample-pair">
    <div>
      <h3>팀원 요청</h3>
      <p><strong>도움 요청</strong>지호 → 윤서</p>
      <span>지도에 표시할 골목 사진을 보내 줄 수 있나요?</span>
      <p><strong>담당 변경 요청</strong>다은 → 지호</p>
      <span>인쇄용 PDF 작업을 맡아 줄 수 있나요?</span>
    </div>
    <div>
      <h3>자료 · 골목길 지도 그리기</h3>
      <p><Icon name="clip" />산책지도_v2.pdf</p>
      <span>5월 14일 · 골목 사진 추가</span>
      <p><Icon name="clip" />산책지도_v1.pdf</p>
      <span>5월 13일 · 산책 코스 초안</span>
    </div>
  </div>
}

function Deadline() {
  return <div className="sample-pair">
    <div>
      <h3>5월 달력</h3>
      <ol className="sample-week">
        {['월', '화', '수', '목', '금', '토', '일'].map((day, i) =>
          <li key={day}>{day}<b>{11 + i}</b></li>)}
      </ol>
      <p><Icon name="cal" />5월 16일 · 인쇄용 PDF 마감</p>
    </div>
    <div>
      <h3>완료 점검</h3>
      <p><Icon name="check" />산책 코스 답사</p>
      <span>답사 사진을 첨부했어요.</span>
      <p><strong>인쇄용 PDF 만들기</strong></p>
      <span>인쇄용 파일이 빠졌어요. PDF를 첨부해 주세요.</span>
    </div>
  </div>
}

export function Landing() {
  const [selected, setSelected] = useState(0)
  const { Content } = views[selected]
  return <main className="landing-main">
    <section className="landing-intro" aria-labelledby="landing-title">
      <div>
        <h1 id="landing-title">함께 만드는<br />팀 프로젝트 공간</h1>
        <p>할 일을 나누고, 작업 자료를 버전별로 모아요.<br />마감 전에는 달력과 완료 점검으로 빠진 일을 살펴요.</p>
      </div>
      <img src="/walk-map.svg" alt="" width="520" height="284" />
    </section>
    <section className="landing-sample" aria-labelledby="sample-title">
      <div className="sample-heading">
        <div>
          <p>예시 프로젝트</p>
          <h2 id="sample-title">동네 산책 지도 만들기</h2>
        </div>
        <div className="sample-switch" role="group" aria-label="프로젝트 미리보기">
          {views.map(({ label, icon }, index) => <button key={label} type="button"
            aria-pressed={selected === index} onClick={() => setSelected(index)}>
            <Icon name={icon} size={17} />{label}
          </button>)}
        </div>
      </div>
      <div className="sample-content" aria-live="polite">
        <Content />
      </div>
    </section>
  </main>
}
