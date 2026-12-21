import { AlignmentType } from 'docx'
import type { Paragraph, TableCell } from 'docx'
import type { PortfolioModel } from './portfolioDocument'
import type { PageContent } from './portfolioDocxLayout'
import {
  BODY, BRICK, FAINT, INK, INK2, LINE2, MUTED, PAPER,
  border, cell, emptyLine, footer, headRow, para, run, sectionHead, singleRow,
} from './portfolioDocxLayout'

function projectMeta(model: PortfolioModel) {
  const metaCells: TableCell[] = []
  const count = (model.periodText ? 1 : 0) + (model.people.length ? 1 : 0) + (model.authorName || model.roleTokens.length ? 1 : 0) || 1
  const width = Math.floor(100 / count)
  if (model.periodText) {
    metaCells.push(cell([
      para([run('프로젝트 기간', { bold: true, size: 14, color: FAINT })], { spacing: { after: 30 } }),
      para([run(model.periodText, { size: 18, color: INK })], { spacing: { after: 0, line: 260 } }),
    ], { width }))
  }
  if (model.people.length) {
    metaCells.push(cell([
      para([run(`팀 구성 · ${model.people.length}인`, { bold: true, size: 14, color: FAINT })], { spacing: { after: 30 } }),
      ...model.people.map(person => para([run(person.name, { bold: true, size: 18, color: INK }), ...(person.me ? [run(' · 나', { size: 18, color: INK })] : [])], { spacing: { after: 0, line: 250 } })),
    ], { width }))
  }
  if (model.authorName || model.roleTokens.length) {
    metaCells.push(cell([
      para([run('내 역할', { bold: true, size: 14, color: FAINT })], { spacing: { after: 30 } }),
      para([
        ...(model.authorName ? [run(model.authorName, { bold: true, size: 18, color: INK })] : []),
        ...(model.authorName && model.roleTokens.length ? [run('  ·  ', { size: 18, color: FAINT })] : []),
        run(model.roleTokens.join(' · '), { size: 18, color: INK2 }),
      ], { spacing: { after: 0, line: 260 } }),
    ], { width }))
  }
  return singleRow(metaCells)
}

function metricsTable(model: PortfolioModel) {
  return singleRow(model.metricItems.map((item, index) => cell([
    para([run(item.label, { bold: true, size: 14, color: MUTED })], { spacing: { after: 40 } }),
    para([
      run(String(item.count).padStart(2, '0'), { bold: true, size: 34, color: index === 3 ? BRICK : INK }),
      run('건', { bold: true, size: 16, color: BRICK }),
    ], { spacing: { after: 60, line: 320 } }),
    ...item.lines.map(text => para([run(text, { size: 14, color: MUTED })], { spacing: { after: 20, line: 240 } })),
  ], { width: 25, fill: index === 3 ? 'FFF7F1' : PAPER })))
}

function caseStudyTable(model: PortfolioModel) {
  const caseCard = (no: string, title: string, body: Paragraph[]) => cell([
    para([run(no, { bold: true, color: BRICK, size: 15 }), run(`  ${title}`, { bold: true, size: 19, color: INK })], { spacing: { after: 90, line: 260 } }),
    ...body,
  ], { width: 34 })
  const backgroundBody = model.background.length
    ? model.background.map(text => para([run(text, { size: 17, color: INK2 })], { spacing: { after: 50, line: 280 } }))
    : [emptyLine('프로젝트 배경이 아직 입력되지 않았습니다.')]
  const actionBody = model.actionText
    ? [para([run(model.actionText, { size: 17, color: INK2 })], { spacing: { after: 0, line: 280 } })]
    : [emptyLine('핵심 문제와 진행 내용이 아직 입력되지 않았습니다.')]
  const resultBody = model.resultItems.length
    ? model.resultItems.map(text => para([run(`•  ${text}`, { size: 17, color: INK2 })], { spacing: { after: 50, line: 280 }, indent: { left: 180, hanging: 140 } }))
    : [emptyLine('성과 요약이 아직 입력되지 않았습니다.')]
  return singleRow([
    caseCard('01', '프로젝트 배경', backgroundBody),
    caseCard('02', '내가 맡은 핵심 문제', actionBody),
    caseCard('03', '성과 요약', resultBody),
  ])
}

function deliverablesTable(model: PortfolioModel) {
  return singleRow([cell([
    para([
      run('대표 산출물', { bold: true, size: 18, color: INK }),
      run(`   ${String(model.deliverableWorks).padStart(2, '0')} WORKS${model.fileCount > 0 ? ` · ${model.fileCount} FILES` : ''}`, { size: 14, color: FAINT }),
    ], { spacing: { after: 70, line: 250 } }),
    para(model.deliverables.flatMap((item, index) => [
      ...(index ? [run('    ', { size: 16 })] : []),
      run(`[${item.kindLabel}]`, { bold: true, size: 15, color: item.file ? BODY : BRICK }),
      run(` ${item.title}`, { size: 15, color: INK2 }),
    ]), { spacing: { after: 0, line: 270 } }),
  ], { width: 100 })])
}

export function overviewPage(model: PortfolioModel): PageContent {
  const children: PageContent = []
  children.push(headRow(
    para([
      run('T', { bold: true, color: BRICK, size: 24 }),
      run('  Teampling', { bold: true, size: 22 }),
      run('  |  Verified Portfolio', { size: 18, color: MUTED }),
    ], { spacing: { after: 60, line: 260 } }),
    para([run(`CASE STUDY · ${model.issued} 발급`, { size: 15, color: MUTED })], { alignment: AlignmentType.RIGHT, spacing: { after: 60, line: 260 } }),
  ))
  children.push(para([], { spacing: { after: 40 }, border: { bottom: border(LINE2, 6) } }))
  children.push(para([run(model.eyebrow, { bold: true, color: BRICK, size: 16 })], { spacing: { before: 200, after: 40, line: 240 } }))
  children.push(para([
    run(model.title, { bold: true, size: 40 }),
    ...(model.periodText ? [run(`  —  ${model.periodText}`, { size: 24, color: INK2 })] : []),
  ], { spacing: { before: 20, after: 100, line: 320 } }))
  for (const paragraph of model.lead) {
    children.push(para([run(paragraph, { size: 20, color: INK2 })], { spacing: { after: 80, line: 290 } }))
  }
  if (model.hasMeta) children.push(projectMeta(model))
  children.push(sectionHead('01', '기여 지표', `팀플링에 기록된 활동 데이터 기준 · ${model.issued}`))
  children.push(metricsTable(model))
  children.push(sectionHead('02', 'Case Study', '프로젝트 배경 → 내가 맡은 핵심 문제 → 성과 요약'))
  children.push(caseStudyTable(model))
  if (model.deliverables.length) children.push(deliverablesTable(model))
  children.push(footer(model.title, 'Case Study', '01'))
  return children
}
