import test from 'node:test'
import assert from 'node:assert/strict'
import { parts, recentNotices, assignment, shiftDay, rankProjects, workIsRelevant } from '../src/shared/studio.ts'

test('merge newest notices independently of project order and handle missing dates', () => {
  const rows = ['2026-12-10',undefined,'2026-12-13','2026-12-11','2026-12-12'].map((created_at,i)=>({projectId:String(i),notice:{id:String(i),created_at}}))
  for (const input of [rows, [...rows].reverse()]) assert.deepEqual(recentNotices(input).map(r=>r.projectId), ['2','4','3','0'])
})
test('only safe web links; preserve trailing punctuation and balanced parentheses', () => {
  const s = 'https://example.org/a_(b). 와 https://테스트.kr/1), javascript:alert(1) https://foo:bar@evil.example'
  assert.deepEqual(parts(s).filter(i=>i.href).map(i=>i.text), ['https://example.org/a_(b)','https://테스트.kr/1'])
  assert.equal(parts(s).map(i=>i.text).join(''),s)
})
test('assigned wins when author is also a collaborator; no duplicates', () => {
  const t={author_id:'a',assignee_ids:['a','b']}
  assert.equal(assignment(t,'a'),'mine')
  assert.equal(assignment({...t,assignee_ids:['b']},'a'),'sent')
  assert.equal(assignment({...t,assignee_ids:[]},'a'),'unassigned')
  assert.equal(assignment(t,'c'),null)
})
test('fallback personal feed retains pending reviews but not resolved review-only tasks', () => {
  const review = { author_id: 'b', reviewer_id: 'a', review_status: 'requested', assignee_ids: ['c'] }
  assert.equal(workIsRelevant(review, 'a'), true)
  assert.equal(workIsRelevant({ ...review, review_status: 'approved' }, 'a'), false)
  assert.equal(workIsRelevant(review, 'c'), true)
  assert.equal(workIsRelevant(review, 'd'), false)
})
test('week changes cross year boundaries and pins precede recent projects', () => {
  assert.equal(shiftDay('2026-12-31',1),'2027-01-01')
  const p = [{id:'a'},{id:'b',favorite:true},{id:'c'}]
  assert.deepEqual(rankProjects(p,['c','b']).map(t=>t.id),['b','c','a'])
})
