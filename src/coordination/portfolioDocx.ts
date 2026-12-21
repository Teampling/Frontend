import { Document, Packer, PageBreak, Paragraph } from 'docx'
import type { PortfolioModel } from './portfolioDocument'
import { FONT, INK } from './portfolioDocxLayout'
import { overviewPage } from './portfolioDocxOverview'
import { contributionsPage, historyPage } from './portfolioDocxRecords'

export function createPortfolioDocx(model: PortfolioModel) {
  const children = [
    ...overviewPage(model),
    new Paragraph({ children: [new PageBreak()] }),
    ...contributionsPage(model),
    new Paragraph({ children: [new PageBreak()] }),
    ...historyPage(model),
  ]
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
