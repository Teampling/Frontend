import {
  AlignmentType, BorderStyle, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType,
} from 'docx'
import type { IBorderOptions, IBordersOptions, ITableCellBorders, ITableBordersOptions } from 'docx'

export type PageContent = (Paragraph | Table)[]

export const FONT = { ascii: 'Malgun Gothic', eastAsia: 'Malgun Gothic', hAnsi: 'Malgun Gothic', cs: 'Malgun Gothic' }
export const INK = '1F2937'
export const INK2 = '374151'
export const BODY = '4B5563'
export const MUTED = '7A7F8C'
export const FAINT = '9CA3AF'
const LINE = 'E7E0D8'
export const LINE2 = 'DAD2C7'
export const BRICK = 'AF3C15'
export const BRICK2 = 'C2410C'
export const PAPER = 'FFFFFF'

export const run = (text: string, options: { bold?: boolean; size?: number; color?: string; italics?: boolean } = {}) =>
  new TextRun({ text, bold: options.bold, size: options.size ?? 20, color: options.color ?? INK, italics: options.italics, font: FONT })

export const para = (children: TextRun[], options: {
  spacing?: { before?: number; after?: number; line?: number }
  border?: IBordersOptions
  alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]
  indent?: { left?: number; hanging?: number }
  shading?: { fill: string; type: (typeof ShadingType)[keyof typeof ShadingType]; color: string }
  keepNext?: boolean
} = {}) => new Paragraph({ children, spacing: options.spacing, border: options.border, alignment: options.alignment, indent: options.indent, shading: options.shading, keepNext: options.keepNext })

export const border = (color = LINE, size = 4): IBorderOptions => ({ style: BorderStyle.SINGLE, size, color })
const cellMargins = { top: 90, bottom: 90, left: 120, right: 120 }
export const shade = (fill: string) => ({ fill, type: ShadingType.CLEAR, color: 'auto' })

export const cell = (children: Paragraph[], options: {
  width?: number; fill?: string; borders?: ITableCellBorders
} = {}) => new TableCell({
  children,
  width: options.width !== undefined ? { size: options.width, type: WidthType.PERCENTAGE } : undefined,
  shading: shade(options.fill ?? PAPER),
  margins: cellMargins,
  verticalAlign: VerticalAlign.TOP,
  borders: options.borders ?? { top: border(), bottom: border(), left: border(), right: border() },
})

export const table = (rows: TableRow[], options: { borders?: ITableBordersOptions } = {}) =>
  new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
    borders: options.borders ?? { top: border(), bottom: border(), left: border(), right: border(), insideHorizontal: border(), insideVertical: border() },
  })

export function singleRow(children: TableCell[]) {
  return table([new TableRow({ cantSplit: true, children })])
}

const noneBorder: IBorderOptions = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const noCellBorders: ITableCellBorders = { top: noneBorder, bottom: noneBorder, left: noneBorder, right: noneBorder }
const noBorders: ITableBordersOptions = { top: noneBorder, bottom: noneBorder, left: noneBorder, right: noneBorder, insideHorizontal: noneBorder, insideVertical: noneBorder }

// A small 2-cell borderless header row: left title, right note.
export const headRow = (left: Paragraph, right?: Paragraph, leftWidth = 55) => table([
  new TableRow({ children: [
    new TableCell({ width: { size: leftWidth, type: WidthType.PERCENTAGE }, borders: noCellBorders, margins: { top: 0, bottom: 60, left: 0, right: 80 }, children: [left] }),
    ...(right ? [new TableCell({ width: { size: 100 - leftWidth, type: WidthType.PERCENTAGE }, borders: noCellBorders, margins: { top: 0, bottom: 60, left: 80, right: 0 }, children: [right] })] : []),
  ] }),
], { borders: noBorders })

export const sectionHead = (no: string, title: string, note?: string) => headRow(
  para([run(no, { bold: true, color: BRICK, size: 18 }), run(`  ${title}`, { bold: true, size: 24 })], { spacing: { before: 220, after: 80, line: 260 } }),
  note ? para([run(note, { size: 15, color: MUTED })], { alignment: AlignmentType.RIGHT, spacing: { before: 220, after: 80, line: 260 } }) : undefined,
)

export const emptyLine = (text: string) => para([run(text, { size: 16, color: FAINT, italics: true })], { spacing: { after: 0, line: 260 } })

export const footer = (title: string, text: string, page: '01' | '02' | '03') => para(
  [run(`${title}   ·   Teampling Verified Portfolio · ${text}   ·   ${page} / 03`, { size: 14, color: MUTED })],
  { spacing: { before: 260, after: 0, line: 240 }, border: { top: border(LINE, 6) } },
)
