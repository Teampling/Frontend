import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as routes from '../src/coordination/routes.ts'

const page = readFileSync(new URL('../src/projects/ProjectPage.tsx', import.meta.url), 'utf8')
test('project overview and navigation no longer expose the removed composer or team tab', () => {
  assert.doesNotMatch(page, /ProgressShare|팀방에 보낼 글|팀 작업|CoordinationPage/)
})
test('historical links lead to real destinations and do not confuse request IDs with work IDs', () => {
  assert.equal(routes.legacyDestination('p','portfolio','contribution'), '#account/portfolio/p/contribution')
  assert.equal(routes.legacyDestination('p','help','w'), '#project/p/work/w/compose')
  assert.equal(routes.legacyDestination('p','inbox','request'), '#project/p/requests/request')
  assert.equal(routes.legacyDestination('p','dependencies'), '#project/p/work')
  assert.equal(routes.legacyDestination('p'), '#project/p/work')
})
