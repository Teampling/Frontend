import { currentMemberId } from './data'
import type { Member, Project } from './data'

export const demoNoticeId = 'demo-long-notice'

const projectId = 'demo-long-content'
const version = 1
const reviewer: Member = {
  id: 'demo-long-content-reviewer',
  username: '[예시] 모바일 접근성과 협업 화면 품질을 담당하는 사용자 경험 검토팀 한서윤',
}

export function withLongContentDemo(projects: Project[], username: string): Project[] {
  const anchor = projects.find(project => project.id === 'teampling')
  if (!anchor || (anchor.longContentDemoVersion ?? 0) >= version) return projects

  // Keep the receipt on the original demo project even when the new example is removed.
  const marked = projects.map(project => project === anchor ? { ...project, longContentDemoVersion: version } : project)
  if (marked.some(project => project.id === projectId)) return marked

  const detail = '이 프로젝트는 실제 업무가 아닌 장문 UI 확인용 예시입니다. 팀원이 휴대폰으로 프로젝트를 찾고, 업무를 열어 담당자와 마감을 확인한 뒤, 긴 채팅 메시지를 읽고 다시 목록으로 돌아오는 상황을 확인합니다.'
  const demo: Project = {
    id: projectId,
    name: '[예시] 처음 참여한 팀원도 휴대폰에서 프로젝트 공지와 긴 업무 제목을 쉽게 찾을 수 있는지 확인하는 접근성 검토 프로젝트',
    description: detail,
    detail,
    favorite: true,
    due: '2026-12-29',
    start_date: '2026-11-20',
    end_date: '2026-12-29',
    leader_id: currentMemberId,
    members: [username, reviewer.username, '김하린', '최도윤'],
    member_records: [
      { id: currentMemberId, username },
      reviewer,
      { id: 'demo-long-content-editor', username: '김하린' },
      { id: 'demo-long-content-observer', username: '최도윤' },
    ],
    invitations: [],
    notices: [],
    tasks: [{
      id: 'demo-long-work',
      title: '[예시] 휴대폰에서 긴 업무 제목과 여러 담당자를 확인하고 작업 상태를 바꾼 뒤, 목록으로 돌아왔을 때 읽던 위치가 유지되는지 확인하기',
      detail: `장문 업무 상세 화면을 확인하기 위한 예시입니다.

1. 프로젝트 개요에서 이 업무를 찾고 제목과 마감이 잘 보이는지 확인합니다.
2. 목록과 칸반에서 같은 업무를 찾아 담당자와 상태를 비교합니다.
3. 상세 화면에서 본문을 끝까지 읽은 뒤 뒤로 돌아가 이전 포커스가 복원되는지 봅니다.

한 줄이 긴 값도 줄을 바꿔 읽을 수 있어야 합니다.
TeamplingMobilePreviewLongIdentifierWithoutSpaces2026DecemberAcceptanceReview

여기가 업무 설명의 마지막 문단입니다.`,
      author_id: currentMemberId,
      assignee_ids: [reviewer.id, currentMemberId, 'demo-long-content-editor', 'demo-long-content-observer'],
      start_date: '2026-11-20',
      end_date: '2026-11-25',
      due: '2026-11-25',
      status: '진행 중',
      state: 'doing',
    }],
    rooms: [{
      id: 'demo-long-room',
      name: null,
      type: 'direct',
      member_ids: [currentMemberId, reviewer.id],
      messages: [
        { id: 'demo-long-message-own', sender_id: currentMemberId, content: '[예시 메시지] 긴 말풍선이 화면 가장자리를 넘지 않는지 확인해 볼게요. PC와 휴대폰에서 같은 대화를 열고 마지막 줄까지 읽을 수 있는지 비교합니다.\n\n이 줄은 두 문단이 구분되는지 확인하기 위한 문장입니다.', created_at: new Date().toISOString() },
        { id: 'demo-long-message-peer', sender_id: reviewer.id, content: '[예시 메시지] 긴 채팅방 이름과 최근 메시지가 모두 있는 경우에도 방을 구분할 수 있는지 먼저 확인해 주세요. 대화를 열면 아래 문단 끝까지 읽을 수 있어야 합니다.\n\nTeamplingMobileConversationPreviewLongIdentifierWithoutSpacesDecember2026\n\n여기까지 보이면 받은 메시지의 마지막 문단까지 읽은 것입니다.', created_at: new Date().toISOString() },
      ],
    }],
  }

  return [demo, ...marked]
}
