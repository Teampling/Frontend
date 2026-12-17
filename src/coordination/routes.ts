export function originalWorkUrl(projectId: string, workId: string) {
  return `#project/${encodeURIComponent(projectId)}/work/${encodeURIComponent(workId)}`
}

export function helpOwnership(names: string[]) {
  if (names.length === 1) return `담당자는 ${names[0]}님 그대로예요.`
  if (names.length > 1) return `담당자는 그대로예요: ${names.join(', ')}.`
  return '도움을 수락해도 담당자가 되지는 않아요.'
}
export function requestUrl(projectId: string, workId: string, requestId: string) {
  return `${originalWorkUrl(projectId, workId)}/${encodeURIComponent(requestId)}`
}

export function legacyDestination(projectId: string, section?: string, id?: string) {
  const root = '#project/' + encodeURIComponent(projectId)
  const suffix = id ? '/' + encodeURIComponent(id) : ''
  if (section === 'portfolio') return `#account/portfolio/${encodeURIComponent(projectId)}${suffix}`
  if (section === 'inbox' || section === 'requests') return `${root}/requests${suffix}`
  if (section === 'help' && id) return requestUrl(projectId, id, 'compose')
  return `${root}/work`
}
