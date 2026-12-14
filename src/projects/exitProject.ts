// Start eviction before navigating. A late response must not move a user out of a new project.
export async function exitProject(id: string, exit: (id: string) => Promise<unknown>, remove: (id: string) => Promise<void>) {
  const origin = location.hash
  await exit(id)
  const refresh = remove(id)
  if (location.hash === origin) location.hash = '#projects'
  await refresh
}
