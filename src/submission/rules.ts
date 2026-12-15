import type { Status } from './api'

export type Kind = 'team' | 'individual' | 'file' | 'link'
export type Format = 'pdf' | 'png' | 'jpg' | 'jpeg' | 'webp'
export const formats: Format[] = ['pdf', 'png', 'jpg', 'jpeg', 'webp']
const MiB = 1024 * 1024

export type ConditionFields = {
  kind: Kind
  label: string
  filename: string | null
  format: Format | null
  max_bytes: number | null
}

export function kstValue(iso: string): string {
  const time = Date.parse(iso)
  return Number.isFinite(time) ? new Date(time + 9 * 3600000).toISOString().slice(0, 16) : ''
}

export function newCondition(kind: Kind, label = ''): ConditionFields {
  return { kind, label, filename: null, format: null, max_bytes: null }
}

export function sameSubmissionAction(shown: Status, latest: Status, action: 'can_download' | 'can_report') {
  return shown[action] && latest[action] && shown.snapshot === latest.snapshot && (action !== 'can_report' || latest.ready)
}

type Check = Status['checks'][number]
export function freshConfirmation(checks: Check[], shown: Check) {
  return checks.find(current => current.id === shown.id && current.token === shown.token &&
    current.can_confirm && shown.can_confirm && current.confirmed_by_me === shown.confirmed_by_me)
}

function deadlineIn(source: string) {
  const match = /(?<!\d)(\d{4})\s*[.년/-]\s*(\d{1,2})\s*[.월/-]\s*(\d{1,2})(?:일|\.)?[ \t]*(?:\([월화수목금토일](?:요일)?\))?[ \t]*(오전|오후)?[ \t]*(\d{1,2})[ \t]*(?::[ \t]*(\d{2})|시(?:[ \t]*(\d{1,2})분)?)/.exec(source)
  if (!match) return ''
  const [, year, month, day, period, hours, colonMinutes, koreanMinutes] = match
  let hour = Number(hours)
  if (period) {
    if (hour < 1 || hour > 12) return ''
    hour = hour % 12 + (period === '오후' ? 12 : 0)
  }
  const pad = (value: string | number) => String(value).padStart(2, '0')
  const value = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(colonMinutes ?? koreanMinutes ?? 0)}`
  return kstValue(value + ':00+09:00') === value ? value : ''
}

export function propose(source: string) {
  const lower = source.normalize('NFC')
  const lines = lower.split(/\r?\n/)
  const isIndividual = (line: string) => /각자|각\s*(?:팀원|구성원)|개인\s*(?:별|제출|과제|보고서)|팀원\s*마다/.test(line)
  const teamText = lines.filter(line => !isIndividual(line)).join('\n')
  const deadlineLines = lines.filter(line => /마감|제출\s*(?:기한|일시|기간)/.test(line))
  const deadline = deadlineIn(deadlineLines.length ? deadlineLines.join('\n') : teamText)
  const destination = /^\s*(?:제출처|제출\s*장소|제출\s*경로)\s*[:：]\s*(\S[^\n]*)/m.exec(lower)?.[1].trim().slice(0, 500) ?? ''
  const filename = /파일\s*명\s*[:：]\s*["“']?([^"”'<>:\r\n/\\]{1,174}\.[a-z\d]{2,5})(?![\w.])/i.exec(teamText)?.[1].trim() ?? null
  const suffix = filename?.split('.').at(-1)?.toLowerCase()
  const isFormat = (value?: string): value is Format => formats.includes(value as Format)
  const formatHint = /\b(pdf|png|jpe?g|webp)\b/i.exec(teamText)?.[1].toLowerCase()
  const format = isFormat(suffix) ? suffix : isFormat(formatHint) ? formatHint : null
  const limit = /(\d+(?:\.\d+)?)\s*(mib|mb|kib|kb)\s*(?:이하|미만|제한|까지)/i.exec(teamText)
  const bytes = limit ? Number(limit[1]) * (limit[2].toLowerCase().startsWith('m') ? MiB : 1024) : null
  const maxBytes = bytes === null ? null : limit?.[0].endsWith('미만') ? Math.ceil(bytes) - 1 : Math.floor(bytes)
  const conditions: ConditionFields[] = []
  if (filename || format || limit || /첨부\s*파일|파일\s*제출/.test(teamText)) {
    conditions.push({
      ...newCondition('file', '팀 제출 파일 확인'), filename, format,
      max_bytes: maxBytes && maxBytes > 0 && maxBytes <= 10 * MiB ? maxBytes : null,
    })
  }
  for (const line of lines.filter(isIndividual).slice(0, 8)) {
    conditions.push(newCondition('individual', line.trim().slice(0, 200)))
  }
  if (/공유\s*링크|링크\s*(?:제출|공유)|(?:URL|링크)\s*[:：]/i.test(teamText)) {
    conditions.push(newCondition('link', '팀 제출 링크 접근 확인'))
  }
  if (!conditions.length || /팀별|팀\s*단위|조별/.test(teamText) && !conditions.some(item => item.kind !== 'individual')) {
    conditions.unshift(newCondition('team', '팀 제출 요구사항 확인'))
  }
  return { destination, deadline, conditions }
}
