import type { Project, Task } from '../data'
import { shiftDay } from '../shared/dates'
import { teamDay } from '../tasks/taskDates'

export const members = ['정윤서', '한지호', '김다은', '박민재'].map(username => ({ id: username, username }))

export function exampleProject(): Project {
  const today = teamDay()
  const tasks: Task[] = [
    { id: 'poster', work_number: 12, title: '전시 포스터 디자인', status: '진행 중', due: today, assignee_ids: ['한지호'], review_status: 'requested',
      detail: '입구에 붙일 A2 포스터예요. 전시 시간과 찾아오는 길을 넣어 주세요.' },
    { id: 'caption', work_number: 13, title: '작품 설명문 교정', status: '진행 중', due: shiftDay(today, 2), assignee_ids: ['정윤서'],
      detail: '사진마다 촬영 장소와 연도를 확인하고 설명문을 두 줄 이내로 줄여요.' },
    { id: 'print', work_number: 14, title: '인쇄소에 최종본 전달', status: '할 일', due: shiftDay(today, 3), assignee_ids: ['김다은'],
      detail: '인쇄용 PDF를 모아 인쇄소에 보내고 수령 일정을 알려 주세요.' },
    { id: 'space', work_number: 15, title: '전시장 동선 점검', status: '할 일', due: shiftDay(today, 5), assignee_ids: ['박민재'],
      detail: '입구부터 출구까지 걸어 보면서 안내판 위치를 정해요.' },
    { id: 'photos', work_number: 11, title: '전시 사진 선정', status: '완료', due: shiftDay(today, -1), assignee_ids: ['정윤서'],
      detail: '참여 작가들과 함께 골목 풍경 사진 12장을 골랐어요.' },
  ]
  return { id: 'exhibition', name: '동네 기록 전시회', description: '', due: shiftDay(today, 7), favorite: false,
    member_records: members, members: members.map(m => m.id), tasks, invitations: [], notices: [], rooms: [] }
}

export const uploads = [
  { name: '포스터_v2.pdf', order: '2번째 업로드', review: '검토 중' },
  { name: '포스터_v1.pdf', order: '1번째 업로드', review: '이전 파일' },
]

export const exampleChecks = [
  { title: '전시 포스터 디자인', file: uploads[0].name, note: '승인 필요', done: false },
  { title: '인쇄소에 최종본 전달', file: '인쇄용 PDF가 빠졌어요.', note: '파일 필요', done: false },
  { title: '전시 사진 선정', file: '전시 사진.zip', note: '확인 완료', done: true },
]
export const checked = exampleChecks.filter(item => item.done).length
export const total = exampleChecks.length
