export function coordinationUrl(projectId: string, section: 'inbox' | 'help' | 'portfolio', id?: string) {
  return `#project/${encodeURIComponent(projectId)}/coordination/${section}${id ? '/' + encodeURIComponent(id) : ''}`
}

export function originalWorkUrl(projectId: string, workId: string) {
  return `#project/${encodeURIComponent(projectId)}/work/${encodeURIComponent(workId)}`
}

export function helpOwnership(names: string[]) {
  if (names.length === 1) return `담당자는 ${names[0]}님 그대로예요.`
  if (names.length > 1) return `담당자는 그대로예요: ${names.join(', ')}.`
  return '도움을 수락해도 담당자가 되지는 않아요.'
}
