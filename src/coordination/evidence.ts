export type Evidence = { id: string; title: string; summary: string }

// A destination may contain balanced parentheses, escaped delimiters or an angle-bracket URL.
// Never resume at an inner ')' and expose the rest of a private path or query.
function destinationEnd(text: string, start: number) {
  let depth = 1
  let quote = ''
  for (let i = start; i < text.length; i++) {
    const char = text[i]
    if (char === '\\') { i++; continue }
    if (quote) {
      if (char === quote) quote = ''
    } else if (char === '<') quote = '>'
    else if ((char === '"' || char === "'") && /\s/.test(text[i - 1])) quote = char
    else if (char === '(') depth++
    else if (char === ')' && --depth === 0) return i
  }
  return text.length
}

function linkLabels(text: string) {
  if (!text.includes('](')) return text
  const output: string[] = []
  const brackets: number[] = []
  let codeTicks = 0
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (brackets.length && char === '`') {
      const start = i
      while (text[i + 1] === '`') i++
      const ticks = i - start + 1
      if (!codeTicks) codeTicks = ticks
      else if (ticks === codeTicks) codeTicks = 0
      output.push(text.slice(start, i + 1))
      continue
    }
    if (!codeTicks && brackets.length && char === '\\' && /[\[\]\\]/.test(text[i + 1])) {
      output.push(text[++i])
      continue
    }
    if (!codeTicks && char === '[') brackets.push(output.length)
    if (char === ']') {
      const open = codeTicks ? undefined : brackets.pop()
      // Bracket matching only cleans up labels. Never depend on it to hide a destination.
      if (text[i + 1] === '(') {
        if (open !== undefined) output[open] = ''
        i = destinationEnd(text, i + 2)
        continue
      }
    }
    output.push(char)
  }
  return output.join('')
}

export function portfolioText(text: string) {
  return linkLabels(text)
    .replace(/(?:[a-z][a-z\d+.-]*:\/\/|mailto:|blob:|tel:|data:)[^\s<>]+/gi, ' ')
    .replace(/[\p{L}\p{N}._%+-]+@[^\s<>]+/gu, ' ')
    .replace(/(?<!\d)(?:\+82[-. ]?(?:\(0\))?|\(?0)\d{1,2}\)?[-. ]?\d{3,4}[-. ]?\d{4}\b/g, ' ')
    .replace(/(^|[\s(<:])(?:\.{1,2})?\/[^\s<>]+/g, '$1')
    // Only exempt a complete technology name, never a longer host, port, path or query.
    .replace(/\b(?:localhost\b|(?:\d{1,3}\.){3}\d{1,3}|(?:[a-z\d-]+\.)+[a-z]{2,})(?:\.?:\d+)?(?:\.?[/?#][^\s<>]*)?/gi,
      match => /^(?:node|next|vue|react|nuxt|express)\.js$/i.test(match) ? match : ' ')
    .replace(/\s+/g, ' ').trim()
}

const actions = new Map([
  ['결과물 등록', '작업에 결과물을 등록했습니다.'], ['작업 파일 첨부', '작업에 파일을 첨부했습니다.'],
  ['검토 요청', '작업의 검토를 요청했습니다.'], ['검토 승인', '작업을 검토하고 승인했습니다.'],
  ['수정 요청', '작업의 수정을 요청했습니다.'], ['담당 업무 인계', '업무를 인계했습니다.'],
  ['담당 업무 인수', '업무를 인수했습니다.'],
])

// The event actor is the current user. A review approval is given, not received.
export function contributionStory(chosen: readonly Evidence[]) {
  const grouped = new Map<string, Set<string>>()
  for (const { id, title, summary } of chosen) {
    const action = id.startsWith('offline:') ? '활동을 직접 기록했습니다.' : actions.get(summary)
    if (!action) continue
    const titles = grouped.get(action) ?? new Set<string>()
    titles.add(`「${title}」`)
    grouped.set(action, titles)
  }
  return [...grouped].map(([action, titles]) => `${[...titles].join('·')} ${action}`).join(' ')
}

export function selectedEvidence(rows: readonly Evidence[], selected: ReadonlySet<string>): Evidence[] {
  return rows.filter(row => selected.has(row.id)).map(({ id, title, summary }) => ({
    id, title: portfolioText(title) || '기여 기록', summary: portfolioText(summary),
  }))
}