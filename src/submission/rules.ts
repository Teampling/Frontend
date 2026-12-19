import type { Plan, Status } from './api'

export type Kind = 'team' | 'individual' | 'file' | 'link'
export type Format = 'pdf' | 'png' | 'jpg' | 'jpeg' | 'webp'
export const formats: Format[] = ['pdf', 'png', 'jpg', 'jpeg', 'webp']
export const sizeUnits = { MB: 1_000_000, MiB: 1_048_576, KB: 1_000, KiB: 1_024, B: 1 } as const
export type SizeUnit = keyof typeof sizeUnits
export const submissionSizeLimit = 10 * sizeUnits.MiB
export const submissionConditionLimit = 30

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

export function submissionInstant(value: string) {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return ''
  const instant = value + ':00+09:00'
  return kstValue(instant) === value ? instant : ''
}

const individual = /각자|각\s*(?:팀원|구성원)|개인(?:\s*(?:별|제출|과제|보고서|소감문|성찰|회고|파일)|\s+[\w가-힣])|팀원\s*마다/
const deadlineLabel = /마감|제출\s*(?:기한|일시|기간)/
const placeLabel = /제출처|제출\s*(?:장소|경로)/
const alternative = /또는|혹은|중\s*(?:하나|택\s*1|선택)|택\s*1|\bor\b/i
const leadingOr = /^\s*(?:또는|혹은|or\b)/i
const trailingOr = /(?:또는|혹은|\bor)\s*$/i
const chooseOne = /중\s*(?:하나|택\s*1|선택)|택\s*1/
const datePart = /(?<!\d)(\d{4})(?:\s*년\s*|\s*[-./]\s*)(\d{1,2})(?:\s*월\s*|\s*[-./]\s*)(\d{1,2})(?:일|\.)?/
const calendarDay = /(?<!\d)(?:(?:\d{4}\s*년\s*)?\d{1,2}\s*월\s*\d{1,2}\s*일|(?:\d{4}\s*[-./]\s*)?\d{1,2}\s*[-./]\s*\d{1,2})(?!\d)/g
const timeAfterDate = /^\s*(?:\([월화수목금토일](?:요일)?\))?\s*T?\s*(오전|오후|아침|저녁|밤)?\s*(\d{1,2})\s*(?::\s*(\d{2})(?![\d:])|시(?:\s*(\d{1,2})\s*분)?)/
const otherTimezone = /(?:\b(?:UTC|GMT|[PMEC][SD]T|[A-Z]?CET|JST|IST|BST|HKT|SGT|A[EW]S?T|A[EC]DT)\b|(?:\d|\s)Z\b|[+-]\d{2}:?\d{2}\b|(?:미국|현지|태평양|동부|일본)\s*(?:시간|기준))/i
const koreanZone = /^\s*(?:[,，]\s*)?(?:\(\s*)?(?:KST\b|한국\s*(?:시간|기준)|\+09:?00\b)\s*\)?/i
const timezoneContinuation = /^\s*[,，]?\s*\(?\s*(?:(?:시간대|timezone)\s*[:：]\s*)?/i
const rangeContinuation = /^\s*(?:[,，~～〜–—-]|부터|에서|to\b)/i
const startsWithTimezone = (text: string) => {
  const index = (' ' + text.replace(timezoneContinuation, '')).search(otherTimezone)
  return koreanZone.test(text) || index === 0 || index === 1
}
const extension = /\b(pdf|png|jpe?g|webp|pptx?|docx?|xlsx?|hwpx?|zip|rar|7z|mp4|mov|gif|svg|txt|csv|od[tps]|psd|html)\b/gi
const filenameToken = /(?<![\p{L}\p{N}_.\/\\])([\p{L}\p{N}_-][\p{L}\p{N}_.-]{0,170}\.([a-z\d]{2,5}))(?=$|[\s,"”’'·ㆍ/，]|(?:와|과|랑|를|을|은|는)(?:\s|$))/giu
const withoutLinks = (text: string) => text.replace(/https?:\/\/\S+/gi, '')
const mentions = (text: string) => new Set([...withoutLinks(text).matchAll(extension)].map(match => match[1].toLowerCase()))
const fileMention = /첨부\s*파일|파일\s*(?:제출|형식|명)|제출\s*파일/
const linkMention = /공유\s*링크|링크\s*(?:제출|공유)|(?:URL|링크)\s*[:：]/i
const unitPattern = /(?<![\w.,+-])((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(mib|mb|kib|kb|b)\b/gi
const perFile = /파일\s*당|각(?:각|\s*파일|\s*\d)|개당/
const standalonePerFile = /^\s*(?:파일\s*당|개당|각(?:각|\s*파일)?)(?=\s|\d)/
const submissionScope = /^(?:(?:제출)?형식[:：]?)?(?:팀별)?$/
const formatLabel = /^(?:제출\s*)?형식\s*(?:[:：]|(?=\s)|$)/
const explicitFilename = (text: string) => text.match(/\.([a-z\d]+)$/i)?.[1].toLowerCase()

type Evidence = { source: string; note?: string }
type SizeLimit = { bytes: number | null; amount: string; unit: SizeUnit; strict: boolean; source: string; perFile: boolean }

function commaClauses(sentence: string) {
  const [first, ...parts] = sentence.split(/((?<!\d)[,，]|[,，](?!\d{3}\b))/)
  const clauses = [{ comma: '', text: first }]
  const fileScope = (text: string) => !individual.test(text) && !deadlineLabel.test(text) && !placeLabel.test(text)
  for (let index = 0; index < parts.length; index += 2) {
    const [comma, next] = parts.slice(index, index + 2)
    const previous = clauses[clauses.length - 1]
    // A comma can introduce a deadline qualifier, not another instruction.
    if (datePart.test(previous.text) && (startsWithTimezone(next) || timeAfterDate.test(next) ||
      next.trimStart().search(calendarDay) === 0 || /^\s*(?:[~～〜–—-]|부터|에서|또는|혹은|or\b)\s*\d/i.test(next))) {
      previous.text += comma + next
    } else if (fileScope(previous.text) && fileScope(next) && mentions(previous.text).size &&
      ((leadingOr.test(next) || trailingOr.test(previous.text)) && mentions(next).size ||
        chooseOne.test(next) && mentions(next).size <= 1)) {
      // Keep the directive with the whole comma-delimited choice list for manual review.
      let start = clauses.length - 1
      while (start > 0) {
        const earlier = clauses[start - 1].text
        if (!fileScope(earlier) || alternative.test(earlier) || /제출|올려|업로드/.test(earlier) || !mentions(earlier).size) break
        start--
      }
      const first = clauses[start]
      const combined = clauses.splice(start + 1).map(item => item.comma + item.text).join('')
      first.text += combined + comma + next
    } else if (fileScope(previous.text) && mentions(previous.text).size && !mentions(next).size &&
      (standalonePerFile.test(next) || formatLabel.test(previous.text.trim()) && /^\s*(?:최대\s*)?\d/.test(next)) && limitsIn(next).length) {
      // A trailing per-file cap can apply to a contiguous list in this sentence.
      // Stop at a separate instruction, an earlier limit, or a non-file clause.
      let start = clauses.length - 1
      while (start > 0) {
        const earlier = clauses[start - 1].text
        const groupItem = earlier.replace(new RegExp(`(?:${filenameToken.source})|(?:${extension.source})`, 'giu'), '').replace(/[·ㆍ/\s]/g, '')
        if (!fileScope(earlier) || !mentions(earlier).size || !submissionScope.test(groupItem)) break
        const tail = clauses[start].text
        if (/제출|올려|업로드/.test(tail) || limitsIn(tail).length) break
        start--
      }
      const first = clauses[start]
      first.text += clauses.splice(start + 1).map(item => item.comma + item.text).join('') + comma + next
    } else clauses.push({ comma, text: next })
  }
  return clauses.map(item => item.text)
}

function clausesIn(source: string) {
  return source.normalize('NFC')
    .split(/\r?\n|[;；。！？]|[.!?](?=\s|$)/)
    .flatMap(commaClauses)
    .flatMap(clause => {
      // Keep `개인 ... 각자 제출` together; only separate it from a preceding team item.
      const personal = individual.exec(clause)
      if (!personal || !personal.index) return [clause]
      const prefix = clause.slice(0, personal.index)
      if (!fileMention.test(prefix) && ![...prefix.matchAll(extension)].length && !linkMention.test(prefix)) return [clause]
      return [prefix.replace(/(?:\s+(?:및|그리고|하고)|(?:와|과|랑))\s*$/, ''), clause.slice(personal.index)]
    })
    .flatMap(clause => individual.test(clause) ? [clause] : clause.split(/\s+(?=(?:마감|제출처|제출\s*(?:장소|경로|기한|일시|기간)))/))
    .map(clause => clause.trim().replace(/^(?:[-•*]\s+|\d+[.)]\s+)/, ''))
    .filter(Boolean)
}

function deadlineIn(source: string) {
  const dates = [...source.matchAll(new RegExp(datePart.source, 'g'))]
  if (dates.length !== 1 || [...source.matchAll(calendarDay)].length !== 1 || alternative.test(source) || otherTimezone.test(source.replace(/\+09:?00\b/g, ''))) return ''
  const date = dates[0]
  const afterDate = source.slice(date.index + date[0].length)
  const time = timeAfterDate.exec(afterDate)
  if (!time) return ''
  const tail = afterDate.slice(time[0].length).replace(koreanZone, '')
  if (rangeContinuation.test(tail) || timeAfterDate.test(tail)) return ''
  const [, year, month, day] = date
  const [, period, hours, colonMinutes, koreanMinutes] = time
  let hour = Number(hours)
  if (period) {
    if (hour < 1 || hour > 12 || hour === 12 && !['오전', '오후'].includes(period)) return ''
    hour = hour % 12 + (period === '오전' || period === '아침' ? 0 : 12)
  }
  const pad = (value: string | number) => String(value).padStart(2, '0')
  const value = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(colonMinutes ?? koreanMinutes ?? 0)}`
  return submissionInstant(value) ? value : ''
}

function destinationIn(source: string) {
  const explicit = /^(?:제출처|제출\s*(?:장소|경로))(?:\s*(?:은|는|[:：]))?\s*(.+)$/.exec(source)?.[1]
  // Without a label, only use a named destination in a submission phrase, not a passing mention.
  const common = /(?:^|\s)((?:학교\s*)?(?:LMS(?:\s*과제함)?|과제\s*게시판|이메일|구글\s*클래스룸))\s*(?:으?로|에)\s*(?=.{0,180}(?:제출|올려|업로드)|$)/i.exec(source)?.[1]
  return (explicit ?? (alternative.test(source) ? '' : common) ?? '').replace(/\s*(?:에|으?로)\s*제출(?:하세요|합니다|할\s*것)?\s*$/, '').trim()
}

export function sizeInBytes(amount: string, unit: SizeUnit, strict = false) {
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(amount) || amount.length > 40) return null
  // Integer arithmetic avoids rounding across a strict or inclusive byte boundary.
  const [whole, fraction = ''] = amount.split('.')
  const denominator = 10n ** BigInt(fraction.length)
  const numerator = BigInt(whole + fraction) * BigInt(sizeUnits[unit])
  const bytes = (numerator - (strict ? 1n : 0n)) / denominator
  return bytes > 0 && bytes <= submissionSizeLimit ? Number(bytes) : null
}

function limitsIn(source: string): SizeLimit[] {
  return [...source.matchAll(unitPattern)].map(match => {
    const amount = match[1].replaceAll(',', '')
    const unit = (Object.keys(sizeUnits) as SizeUnit[]).find(unit => unit.toLowerCase() === match[2].toLowerCase())!
    const suffix = source.slice(match.index + match[0].length)
    const prefix = source.slice(0, match.index)
    const strict = /^\s*미만/.test(suffix)
    const explicit = !/총\s*(?:용량|크기|합계|\d)|합계|합산|전체\s*(?:용량|합계)|\d\s*~\s*$/.test(prefix) &&
      (strict || /^\s*(?:이하|제한|까지)/.test(suffix) || /최대(?:\s*(?:용량|크기))?\s*[:：]?\s*$/.test(prefix))
    return { bytes: explicit ? sizeInBytes(amount, unit, strict) : null, amount, unit, strict, source, perFile: perFile.test(source) }
  })
}

export function sizeInput(bytes: number | null, source: string) {
  const preferred: SizeUnit[] = ['MB', 'MiB', 'KB', 'KiB']
  if (bytes === null) return { amount: '', unit: preferred.find(unit => limitsIn(source).some(limit => limit.unit === unit)) ?? 'MB', strict: false }
  // API stores bytes only. Recover the exact convention from the source if it is unambiguous.
  const matches = limitsIn(source).filter(limit => limit.bytes === bytes)
  const original = matches[0]
  if (original && matches.every(limit => limit.unit === original.unit && limit.strict === original.strict && limit.amount === original.amount)) {
    return { amount: original.amount, unit: original.unit, strict: original.strict }
  }
  const unit = preferred.find(unit => bytes % sizeUnits[unit] === 0) ?? 'B'
  return { amount: String(bytes / sizeUnits[unit]), unit, strict: false }
}

const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 })
export function fileSizeSummary(size: number | null, max: number | null, source: string) {
  if (max === null) return size === null ? '' : size >= sizeUnits.MiB ? `약 ${number.format(size / sizeUnits.MiB)} MiB` : `${number.format(size)}바이트`
  const { amount, unit, strict } = sizeInput(max, source)
  const target = strict ? `${amount} ${unit} 미만` : `최대 ${amount} ${unit}`
  if (size === null) return target
  const actual = unit === 'B' ? `${number.format(size)} B` : `약 ${number.format(size / sizeUnits[unit])} ${unit}`
  return `${actual} / ${target}${size > max ? ` · ${number.format(size - max)}바이트 초과` : ''}`
}

export function planIssues(plan: Plan, members: string[]) {
  const issues: string[] = []
  const validText = (text: string, max: number) => text.trim() && !text.includes('\0') && text.trim().length <= max
  if (!validText(plan.source, 20000)) issues.push('안내 원문을 입력하세요.')
  if (!submissionInstant(plan.deadline)) issues.push('유효한 완료 마감을 한국 시간으로 입력하세요.')
  if (!members.includes(plan.submitter_id)) issues.push('현재 팀원 중 완료 담당자를 선택하세요.')
  if (plan.backup_id && (plan.backup_id === plan.submitter_id || !members.includes(plan.backup_id))) issues.push('예비 담당자는 다른 팀원으로 선택하거나 지우세요.')
  if (!plan.conditions.length || plan.conditions.length > submissionConditionLimit) issues.push('확인 항목을 1개 이상 30개 이하로 입력하세요.')
  plan.conditions.forEach((condition, index) => {
    const prefix = `항목 ${index + 1}: `
    if (!validText(condition.label, 200)) issues.push(prefix + '이름을 입력하세요.')
    if (Boolean(condition.work_id) !== Boolean(condition.event_id) || (condition.event_id && !['file', 'link'].includes(condition.kind))) issues.push(prefix + '연결할 작업 결과를 확인하세요.')
    if (condition.kind !== 'file' && (condition.filename !== null || condition.format !== null || condition.max_bytes !== null)) issues.push(prefix + '파일 검사에만 규격을 지정할 수 있어요.')
    if (condition.filename !== null && (!validText(condition.filename, 180) || /[\\/\p{C}]/u.test(condition.filename))) issues.push(prefix + '경로 없이 정확한 파일 이름만 입력하세요.')
    if (condition.format !== null && !formats.includes(condition.format)) issues.push(prefix + '앱에서 검사할 수 있는 파일 형식을 선택하세요.')
    if (condition.kind === 'file' && condition.filename !== null) {
      const suffix = explicitFilename(condition.filename.trim())
      if (!suffix || !formats.includes(suffix as Format)) issues.push(prefix + '앱 첨부 지원 확장자로 끝나는 파일명을 입력하거나 직접 확인 항목으로 바꾸세요.')
      else if (condition.format && suffix !== condition.format) issues.push(prefix + '파일 이름의 확장자와 선택한 파일 형식이 달라요.')
    }
    if (condition.max_bytes !== null && (!Number.isInteger(condition.max_bytes) || condition.max_bytes < 1 || condition.max_bytes > submissionSizeLimit)) issues.push(prefix + '용량 제한을 1바이트부터 10 MiB까지 입력하세요.')
  })
  return issues
}

export function propose(source: string) {
  const clauses = clausesIn(source)
  const conditions: ConditionFields[] = []
  const evidence: Evidence[] = []
  const notices: Evidence[] = []
  const dates: { value: string; source: string }[] = []
  const places: typeof dates = []
  const files: { suffix: string; filename: string | null; source: string }[] = []
  const limits: SizeLimit[] = []
  const other: { kind: Kind; label: string; source: string; note?: string }[] = []
  const add = (condition: ConditionFields, item: Evidence) => {
    if (conditions.some(existing => existing.kind === condition.kind && existing.label === condition.label)) return
    conditions.push(condition)
    evidence.push(item)
  }
  for (const clause of clauses) {
    const date = datePart.exec(clause)
    const afterDate = date ? clause.slice(date.index + date[0].length) : ''
    const time = timeAfterDate.exec(afterDate)
    const tail = time ? afterDate.slice(time[0].length) : afterDate
    const bareDate = date?.index === 0 && (!tail.trim() || !!time && (startsWithTimezone(tail) || rangeContinuation.test(tail)))
    const isDeadline = deadlineLabel.test(clause) || bareDate || /\d\s*(?:분|시|일)?\s*까지/.test(clause) && [...clause.matchAll(calendarDay)].length > 0
    const destination = destinationIn(clause)
    const isPlace = placeLabel.test(clause) || Boolean(destination)
    const personal = individual.test(clause)
    if (/^(?:예시|참고|샘플|예)\s*[:：]/.test(clause)) {
      notices.push({ source: clause, note: '예시 또는 참고 내용은 조건으로 옮기지 않았어요.' })
      continue
    }
    if (personal) {
      other.push({ kind: 'individual', label: clause.slice(0, 200), source: clause,
        note: isDeadline || isPlace ? '개인 완료 안내예요. 팀 마감으로 옮기지 않았어요.' : '각 팀원이 자기 완료 내용을 직접 확인해요.' })
      continue
    }
    if (isDeadline) dates.push({ source: clause, value: deadlineIn(clause) })
    if (isPlace) places.push({ source: clause, value: alternative.test(destination) || destination.length > 500 ? '' : destination })
    if (clause.startsWith('제출처') || /^제출\s*(?:장소|경로)/.test(clause)) continue
    const clauseLimits = limitsIn(clause)
    const fileText = withoutLinks(clause)
    const matches = [...fileText.matchAll(extension)]
    const labeled = /파일\s*명\s*[:：]\s*["“']?([^"”'<>:/\\]{1,174}?\.([a-z\d]{2,5}))(?=["”']?(?:\s|$|[·ㆍ]))/i.exec(fileText)
    const names = labeled ? [labeled] : [...fileText.matchAll(filenameToken)].filter(match =>
      formats.includes(match[2].toLowerCase() as Format) || matches.some(extension => extension[1].toLowerCase() === match[2].toLowerCase()))
    const suffixes = [...new Set([...matches.map(match => match[1].toLowerCase()), ...names.map(match => match[2].toLowerCase())])]
    limits.push(...clauseLimits)
    if (suffixes.length > 1 && (alternative.test(clause) || /\b[a-z\d]+\s*\/\s*[a-z\d]+\b/i.test(clause))) {
      other.push({ kind: 'team', label: `${suffixes.map(suffix => suffix.toUpperCase()).join(' / ')} 완료 형식 확인`, source: clause, note: '형식이 선택지인지 원문을 확인하세요. 필수 파일 형식은 지정하지 않았어요.' })
    } else if (suffixes.length) {
      for (const suffix of suffixes) {
        const exact = [...new Set(names.filter(match => match[2].toLowerCase() === suffix).map(match => match[1].trim()))]
        for (const filename of exact.length ? exact : [null]) {
          const repeat = files.find(item => item.suffix === suffix && (!filename || !item.filename || item.filename === filename))
          if (!repeat) files.push({ suffix, filename, source: clause })
          else if (filename) Object.assign(repeat, { filename, source: clause })
        }
      }
    } else if (fileMention.test(clause)) {
      other.push({ kind: 'team', label: '팀 완료 파일 확인', source: clause, note: '파일 형식이 확실하지 않아 직접 확인으로 제안해요.' })
    }
    if (linkMention.test(clause)) other.push({ kind: 'link', label: '팀 완료 링크 접근 확인', source: clause })
    if (!isDeadline && !isPlace && !suffixes.length && !fileMention.test(clause) && !linkMention.test(clause) && !clauseLimits.length && !/^(?:팀별|팀\s*단위|조별)\s*제출$/.test(clause)) {
      notices.push({ source: clause, note: '자동으로 옮기지 않은 내용이에요. 조건이 필요한지 원문을 확인하세요.' })
    }
  }
  const consumedLimits = new Set<SizeLimit>()
  for (const { suffix, filename, source } of files) {
    const format = formats.find(format => format === suffix)
    const possible = limits.filter(limit => {
      if (limit.source !== source) {
        return formatLabel.test(limit.source) && mentions(limit.source).size === 1 && mentions(limit.source).has(suffix) &&
          files.filter(file => file.suffix === suffix).length === 1
      }
      const group = files.filter(file => file.source === source)
      const formatsInClause = mentions(source)
      if (group.length === 1 && formatsInClause.size === 1) {
        // A format-only cap cannot identify one of multiple differently named files.
        return Boolean(filename) || files.filter(file => file.suffix === suffix).length === 1
      }
      return limit.perFile && (Boolean(filename) || files.filter(file => file.suffix === suffix).length === 1)
    })
    const limit = possible.length === 1 ? possible[0] : null
    const label = filename ?? `${suffix.toUpperCase()} 완료 파일`
    if (format) {
      if (limit?.bytes) consumedLimits.add(limit)
      add({ ...newCondition('file', label), format, filename, max_bytes: limit?.bytes ?? null }, {
        source, note: limit?.bytes ? `크기 출처: ${limit.source}` : undefined,
      })
    } else {
      add(newCondition('team', label), { source, note: `${suffix.toUpperCase()}는 앱 첨부 검사 대상이 아니에요. 형식과 크기는 직접 확인하세요.` })
    }
  }
  for (const item of other) add(newCondition(item.kind, item.label), item)
  for (const limit of limits) {
    if (!consumedLimits.has(limit)) notices.push({ source: limit.source, note: '용량을 적용할 파일이나 제한이 명확하지 않거나 앱에서 검사할 수 없어요. 원문에서 직접 확인하세요.' })
  }
  const pick = (items: typeof dates, note: string) => {
    const values = new Set(items.map(item => item.value))
    if (values.size === 1 && items[0]?.value) return items[0]
    if (items.length) notices.push(...items.map(item => ({ source: item.source, note })))
    else notices.push({ source: '', note })
    return { value: '', source: '' }
  }
  const deadline = pick(dates, '완료 마감을 확정할 수 없어요. 연도와 시각(한국 시간)을 직접 입력하세요.')
  // Destination is no longer part of the completion check UI; keep parsing it for compatibility without user notices.
  const placeValues = new Set(places.map(item => item.value))
  const destination = placeValues.size === 1 && places[0]?.value ? places[0] : { source: '', value: '' }
  return { deadline: deadline.value, deadlineSource: deadline.source, destination: destination.value, destinationSource: destination.source, conditions, evidence, notices }
}
