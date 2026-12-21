import { AlignmentType, BorderStyle, TableCell, TableRow, WidthType } from 'docx'
import type { Paragraph } from 'docx'
import type { Tone } from './caseStudy'
import type { ContributionItem, CorrectionNote, OfflineCardItem, PortfolioModel } from './portfolioDocument'
import type { PageContent } from './portfolioDocxLayout'
import {
  BODY, BRICK, BRICK2, FAINT, INK, INK2, LINE2, MUTED,
  border, cell, emptyLine, footer, headRow, para, run, shade, singleRow, table,
} from './portfolioDocxLayout'

const HEAD_BG = 'F6F1EB'
const GREEN = '166534'
const NAVY = '1E293B'
const AMBER = 'FDBA74'

function toneColor(tone: Tone) {
  if (tone === 'ok') return GREEN
  if (tone === 'wait' || tone === 'fix') return BRICK2
  return MUTED
}

function correctionNote(note: CorrectionNote, after: number) {
  return para([
    run(`${note.who} · ${note.status}  `, { bold: true, size: 14, color: BRICK2 }),
    run(`“${note.quote}”`, { size: 15, color: INK2 }),
  ], { spacing: { after, line: 250 }, shading: shade('FDF5EF') })
}

function pageHeader(title: string, no: '02' | '03', heading: string) {
  return headRow(
    para([run(no, { bold: true, color: BRICK, size: 17 }), run(`  ${heading}`, { bold: true, size: 20 })], { spacing: { after: 60, line: 260 } }),
    para([run(title, { size: 15, color: MUTED })], { alignment: AlignmentType.RIGHT, spacing: { after: 60, line: 260 } }),
  )
}

function contributionCard(item: ContributionItem) {
  const left: Paragraph[] = [
    para([
      run(item.idx, { bold: true, color: BRICK, size: 15 }),
      run(`  ${item.title}`, { bold: true, size: 22, color: INK }),
      run(`   [${item.badge}]`, { bold: true, size: 15, color: toneColor(item.tone) }),
    ], { spacing: { after: 50, line: 280 } }),
    para([
      run(`담당 ${item.owner} · 구분 ${item.kindLabel}`, { size: 14, color: MUTED }),
      ...(item.isOffline ? [run(` · 확인자 ${item.reviewer} · v${item.version}`, { size: 14, color: MUTED })] : []),
      ...(item.stateText && !item.isOffline ? [run(` · 작업 상태 ${item.stateText}`, { size: 14, color: MUTED })] : []),
    ], { spacing: { after: 80, line: 240 } }),
    para([
      run(`[${item.tag}]  `, { bold: true, size: 15, color: BRICK }),
      run(item.summary || item.fallbackSummary, { size: 18, color: INK2 }),
    ], { spacing: { after: 60, line: 280 } }),
    para([
      run(`[${item.answerTag}]  `, { bold: true, size: 15, color: BRICK }),
      run(item.answerText, { size: 18, color: INK2 }),
    ], { spacing: { after: 70, line: 280 } }),
    para([
      run(`${item.kindLabel} · ${item.title}`, { size: 14, color: BODY }),
      ...(item.isOffline ? [run(` · v${item.version} 기록 버전`, { size: 14, color: BRICK2 })] : []),
    ], { spacing: { after: item.linkline || item.correction ? 60 : 0, line: 240 } }),
    ...(item.linkline ? [para([run(item.linkline, { size: 15, color: BODY })], { spacing: { after: item.correction ? 60 : 0, line: 250 } })] : []),
    ...(item.correction ? [correctionNote(item.correction, 0)] : []),
  ]
  const right: Paragraph[] = item.stats.flatMap(stat => [
    para([
      run(stat.value, { bold: true, size: 18, color: BRICK }),
      run(`  ${stat.label}`, { size: 13, color: MUTED }),
    ], { spacing: { after: 20, line: 250 } }),
    ...(stat.caption ? [para([run(stat.caption, { size: 12, color: FAINT })], { spacing: { after: 60, line: 230 } })] : []),
  ])
  return singleRow([cell(left, { width: 74 }), cell(right, { width: 26, fill: 'FBF9F6' })])
}

export function contributionsPage(model: PortfolioModel): PageContent {
  const children: PageContent = [
    pageHeader(model.title, '02', '핵심 기여 상세'),
    para([], { spacing: { after: 40 }, border: { bottom: border(LINE2, 6) } }),
    para([run(`SELECTED CONTRIBUTIONS · 01 — ${String(model.chosenCount).padStart(2, '0')}`, { bold: true, color: BRICK, size: 15 })], { spacing: { before: 180, after: 30, line: 240 } }),
    para([run('핵심 기여 상세', { bold: true, size: 32 })], { spacing: { after: 50, line: 300 } }),
    para([run('단순한 제목 나열이 아니라 문제 → 해결 → 실제 산출물 → 동료 리뷰의 기록을 한 카드에 연결했습니다.', { size: 16, color: MUTED })], { spacing: { after: 140, line: 260 } }),
  ]
  for (const item of model.contributions) {
    children.push(contributionCard(item))
    children.push(para([], { spacing: { after: 140 } }))
  }
  children.push(footer(model.title, 'Selected Contributions', '02'))
  return children
}

function offlineCard(item: OfflineCardItem) {
  return singleRow([cell([
    para([
      run(item.confirmed ? `✓ ${item.badge}` : item.badge, { bold: true, size: 14, color: toneColor(item.tone) }),
      run(`   ${item.topText}`, { size: 13, color: MUTED }),
    ], { spacing: { after: 40, line: 240 } }),
    para([run(item.title, { bold: true, size: 19, color: INK })], { spacing: { after: 40, line: 260 } }),
    para([run(item.summary || ' ', { size: 17, color: INK2 })], { spacing: { after: item.correction ? 60 : 80, line: 270 } }),
    ...(item.correction ? [correctionNote(item.correction, 70)] : []),
    para([
      run(`확인자 ${item.reviewer}  ·  버전 v${item.version}`, { size: 13, color: MUTED }),
    ], { spacing: { after: 0, line: 230 }, border: { top: border(LINE2, 4) } }),
  ], { width: 100 })])
}

function reviewTable(model: PortfolioModel) {
  const reviewRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        cell([para([run('할 일·산출물', { bold: true, size: 13, color: MUTED })], { spacing: { after: 0, line: 230 } })], { width: 46, fill: HEAD_BG }),
        cell([para([run('관계', { bold: true, size: 13, color: MUTED })], { spacing: { after: 0, line: 230 } })], { width: 22, fill: HEAD_BG }),
        cell([para([run('승인·검토 결과', { bold: true, size: 13, color: MUTED })], { spacing: { after: 0, line: 230 } })], { width: 32, fill: HEAD_BG }),
      ],
    }),
    ...model.reviews.map(row => new TableRow({
      cantSplit: true,
      children: [
        cell([
          para([run(row.title, { bold: true, size: 16, color: INK })], { spacing: { after: 20, line: 250 } }),
          para([run(row.sub, { size: 14, color: FAINT })], { spacing: { after: 0, line: 230 } }),
        ], { width: 46 }),
        cell([para([run(row.relation, { size: 15, color: INK2 })], { spacing: { after: 0, line: 250 } })], { width: 22 }),
        cell([
          para([run(row.status, { bold: true, size: 15, color: toneColor(row.tone) })], { spacing: { after: 20, line: 250 } }),
          para([run(row.detail, { size: 14, color: MUTED })], { spacing: { after: 0, line: 230 } }),
        ], { width: 32 }),
      ],
    })),
  ]
  if (!model.reviews.length) {
    reviewRows.push(new TableRow({ cantSplit: true, children: [
      cell([emptyLine('선택한 기록에 대한 동료 검토 이력이 없습니다.')], { width: 46 }),
      cell([emptyLine('—')], { width: 22 }),
      cell([emptyLine('—')], { width: 32 }),
    ] }))
  }
  return table(reviewRows)
}

function verificationBanner(model: PortfolioModel) {
  const white = { size: 17, color: 'F3F4F6' }
  const soft = { size: 15, color: 'D1D5DB' }
  const dim = { size: 14, color: '9CA3AF' }
  const edge = { style: BorderStyle.NONE, size: 0, color: NAVY }
  const borders = { top: edge, bottom: edge, left: edge, right: edge }
  return table([new TableRow({
    cantSplit: true,
    children: [new TableCell({
      width: { size: 100, type: WidthType.PERCENTAGE },
      shading: shade(NAVY),
      margins: { top: 180, bottom: 180, left: 200, right: 200 },
      borders,
      children: [
        para([run('T  ·  VERIFIED', { bold: true, size: 14, color: AMBER })], { spacing: { after: 50, line: 240 } }),
        para([
          run('Teampling Verified Portfolio', { bold: true, size: 26, color: 'FFFFFF' }),
          run('    팀플링 검증 포트폴리오', { size: 15, color: AMBER }),
        ], { spacing: { after: 70, line: 300 } }),
        para([run(model.verification.paragraph, white)], { spacing: { after: 80, line: 270 } }),
        para([
          run(`PROJECT ID ${model.verification.projectId}`, dim),
          run(`    |    발급일 ${model.verification.issued}`, dim),
          run('    |    teampling.kro.kr', dim),
        ], { spacing: { after: 120, line: 240 } }),
        ...model.verification.steps.map(step => para([
          run(`${step.no}  `, { bold: true, size: 14, color: AMBER }),
          run(`${step.label}  `, { bold: true, size: 15, color: 'FFFFFF' }),
          run(step.detail, soft),
        ], { spacing: { after: 40, line: 250 } })),
      ],
    })],
  })], { borders: { ...borders, insideHorizontal: edge, insideVertical: edge } })
}

export function historyPage(model: PortfolioModel): PageContent {
  const children: PageContent = [
    pageHeader(model.title, '03', '협업 이력 & 검증 기록'),
    para([], { spacing: { after: 40 }, border: { bottom: border(LINE2, 6) } }),
    para([run('COLLABORATION HISTORY · VERIFIED RECORDS', { bold: true, color: BRICK, size: 15 })], { spacing: { before: 180, after: 30, line: 240 } }),
    para([run('협업 이력 & 검증', { bold: true, size: 30 })], { spacing: { after: 50, line: 300 } }),
    para([run('선택한 기여 기록의 오프라인 확인과 동료 검토 · 승인 상태를 시간 순서로 정리했습니다.', { size: 16, color: MUTED })], { spacing: { after: 120, line: 260 } }),
    para([
      run('오프라인·회의 기여', { bold: true, size: 19, color: INK }),
      run(`   ${model.offlineCountText}`, { size: 14, color: MUTED }),
    ], { spacing: { before: 120, after: 80, line: 260 } }),
  ]
  if (model.offline.length) {
    for (const item of model.offline) {
      children.push(offlineCard(item))
      children.push(para([], { spacing: { after: 120 } }))
    }
  } else {
    children.push(singleRow([cell([emptyLine(model.offlineEmptyText)], { width: 100 })]))
    children.push(para([], { spacing: { after: 80 } }))
  }
  children.push(para([
    run('동료 검토·승인 이력', { bold: true, size: 19, color: INK }),
    run(`   ${model.reviewCountText}`, { size: 14, color: MUTED }),
  ], { spacing: { before: 140, after: 80, line: 260 } }))
  children.push(reviewTable(model))
  children.push(para([], { spacing: { after: 120 } }))
  children.push(verificationBanner(model))
  children.push(footer(model.title, 'Timeline & Records', '03'))
  return children
}
