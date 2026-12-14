export type Evidence = { id: string; title: string; summary: string }

function withoutLinks(text: string) {
  return text
    .replace(/\[([^\]\n]+)\]\([^\n)]*\)/g, '$1')
    .replace(/(?:[a-z][a-z\d+.-]*:\/\/|mailto:|blob:|tel:|data:)[^\s<>]+/gi, ' ')
    .replace(/(^|[\s(<])(?:\.{1,2})?\/[^\s<>]+/g, '$1')
    .replace(/(?:[\w.%+-]+@)?\b(?:[a-z\d-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#][^\s<>]*)?/gi, ' ')
    .replace(/\s+/g, ' ').trim()
}

export function selectedEvidence(rows: readonly Evidence[], selected: ReadonlySet<string>): Evidence[] {
  return rows.filter(row => selected.has(row.id)).map(({ id, title, summary }) => ({
    id, title: withoutLinks(title) || '기여 기록', summary: withoutLinks(summary),
  }))
}
