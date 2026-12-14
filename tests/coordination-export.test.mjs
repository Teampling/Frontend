import test from 'node:test'
import assert from 'node:assert/strict'
import { selectedEvidence } from '../src/coordination/evidence.ts'

test('exports only selected evidence and omits raw links and private notes', () => {
  const rows = [
    { id: 'a', title: '설계 https://private.test/path', summary: '작업 완료', url: 'https://private.test', note: '비공개' },
    { id: 'b', title: '미선택', summary: '작업 작성' },
  ]
  assert.deepEqual(selectedEvidence(rows, new Set(['a'])), [{ id: 'a', title: '설계', summary: '작업 완료' }])
})

test('removes links pasted as Markdown, relative paths, and hostnames', () => {
  const rows = [{
    id: 'report', title: '[문서](https://private.test/x)',
    summary: '검토 완료 /api/private //team.local/path team.internal/file user@team.test',
  }]
  assert.deepEqual(selectedEvidence(rows, new Set(['report'])), [
    { id: 'report', title: '문서', summary: '검토 완료' },
  ])
})
