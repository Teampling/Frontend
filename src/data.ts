export const statuses = ['할 일', '진행 중', '완료'] as const
export type Status = (typeof statuses)[number]
export const workStates = { '할 일': 'planned', '진행 중': 'doing', '완료': 'done' } as const
export const currentMemberId = '00000000-0000-4000-8000-000000000001'
export const demoInvitee = { id: '00000000-0000-4000-8000-000000000002', username: '정유진', email: 'yujin@example.test' }
export function localId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}
export type Member = { id: string; username: string; email?: string; profile_url?: string }
export type Task = {
  work_number?: number
  updated_at?: string | null
  review_status?: 'none' | 'requested' | 'changes' | 'approved'
  reviewer_id?: string | null; comment_count?: number; attachment_count?: number; preview_id?: string | null
  checklist_done?: number; checklist_total?: number; all_day?: boolean; source_message_id?: string | null
  id: string; title: string; assignee?: string; assignee_ids?: string[]; author_id?: string; detail?: string; start_date?: string; end_date?: string; due: string; status: Status; state?: (typeof workStates)[Status] }
export type Notice = { id: string; content_revision?: number; title: string; body?: string; detail?: string; pinned?: boolean; updated_at?: string; requires_ack?: boolean; acknowledged?: boolean; created_at?: string }
export type Message = { id: string; author?: string; body?: string; sender_id?: string; content?: string; created_at?: string }
export type Room = { id: string; name: string | null; messages: Message[]; type?: 'group' | 'direct' | 'legacy'; member_ids?: string[]; last_read_message_id?: string }
export type Project = {
  next_due?: string | null
  banner?: string | null
  id: string; name: string; description: string; due: string; favorite: boolean
  scaleDemoVersion?: number; start_date?: string; end_date?: string; detail?: string; leader_id?: string; members: string[]; member_records?: Member[]; invitations: string[]; invitation_records?: Invitation[]; tasks: Task[]; notices: Notice[]; rooms: Room[]
  longNoticeDemoAdded?: boolean
  longContentDemoVersion?: number
}
export type Invitation = { id: string; project_id: string; member_id: string; status: 'pending' | 'accepted' | 'declined'; expires_at: string }

const sampleMessageTimes: Record<string, string> = { msg1: '2026-12-02T06:10:00Z', msg2: '2026-12-02T06:12:00Z' }
const longNoticeDemo: Notice = {
  id: 'demo-long-notice',
  title: '[예시 공지] 팀플링 데모 리허설 안내 — PC와 휴대폰에서 공지 읽기, 할 일 상태 변경, 프로젝트 채팅까지 점검하는 순서와 결과 공유 방법',
  detail: `이번 리허설에서는 처음 팀플링을 쓰는 팀원이 공지를 찾고, 자신의 할 일을 확인하고, 프로젝트 채팅에 의견을 남기는 흐름을 점검합니다. 화면을 만든 사람이 설명해 주기 전에 참가자가 스스로 어디를 누르는지 살펴봐 주세요. 버튼이나 메뉴에서 멈칫했다면 그 위치도 기록해 주세요.

1. 시작 전 준비
PC와 휴대폰에서 같은 프로젝트를 각각 열어 주세요. 휴대폰은 세로 화면으로 시작합니다. 프로젝트 개요에서 이 공지를 찾은 뒤, 목록에서 본문이 짧게 보이는지 확인하고 제목을 눌러 본문 마지막 줄까지 읽어 주세요.

2. 리허설 순서
• 프로젝트 개요에서 공지를 열고 다시 목록으로 돌아갑니다.
• 할 일 목록에서 담당 업무를 찾아 상세 내용을 읽고 상태를 바꿉니다.
• 프로젝트 채팅에서 대화방을 열어 확인 결과를 공유합니다.
• 화면을 다시 열었을 때 방금 보던 내용과 현재 상태를 쉽게 찾을 수 있는지 확인합니다.

3. 결과 공유 형식
문제가 있다면 사용한 기기와 화면 이름부터 적어 주세요. 그다음 어떤 동작을 했는지, 어떤 결과를 기대했는지, 실제로 무엇이 보였는지 순서대로 남겨 주세요. 예를 들어 “휴대폰 세로 화면에서 공지를 열었는데, 목록으로 돌아가니 읽던 위치를 다시 찾기 어려웠어요”처럼 상황을 한 문장으로 적으면 됩니다.

4. 확인이 끝나면
작업을 가로막는 문제와 잠깐 헷갈렸던 부분을 구분해서 공유해 주세요. 같은 문제가 PC와 휴대폰에서 모두 보였다면 기기별로 무엇이 같았고 달랐는지 짧게 덧붙여 주세요.

여기까지 보이면 긴 공지의 마지막 문단까지 정상적으로 표시된 것입니다.`,
}
const sampleDirectChats = [
  { project: 'teampling', peer: '김도윤', id: 'demo-dm-doyun', messages: ['로그인 응답 예시를 정리했어요.', '내일 데모 전에 한 번 같이 확인해요.'], read: false },
  { project: 'research', peer: '최하늘', id: 'demo-dm-haneul', messages: ['인터뷰 질문 초안 봤어요. 첫 질문이 이해하기 쉬워요.'], read: true },
]

export function normalizeProjects(projects: Project[], username: string, newSeed: boolean): Project[] {
  const ids = new Map<string, string>([[username, currentMemberId]])
  return projects.map(project => {
    const members = project.member_records ?? project.members.map(name => {
      const id = ids.get(name) ?? localId()
      ids.set(name, id)
      return { id, username: name }
    })
    members.forEach(member => ids.set(member.username, member.id))
    const memberId = (name?: string) => members.find(member => member.username === name)?.id
    const sampleRooms: Room[] = []
    for (const sample of sampleDirectChats) {
      if (sample.project !== project.id) continue
      const peer = memberId(sample.peer)
      if (!peer || peer === currentMemberId || project.rooms.some(room =>
        room.id === sample.id || (room.type === 'direct' && room.member_ids?.includes(peer) && room.member_ids.includes(currentMemberId)),
      )) continue
      const messages = sample.messages.map((content, index) => ({
        id: `${sample.id}-${index + 1}`,
        sender_id: peer,
        content,
        created_at: `2026-12-03T02:0${index}:00Z`,
      }))
      sampleRooms.push({
        id: sample.id, type: 'direct', name: null, member_ids: [currentMemberId, peer], messages,
        last_read_message_id: sample.read ? messages.at(-1)?.id : undefined,
      })
    }
    const addLongNoticeDemo = project.id === 'teampling' && !project.longNoticeDemoAdded
    return {
      ...project,
      ...(addLongNoticeDemo ? { longNoticeDemoAdded: true } : {}),
      detail: project.detail ?? project.description,
      end_date: project.end_date ?? project.due,
      leader_id: project.leader_id ?? memberId(project.members[0]),
      member_records: members,
      tasks: project.tasks.map(task => ({
        ...task,
        end_date: task.end_date ?? task.due,
        author_id: task.author_id ?? project.leader_id ?? memberId(project.members[0]),
        assignee_ids: task.assignee_ids ?? (memberId(task.assignee) ? [memberId(task.assignee)!] : []),
        state: workStates[task.status],
      })),
      notices: (addLongNoticeDemo && !project.notices.some(notice => notice.id === longNoticeDemo.id) ? [longNoticeDemo, ...project.notices] : project.notices)
        .map(notice => ({
          ...notice,
          detail: notice.detail ?? notice.body ?? '',
        })),
      rooms: [...project.rooms, ...sampleRooms].filter(room => !newSeed || room.id !== 'design').map(room => {
        const peer = room.id === 'dm' ? memberId('박서연') : undefined
        const type = room.type ?? (room.id === 'general' ? 'group' : peer ? 'direct' : 'legacy')
        return {
          ...room,
          type,
          member_ids: room.member_ids ?? (peer ? [currentMemberId, peer] : [...new Set([
            currentMemberId, ...room.messages.flatMap(message => memberId(message.author) ?? []),
          ])]),
          messages: room.messages.map(message => ({
            ...message,
            sender_id: message.sender_id ?? memberId(message.author),
            content: message.content ?? message.body ?? '',
            ...(project.id === 'teampling' && room.id === 'general' && sampleMessageTimes[message.id] ? { created_at: message.created_at ?? sampleMessageTimes[message.id] } : {}),
          })),
        }
      }),
    }
  })
}

export const initialProjects: Project[] = [
  {
    id: 'teampling', name: '팀플링 웹 개발', description: '팀 프로젝트를 한 곳에서 관리할 수 있는 협업 서비스', due: '2026-12-18', favorite: true,
    members: ['이지민', '박서연', '김도윤'], invitations: [],
    tasks: [
      { id: 'intro', title: '프로젝트 소개 문구 정리', assignee: '이지민', due: '2026-12-03', status: '진행 중' },
      { id: 'design', title: '프로젝트 목록 화면 시안', assignee: '박서연', due: '2026-12-04', status: '할 일' },
      { id: 'api', title: '로그인 API 응답 확인', assignee: '김도윤', due: '2026-12-04', status: '완료' },
      { id: 'mobile', title: '모바일 화면에서 업무 목록 확인', assignee: '박서연', due: '2026-12-07', status: '할 일' },
      { id: 'slides', title: '발표 자료 초안 작성', assignee: '이지민', due: '2026-12-09', status: '할 일' },
    ],
    notices: [{ id: 'review', title: '금요일 데모 리뷰 안내', body: '금요일 오후 4시에 화면과 API 연동 진행 상황을 공유합니다. 각자 작업 중인 화면을 준비해 주세요.', pinned: true }],
    rooms: [
      { id: 'general', name: '전체 대화', messages: [{ id: 'msg1', author: '박서연', body: '금요일 리뷰에서는 모바일 화면부터 확인하면 어떨까요?' }, { id: 'msg2', author: '김도윤', body: '좋아요. 로그인 흐름도 같이 확인해요.' }] },
      { id: 'design', name: '디자인 논의', messages: [] },
      { id: 'dm', name: '박서연 · 1:1', messages: [] },
    ],
  },
  {
    id: 'research', name: '서비스 기획 스터디', description: '사용자 인터뷰를 바탕으로 협업 도구 기획하기', due: '2026-12-21', favorite: false,
    members: ['이지민', '최하늘'], invitations: [], tasks: [{ id: 'interview', title: '인터뷰 질문 초안 작성', assignee: '이지민', due: '2026-12-10', status: '할 일' }],
    notices: [], rooms: [{ id: 'general', name: '전체 대화', messages: [] }],
  },
]

const demoProjectNames = ['모바일 접근성 점검', '온보딩 개선', '서비스 운영 가이드', '고객 피드백 분석', '디자인 시스템', '릴리스 준비']

export function withScaleDemo(projects: Project[]): Project[] {
  const expanded = projects.map(project => {
    if (project.id !== 'teampling' || project.scaleDemoVersion === 1) return project
    const members = project.member_records ?? []
    const demoMembers = Array.from({ length: 18 }, (_, index) => ({
      id: `scale-member-${index + 1}`,
      username: ['정유진', '한지우', '윤서진', '오민재', '임수빈', '서지호', '송유나', '문시우', '강하린', '남준호', '유민서', '배수현', '허지윤', '안도현', '백준서', '이하은', '신채원', '양현우'][index],
    }))
    const tasks: Task[] = Array.from({ length: 75 }, (_, index) => ({
      id: `scale-work-${index + 1}`, title: `${demoProjectNames[index % demoProjectNames.length]} · 확인 ${index + 1}`,
      detail: '긴 업무 목록 탐색을 확인하기 위한 예시 업무입니다.',
      author_id: currentMemberId, assignee_ids: [currentMemberId], status: statuses[index % statuses.length],
      state: workStates[statuses[index % statuses.length]], start_date: '2026-12-01',
      due: `2026-12-${String(index % 22 + 5).padStart(2, '0')}`,
    }))
    const notices: Notice[] = Array.from({ length: 36 }, (_, index) => ({
      id: `scale-notice-${index + 1}`, title: `${demoProjectNames[index % demoProjectNames.length]} 공지 ${index + 1}`,
      detail: '팀별 변경 사항을 확인하고 다음 회의 전에 의견을 남겨 주세요.',
    }))
    const history: Message[] = Array.from({ length: 96 }, (_, index) => ({
      id: `scale-message-${index + 1}`, sender_id: index % 3 === 0 ? currentMemberId : demoMembers[index % demoMembers.length].id,
      content: `[${index + 1}] ${['이번 주 진행 상황을 공유합니다.', '수정한 화면을 한 번 더 확인했습니다.', '다음 회의에서 검토할게요.', '모바일에서도 목록이 잘 보이나요?'][index % 4]}`,
      created_at: new Date(Date.UTC(2026, 11, 3, 3, index)).toISOString(),
    }))
    const direct: Room[] = demoMembers.map((member, index) => {
      const id = `scale-room-${index + 1}`
      const messages = [{ ...history[index], id: `${id}-message`, sender_id: member.id }]
      return { id, name: null, type: 'direct', member_ids: [currentMemberId, member.id], messages, last_read_message_id: index % 3 === 0 ? undefined : messages[0].id }
    })
    return {
      ...project, scaleDemoVersion: 1, tasks: [...project.tasks, ...tasks], notices: [...project.notices, ...notices], member_records: [...members, ...demoMembers],
      rooms: [...project.rooms.map(room => room.id === 'general' ? {
        ...room, member_ids: [...new Set([...(room.member_ids ?? []), ...demoMembers.map(member => member.id)])],
        messages: [...room.messages, ...history].sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? '')),
        last_read_message_id: room.last_read_message_id ?? history[history.length - 8].id,
      } : room), ...direct],
    }
  })
  if (expanded.some(project => project.id === 'scale-project-1')) return expanded
  return [...expanded, ...Array.from({ length: 30 }, (_, index): Project => ({
    id: `scale-project-${index + 1}`, name: `${demoProjectNames[index % demoProjectNames.length]} · ${index + 1}팀`,
    description: '긴 프로젝트 목록을 확인하는 예시 프로젝트', due: '2026-12-28', favorite: false,
    leader_id: currentMemberId, members: [], member_records: [{ id: currentMemberId, username: '이지민' }],
    invitations: [], tasks: [], notices: [], rooms: [{ id: 'general', name: '전체 대화', type: 'group', member_ids: [currentMemberId], messages: [] }],
  }))]
}
