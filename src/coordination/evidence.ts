export type Evidence = { id: string; title: string; summary: string }

export function portfolioText(text: string) {
  return text
    .replace(/\[([^\]\n]+)\]\([^\n)]*\)/g, '$1')
    .replace(/(?:[a-z][a-z\d+.-]*:\/\/|mailto:|blob:|tel:|data:)[^\s<>]+/gi, ' ')
    .replace(/[\p{L}\p{N}._%+-]+@[^\s<>]+/gu, ' ')
    .replace(/(?<!\d)(?:\+82[-. ]?(?:\(0\))?|\(?0)\d{1,2}\)?[-. ]?\d{3,4}[-. ]?\d{4}\b/g, ' ')
    .replace(/(^|[\s(<:])(?:\.{1,2})?\/[^\s<>]+/g, '$1')
    .replace(/\b(?:localhost\b|(?:\d{1,3}\.){3}\d{1,3}|(?:[a-z\d-]+\.)+[a-z]{2,})(?::\d+)?(?:[/?#][^\s<>]*)?/gi, ' ')
    .replace(/\s+/g, ' ').trim()
}

export function selectedEvidence(rows: readonly Evidence[], selected: ReadonlySet<string>): Evidence[] {
  return rows.filter(row => selected.has(row.id)).map(({ id, title, summary }) => ({
    id, title: portfolioText(title) || '기여 기록', summary: portfolioText(summary),
  }))
}