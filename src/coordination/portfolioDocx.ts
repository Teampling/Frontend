import {
  AlignmentType, BorderStyle, Document, Packer, PageBreak, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType,
} from 'docx'
import type { IBorderOptions, IBordersOptions, ITableCellBorders, ITableBordersOptions } from 'docx'
import type { PortfolioModel } from './portfolioDocument'

const FONT = { ascii: 'Malgun Gothic', eastAsia: 'Malgun Gothic', hAnsi: 'Malgun Gothic', cs: 'Malgun Gothic' }
const INK = '1F2937'
const INK2 = '374151'
const BODY = '4B5563'
const MUTED = '7A7F8C'
const FAINT = '9CA3AF'
const LINE = 'E7E0D8'
const LINE2 = 'DAD2C7'
const BRICK = 'AF3C15'
const BRICK2 = 'C2410C'
const PAPER = 'FFFFFF'
const HEAD_BG = 'F6F1EB'
const GREEN = '166534'
const NAVY = '1E293B'
const AMBER = 'FDBA74'

function toneColor(tone: string) {
  if (tone === 'ok') return GREEN
  if (tone === 'wait' || tone === 'fix') return BRICK2
  return MUTED
}

export function createPortfolioDocx(model: PortfolioModel) {
  const run = (text: string, options: { bold?: boolean; size?: number; color?: string; italics?: boolean } = {}) =>
    new TextRun({ text, bold: options.bold, size: options.size ?? 20, color: options.color ?? INK, italics: options.italics, font: FONT })

  const para = (children: TextRun[], options: {
    spacing?: { before?: number; after?: number; line?: number }
    border?: IBordersOptions
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]
    indent?: { left?: number; hanging?: number }
    shading?: { fill: string; type: (typeof ShadingType)[keyof typeof ShadingType]; color: string }
    keepNext?: boolean
  } = {}) => new Paragraph({ children, spacing: options.spacing, border: options.border, alignment: options.alignment, indent: options.indent, shading: options.shading, keepNext: options.keepNext })

  const border = (color = LINE, size = 4): IBorderOptions => ({ style: BorderStyle.SINGLE, size, color })
  const cellMargins = { top: 90, bottom: 90, left: 120, right: 120 }
  const shade = (fill: string) => ({ fill, type: ShadingType.CLEAR, color: 'auto' })

  const cell = (children: Paragraph[], options: {
    width?: number; fill?: string; borders?: ITableCellBorders
  } = {}) => new TableCell({
    children,
    width: options.width !== undefined ? { size: options.width, type: WidthType.PERCENTAGE } : undefined,
    shading: shade(options.fill ?? PAPER),
    margins: cellMargins,
    verticalAlign: VerticalAlign.TOP,
    borders: options.borders ?? { top: border(), bottom: border(), left: border(), right: border() },
  })

  const table = (rows: TableRow[], options: { borders?: ITableBordersOptions } = {}) =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows,
      borders: options.borders ?? { top: border(), bottom: border(), left: border(), right: border(), insideHorizontal: border(), insideVertical: border() },
    })

  const noneBorder: IBorderOptions = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
  const noCellBorders: ITableCellBorders = { top: noneBorder, bottom: noneBorder, left: noneBorder, right: noneBorder }
  const noBorders: ITableBordersOptions = { top: noneBorder, bottom: noneBorder, left: noneBorder, right: noneBorder, insideHorizontal: noneBorder, insideVertical: noneBorder }

  // A small 2-cell borderless header row: left title, right note.
  const headRow = (left: Paragraph, right?: Paragraph, leftWidth = 55) => table([
    new TableRow({ children: [
      new TableCell({ width: { size: leftWidth, type: WidthType.PERCENTAGE }, borders: noCellBorders, margins: { top: 0, bottom: 60, left: 0, right: 80 }, children: [left] }),
      ...(right ? [new TableCell({ width: { size: 100 - leftWidth, type: WidthType.PERCENTAGE }, borders: noCellBorders, margins: { top: 0, bottom: 60, left: 80, right: 0 }, children: [right] })] : []),
    ] }),
  ], { borders: noBorders })

  const sectionHead = (no: string, title: string, note?: string) => headRow(
    para([run(no, { bold: true, color: BRICK, size: 18 }), run(`  ${title}`, { bold: true, size: 24 })], { spacing: { before: 220, after: 80, line: 260 } }),
    note ? para([run(note, { size: 15, color: MUTED })], { alignment: AlignmentType.RIGHT, spacing: { before: 220, after: 80, line: 260 } }) : undefined,
  )

  const footer = (text: string) => para(
    [run(`${model.title}   ·   ${text}   ·   ${text.endsWith('Timeline & Records') ? '03' : text.endsWith('Selected Contributions') ? '02' : '01'} / 03`, { size: 14, color: MUTED })],
    { spacing: { before: 260, after: 0, line: 240 }, border: { top: border(LINE, 6) } },
  )

  const children: (Paragraph | Table)[] = []

  // ================= PAGE 1 — 개요 · 기여 지표 · Case Study =================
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

  if (model.hasMeta) {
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
    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [new TableRow({ cantSplit: true, children: metaCells })],
      borders: { top: border(), bottom: border(), left: border(), right: border(), insideHorizontal: border(), insideVertical: border() },
    }))
  }

  children.push(sectionHead('01', '기여 지표', `팀플링에 기록된 활동 데이터 기준 · ${model.issued}`))
  children.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({
      cantSplit: true,
      children: model.metricItems.map((item, index) => cell([
        para([run(item.label, { bold: true, size: 14, color: MUTED })], { spacing: { after: 40 } }),
        para([
          run(String(item.count).padStart(2, '0'), { bold: true, size: 34, color: index === 3 ? BRICK : INK }),
          run('건', { bold: true, size: 16, color: BRICK }),
        ], { spacing: { after: 60, line: 320 } }),
        ...item.lines.map(text => para([run(text, { size: 14, color: MUTED })], { spacing: { after: 20, line: 240 } })),
      ], { width: 25, fill: index === 3 ? 'FFF7F1' : PAPER })),
    })],
    borders: { top: border(), bottom: border(), left: border(), right: border(), insideHorizontal: border(), insideVertical: border() },
  }))

  children.push(sectionHead('02', 'Case Study', '프로젝트 배경 → 내가 맡은 핵심 문제 → 성과 요약'))
  const caseCard = (no: string, title: string, body: Paragraph[]) => cell([
    para([run(no, { bold: true, color: BRICK, size: 15 }), run(`  ${title}`, { bold: true, size: 19, color: INK })], { spacing: { after: 90, line: 260 } }),
    ...body,
  ], { width: 34 })
  const emptyLine = (text: string) => para([run(text, { size: 16, color: FAINT, italics: true })], { spacing: { after: 0, line: 260 } })
  const backgroundBody = model.background.length
    ? model.background.map(text => para([run(text, { size: 17, color: INK2 })], { spacing: { after: 50, line: 280 } }))
    : [emptyLine('프로젝트 배경이 아직 입력되지 않았습니다.')]
  const actionBody = model.actionText
    ? [para([run(model.actionText, { size: 17, color: INK2 })], { spacing: { after: 0, line: 280 } })]
    : [emptyLine('핵심 문제와 진행 내용이 아직 입력되지 않았습니다.')]
  const resultBody = model.resultItems.length
    ? model.resultItems.map(text => para([run(`•  ${text}`, { size: 17, color: INK2 })], { spacing: { after: 50, line: 280 }, indent: { left: 180, hanging: 140 } }))
    : [emptyLine('성과 요약이 아직 입력되지 않았습니다.')]
  children.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({
      cantSplit: true,
      children: [
        caseCard('01', '프로젝트 배경', backgroundBody),
        caseCard('02', '내가 맡은 핵심 문제', actionBody),
        caseCard('03', '성과 요약', resultBody),
      ],
    })],
    borders: { top: border(), bottom: border(), left: border(), right: border(), insideHorizontal: border(), insideVertical: border() },
  }))

  if (model.deliverables.length) {
    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [new TableRow({
        cantSplit: true,
        children: [cell([
          para([
            run('대표 산출물', { bold: true, size: 18, color: INK }),
            run(`   ${String(model.deliverableWorks).padStart(2, '0')} WORKS${model.fileCount > 0 ? ` · ${model.fileCount} FILES` : ''}`, { size: 14, color: FAINT }),
          ], { spacing: { after: 70, line: 250 } }),
          para(model.deliverables.flatMap((item, index) => [
            ...(index ? [run('    ', { size: 16 })] : []),
            run(`[${item.kindLabel}]`, { bold: true, size: 15, color: item.file ? BODY : BRICK }),
            run(` ${item.title}`, { size: 15, color: INK2 }),
          ]), { spacing: { after: 0, line: 270 } }),
        ], { width: 100 })],
      })],
      borders: { top: border(), bottom: border(), left: border(), right: border(), insideHorizontal: border(), insideVertical: border() },
    }))
  }
  children.push(footer('Teampling Verified Portfolio · Case Study'))
  children.push(new Paragraph({ children: [new PageBreak()] }))

  // ================= PAGE 2 — 핵심 기여 상세 =================
  children.push(headRow(
    para([run('02', { bold: true, color: BRICK, size: 17 }), run('  핵심 기여 상세', { bold: true, size: 20 })], { spacing: { after: 60, line: 260 } }),
    para([run(model.title, { size: 15, color: MUTED })], { alignment: AlignmentType.RIGHT, spacing: { after: 60, line: 260 } }),
  ))
  children.push(para([], { spacing: { after: 40 }, border: { bottom: border(LINE2, 6) } }))
  children.push(para([run(`SELECTED CONTRIBUTIONS · 01 — ${String(model.chosenCount).padStart(2, '0')}`, { bold: true, color: BRICK, size: 15 })], { spacing: { before: 180, after: 30, line: 240 } }))
  children.push(para([run('핵심 기여 상세', { bold: true, size: 32 })], { spacing: { after: 50, line: 300 } }))
  children.push(para([run('단순한 제목 나열이 아니라 문제 → 해결 → 실제 산출물 → 동료 리뷰의 기록을 한 카드에 연결했습니다.', { size: 16, color: MUTED })], { spacing: { after: 140, line: 260 } }))

  for (const item of model.contributions) {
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
      ...(item.correction ? [para([
        run(`${item.correction.who} · ${item.correction.status}  `, { bold: true, size: 14, color: BRICK2 }),
        run(`“${item.correction.quote}”`, { size: 15, color: INK2 }),
      ], { spacing: { after: 0, line: 250 }, shading: shade('FDF5EF') })] : []),
    ]
    const right: Paragraph[] = item.stats.flatMap(stat => [
      para([
        run(stat.value, { bold: true, size: 18, color: BRICK }),
        run(`  ${stat.label}`, { size: 13, color: MUTED }),
      ], { spacing: { after: 20, line: 250 } }),
      ...(stat.caption ? [para([run(stat.caption, { size: 12, color: FAINT })], { spacing: { after: 60, line: 230 } })] : []),
    ])
    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [new TableRow({
        cantSplit: true,
        children: [
          cell(left, { width: 74 }),
          cell(right, { width: 26, fill: 'FBF9F6' }),
        ],
      })],
      borders: { top: border(), bottom: border(), left: border(), right: border(), insideHorizontal: border(), insideVertical: border() },
    }))
    children.push(para([], { spacing: { after: 140 } }))
  }
  children.push(footer('Teampling Verified Portfolio · Selected Contributions'))
  children.push(new Paragraph({ children: [new PageBreak()] }))

  // ================= PAGE 3 — 협업 이력 & 검증 배너 =================
  children.push(headRow(
    para([run('03', { bold: true, color: BRICK, size: 17 }), run('  협업 이력 & 검증 기록', { bold: true, size: 20 })], { spacing: { after: 60, line: 260 } }),
    para([run(model.title, { size: 15, color: MUTED })], { alignment: AlignmentType.RIGHT, spacing: { after: 60, line: 260 } }),
  ))
  children.push(para([], { spacing: { after: 40 }, border: { bottom: border(LINE2, 6) } }))
  children.push(para([run('COLLABORATION HISTORY · VERIFIED RECORDS', { bold: true, color: BRICK, size: 15 })], { spacing: { before: 180, after: 30, line: 240 } }))
  children.push(para([run('협업 이력 & 검증', { bold: true, size: 30 })], { spacing: { after: 50, line: 300 } }))
  children.push(para([run('선택한 기여 기록의 오프라인 확인과 동료 검토 · 승인 상태를 시간 순서로 정리했습니다.', { size: 16, color: MUTED })], { spacing: { after: 120, line: 260 } }))

  children.push(para([
    run('오프라인·회의 기여', { bold: true, size: 19, color: INK }),
    run(`   ${model.offlineCountText}`, { size: 14, color: MUTED }),
  ], { spacing: { before: 120, after: 80, line: 260 } }))
  if (model.offline.length) {
    for (const item of model.offline) {
      children.push(new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [new TableRow({
          cantSplit: true,
          children: [cell([
            para([
              run(item.confirmed ? `✓ ${item.badge}` : item.badge, { bold: true, size: 14, color: toneColor(item.tone) }),
              run(`   ${item.topText}`, { size: 13, color: MUTED }),
            ], { spacing: { after: 40, line: 240 } }),
            para([run(item.title, { bold: true, size: 19, color: INK })], { spacing: { after: 40, line: 260 } }),
            para([run(item.summary || ' ', { size: 17, color: INK2 })], { spacing: { after: item.correction ? 60 : 80, line: 270 } }),
            ...(item.correction ? [para([
              run(`${item.correction.who} · ${item.correction.status}  `, { bold: true, size: 14, color: BRICK2 }),
              run(`“${item.correction.quote}”`, { size: 15, color: INK2 }),
            ], { spacing: { after: 70, line: 250 }, shading: shade('FDF5EF') })] : []),
            para([
              run(`확인자 ${item.reviewer}  ·  버전 v${item.version}`, { size: 13, color: MUTED }),
            ], { spacing: { after: 0, line: 230 }, border: { top: border(LINE2, 4) } }),
          ], { width: 100 })],
        })],
        borders: { top: border(), bottom: border(), left: border(), right: border(), insideHorizontal: border(), insideVertical: border() },
      }))
      children.push(para([], { spacing: { after: 120 } }))
    }
  } else {
    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [new TableRow({ cantSplit: true, children: [cell([emptyLine(model.offlineEmptyText)], { width: 100 })] })],
      borders: { top: border(), bottom: border(), left: border(), right: border(), insideHorizontal: border(), insideVertical: border() },
    }))
    children.push(para([], { spacing: { after: 80 } }))
  }

  children.push(para([
    run('동료 검토·승인 이력', { bold: true, size: 19, color: INK }),
    run(`   ${model.reviewCountText}`, { size: 14, color: MUTED }),
  ], { spacing: { before: 140, after: 80, line: 260 } }))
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
  children.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: reviewRows,
    borders: { top: border(), bottom: border(), left: border(), right: border(), insideHorizontal: border(), insideVertical: border() },
  }))

  // Verification banner (navy box)
  const white = { size: 17, color: 'F3F4F6' }
  const soft = { size: 15, color: 'D1D5DB' }
  const dim = { size: 14, color: '9CA3AF' }
  children.push(para([], { spacing: { after: 120 } }))
  children.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({
      cantSplit: true,
      children: [new TableCell({
        width: { size: 100, type: WidthType.PERCENTAGE },
        shading: shade(NAVY),
        margins: { top: 180, bottom: 180, left: 200, right: 200 },
        borders: { top: { style: BorderStyle.NONE, size: 0, color: NAVY }, bottom: { style: BorderStyle.NONE, size: 0, color: NAVY }, left: { style: BorderStyle.NONE, size: 0, color: NAVY }, right: { style: BorderStyle.NONE, size: 0, color: NAVY } },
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
    })],
    borders: { top: { style: BorderStyle.NONE, size: 0, color: NAVY }, bottom: { style: BorderStyle.NONE, size: 0, color: NAVY }, left: { style: BorderStyle.NONE, size: 0, color: NAVY }, right: { style: BorderStyle.NONE, size: 0, color: NAVY }, insideHorizontal: { style: BorderStyle.NONE, size: 0, color: NAVY }, insideVertical: { style: BorderStyle.NONE, size: 0, color: NAVY } },
  }))
  children.push(footer('Teampling Verified Portfolio · Timeline & Records'))

  return new Document({
    creator: 'Teampling',
    title: model.title,
    description: 'Teampling Verified Portfolio Case Study',
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 19, color: INK },
          paragraph: { spacing: { line: 270 } },
        },
      },
    },
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 680, bottom: 680, left: 850, right: 850 },
        },
      },
      children,
    }],
  })
}

export function portfolioDocxName(model: PortfolioModel) {
  const safe = model.title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'portfolio'
  return `${safe}_Teampling_포트폴리오.docx`
}

export async function buildPortfolioDocxBlob(model: PortfolioModel): Promise<Blob> {
  return Packer.toBlob(createPortfolioDocx(model))
}

export async function savePortfolioDocx(model: PortfolioModel) {
  const blob = await buildPortfolioDocxBlob(model)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = portfolioDocxName(model)
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
