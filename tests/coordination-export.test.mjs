import test from 'node:test'
import assert from 'node:assert/strict'
import { selectedEvidence } from '../src/coordination/evidence.ts'

test('preview and PDF strip contact details and private links embedded in Korean text', () => {
  const rows = [{
    id: 'row', title: '조사 결과 담당:홍길동@팀플링.kr 010-1234-5678 010)1234-5678 (02) 123-4567',
    summary: '자료: /api/private 링크:192.168.1.1:8080/path 참고:localhost:3000/private 소개 user+test@team.test',
  }]
  assert.deepEqual(selectedEvidence(rows, new Set(['row'])), [
    { id: 'row', title: '조사 결과 담당:', summary: '자료: 링크: 참고: 소개' },
  ])
})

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