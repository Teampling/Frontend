export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

// Server messages are written for developers as often as for users (English
// validation text, entity ids in brackets, DB error originals). Everything the
// user sees goes through this mapping: known codes get a fixed Korean sentence,
// other messages are shown only when they already read as safe Korean, and the
// rest fall back to a sentence for the HTTP status.
export const codeMessages: Record<string, string> = {
  NETWORK_ERROR: '서버에 연결하지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.',
  INVALID_RESPONSE: '서버 응답을 읽을 수 없어요. 잠시 뒤에 다시 시도해 주세요.',
  NOTICE_CHANGED: '공지 내용이 바뀌었어요. 새 내용을 읽고 다시 확인해 주세요.',
  NOTICE_COOLDOWN: '다시 알리기는 10분에 한 번만 보낼 수 있어요. 잠시 뒤에 다시 시도해 주세요.',
  INVITATION_CLOSED: '이미 처리된 초대예요.',
  INVITATION_PENDING: '대기 중인 초대가 있어요. 초대 목록에서 다시 보내 주세요.',
  INVITATION_THROTTLED: '마지막 초대를 보낸 지 1분 뒤에 다시 보낼 수 있어요.',
  INVITATION_EXPIRED: '만료된 초대예요. 팀장에게 다시 초대를 요청해 주세요.',
  LEADER_CANNOT_LEAVE: '팀장을 위임하거나, 혼자 남았다면 설정에서 프로젝트를 삭제해 주세요.',
  STALE_REVISION_APPROVAL: '이 수정 요청은 다시 열 수 없어요. 현재 승인에 대해 새 수정 요청을 등록해 주세요.',
  STALE_REVISION_SOURCE: '새 활동이 있어요. 최신 버전을 확인한 뒤 다시 시도해 주세요.',
  DUPLICATE_REVISION_ISSUE: '같은 수정 요청이 이미 등록되어 있어요.',
  REVISION_ISSUE_LIMIT: '할 일 하나에 수정 요청은 최대 200개까지 등록할 수 있어요.',
  REVISION_OWNER_ACTIVE: '기존 담당자가 아직 이 할 일을 담당하고 있어요.',
  REVISION_OWNER_INACTIVE: '현재 담당자에게 새 수정 요청을 등록해 주세요.',
  STALE_REVISION_ISSUE: '수정 요청 상태가 바뀌었어요. 목록을 새로 불러와 주세요.',
  STALE_SUBMISSION: '완료 점검 정보나 할 일 결과가 바뀌었어요. 새로 불러온 뒤 다시 확인해 주세요.',
  SUBMISSION_REPORTED: '이미 완료 기록이 있어요.',
  FILE_TOO_LARGE: '파일이 너무 커요. 최대 10MiB까지 첨부할 수 있어요.',
  WORK_DELETED: '삭제된 할 일이에요.',
  REVIEW_REQUIRED: '검토에서 승인된 뒤에 완료할 수 있어요.',
  STALE_REVIEW_MATERIAL: '검토할 자료가 바뀌었어요. 활동을 새로 불러와 주세요.',
  REVIEW_RESULT_REQUIRED: '검토할 결과나 파일, 링크를 먼저 추가해 주세요.',
  NO_PENDING_REVIEW: '대기 중인 검토 요청이 없어요.',
  AUTHOR_PRESENT: '작성자가 아직 참여 중이에요.',
  ATTACHMENT_LIMIT: '할 일 하나에 파일은 최대 30개까지 첨부할 수 있어요.',
}

function statusMessage(status: number) {
  if (status === 400) return '요청 내용을 확인하고 다시 시도해 주세요.'
  if (status === 401) return '로그인 정보가 만료됐어요. 다시 로그인해 주세요.'
  if (status === 403) return '이 작업을 할 권한이 없어요.'
  if (status === 404) return '찾을 수 없어요. 이미 삭제됐거나 주소가 바뀌었을 수 있어요.'
  if (status === 409) return '상태가 바뀌었어요. 최신 내용을 확인한 뒤 다시 시도해 주세요.'
  if (status === 410) return '만료됐어요. 새로 요청해 주세요.'
  if (status === 413) return '파일이 너무 커요. 더 작은 파일로 다시 시도해 주세요.'
  if (status === 415) return '지원하지 않는 파일 형식이에요.'
  if (status === 422) return '입력 내용을 확인해 주세요.'
  if (status === 429) return '요청이 너무 잦아요. 잠시 뒤에 다시 시도해 주세요.'
  if (status >= 500) return '서버에서 문제가 생겼어요. 잠시 뒤에 다시 시도해 주세요.'
  return '요청을 처리하지 못했어요. 다시 시도해 주세요.'
}

function hasFinalConsonant(word: string) {
  const last = word.charCodeAt(word.length - 1)
  return last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 !== 0
}

// Rewrite a safe Korean server sentence in the app's terms and 해요체.
export function polishKoreanMessage(raw: string) {
  let text = raw.trim()
  const replacements: [RegExp, string][] = [
    [/해당 이메일\[[^\]]+\]을 가진 회원을\(를\) 찾을 수 없습니다\.?/, '해당 이메일로 가입한 회원을 찾을 수 없어요.'],
    [/(?:Member|회원)\[[^\]]+\]을\(를\) 찾을 수 없습니다\.?/, '회원을 찾을 수 없어요.'],
    [/Project\[[^\]]+\]을\(를\) 찾을 수 없습니다\.?/, '프로젝트를 찾을 수 없어요.'],
    [/Work\[[^\]]+\]을\(를\) 찾을 수 없습니다\.?/, '할 일을 찾을 수 없어요.'],
    [/Skill\[[^\]]+\]을\(를\) 찾을 수 없습니다\.?/, '스킬을 찾을 수 없어요.'],
    [/\[[^\]]+\] 알림을\(를\) 찾을 수 없습니다\.?/, '알림을 찾을 수 없어요.'],
    [/Member\[[^\]]+\]님은 삭제된 상태가 아닙니다\.?/, '삭제된 회원이 아니에요.'],
    [/Project\[[^\]]+\]프로젝트는 삭제된 상태가 아닙니다\.?/, '삭제된 프로젝트가 아니에요.'],
    [/Work\[[^\]]+\]작업은 삭제된 상태가 아닙니다\.?/, '삭제된 할 일이 아니에요.'],
    [/Skill\[[^\]]+\]은\(는\) 삭제된 상태가 아닙니다\.?/, '삭제된 스킬이 아니에요.'],
    [/\[[^\]]+\]은\(는\) 이미 존재하는 회원 이메일입니다\.?/, '이미 가입된 이메일이에요.'],
    [/\[[^\]]+\]은\(는\) 이미 존재하는 프로젝트입니다\.?/, '이미 있는 프로젝트 이름이에요.'],
    [/\[[^\]]+\]은\(는\) 이미 존재하는 스킬 이름입니다\.?/, '이미 있는 스킬 이름이에요.'],
    [/유효하지 않은 (?:refresh )?토큰입니다\.?/, '로그인 정보가 만료됐어요. 다시 로그인해 주세요.'],
    [/엑세스 토큰이 아닙니다\.?/, '로그인 정보가 만료됐어요. 다시 로그인해 주세요.'],
    [/multipart\/form-data 형식이 필요합니다\.?/, '파일 형식을 확인해 주세요.'],
    [/지적 상태/g, '수정 요청 상태'],
    [/수정 지적/g, '수정 요청'],
    [/선행 작업/g, '먼저 끝낼 일'],
    [/프로젝트 리더/g, '팀장'],
    [/리더 권한/g, '팀장 권한'],
    [/이하여햐/g, '이하여야'],
    [/\[[^\]]+\]\s*/g, ''],
  ]
  for (const [pattern, replacement] of replacements) text = text.replace(pattern, replacement)
  text = text
    .replace(/않습니다/g, '않아요')
    .replace(/없습니다/g, '없어요')
    .replace(/있습니다/g, '있어요')
    .replace(/됩니다/g, '돼요')
    .replace(/합니다/g, '해요')
    .replace(/(.)입니다(?=\.|$)/g, (_match, before: string) => before + (hasFinalConsonant(before) ? '이에요' : '예요'))
    .replace(/하세요/g, '해 주세요')
    .replace(/보내세요/g, '보내 주세요')
    .replace(/로그인 해 주세요/g, '로그인해 주세요')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return text
}

const allowedLatin = /\b(?:PNG|JPEG|WebP|PDF|MiB|MB|ZIP|URL|ID)\b/g

// A server sentence may be shown only when it already reads as user-facing
// Korean: no English prose, ids, or originals appended after a colon.
export function safeKoreanMessage(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const text = raw.trim()
  if (!text || text.length > 400 || !/[가-힣]/.test(text)) return undefined
  // Polish first so bracketed entity ids are rewritten, then reject whatever
  // developer detail survives (originals after a colon, English prose, ids).
  const polished = polishKoreanMessage(text)
  if (!polished || polished.length > 160 || !/[가-힣]/.test(polished)) return undefined
  if (/무결성|Traceback|Exception|SQL|DB\b/.test(polished)) return undefined
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(polished)) return undefined
  if (/[:：]\s*\S/.test(polished)) return undefined
  if (/[A-Za-z]{3,}/.test(polished.replace(allowedLatin, ''))) return undefined
  return polished
}

const fieldLabels: Record<string, string> = {
  email: '이메일', password: '비밀번호', new_password: '새 비밀번호', code: '인증 코드',
  username: '이름', name: '이름', title: '제목', detail: '내용', body: '내용', content: '메시지',
  start_date: '시작일', end_date: '마감일', region: '위치', page: '페이지',
  requested_change: '수정할 내용', changed_location: '변경 위치와 내용',
  owner_id: '담당자', reviewer_id: '검토자', target_member_id: '대화 상대', member_id: '팀원',
  token: '초대 정보', refresh_token: '로그인 정보', project_id: '프로젝트', work_id: '할 일',
  items: '항목', url: '링크', file: '파일', q: '검색어', query: '검색어',
}

type ValidationEntry = { msg?: unknown; loc?: unknown; type?: unknown; ctx?: { limit_value?: unknown; min_length?: unknown; max_length?: unknown } }

function validationMessage(entry: ValidationEntry | undefined) {
  const custom = safeKoreanMessage(entry?.msg)
  if (custom) return custom
  const loc = Array.isArray(entry?.loc) ? entry.loc : []
  const field = [...loc].reverse().find(part => typeof part === 'string' && part !== 'body')
  const label = (typeof field === 'string' && fieldLabels[field]) || '입력 내용'
  const object = label + (hasFinalConsonant(label) ? '을' : '를')
  const topic = label + (hasFinalConsonant(label) ? '은' : '는')
  const limit = entry?.ctx?.limit_value ?? entry?.ctx?.min_length ?? entry?.ctx?.max_length
  switch (entry?.type) {
    case 'missing': return `${object} 입력해 주세요.`
    case 'string_too_short': return typeof limit === 'number' ? `${topic} ${limit}자 이상 입력해 주세요.` : `${object} 더 길게 입력해 주세요.`
    case 'string_too_long': return typeof limit === 'number' ? `${topic} ${limit}자 이하로 입력해 주세요.` : `${object} 더 짧게 입력해 주세요.`
    case 'value_error': return field === 'email' ? '이메일 형식을 확인해 주세요.' : `${label} 형식을 확인해 주세요.`
    default: return `${label} 입력 내용을 확인해 주세요.`
  }
}

export function friendlyApiErrorMessage(status: number, code?: string, rawMessage?: unknown, validation?: ValidationEntry) {
  if (code && codeMessages[code]) return codeMessages[code]
  if (code === 'VALIDATION_ERROR' || status === 422) return validationMessage(validation)
  return safeKoreanMessage(rawMessage) ?? statusMessage(status)
}

export function apiErrorFromResponse(status: number, body: unknown) {
  const record = typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
  const code = typeof record.code === 'string' ? record.code : undefined
  const detail = record.detail
  const entries = Array.isArray(detail) ? detail : Array.isArray(record.data) ? record.data : []
  const validation = entries.find((entry): entry is ValidationEntry =>
    typeof entry === 'object' && entry !== null && ('msg' in entry || 'loc' in entry))
  const raw = typeof record.message === 'string' ? record.message
    : typeof detail === 'string' ? detail : undefined
  return new ApiError(friendlyApiErrorMessage(status, code, raw, validation), status, code)
}

export function apiErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.message
  // Actions that fail locally throw their own Korean sentence; keep it, but
  // never surface a developer-facing message from anywhere else.
  return (error instanceof Error && safeKoreanMessage(error.message)) ||
    '요청을 처리하지 못했어요. 다시 시도해 주세요.'
}
