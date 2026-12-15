const types: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', pdf: 'application/pdf',
}
export const attachmentAccept = [...new Set(Object.values(types))].join(',')
export const attachmentLimit = 10 * 1024 * 1024
export const attachmentHelp = 'PNG, JPEG, WebP, 정적 PDF · 파일당 최대 10 MiB'

export function attachmentMime(name: string) {
  const dot = name.lastIndexOf('.')
  if (dot < 0) return undefined
  const extension = name.slice(dot + 1).toLowerCase()
  return Object.hasOwn(types, extension) ? types[extension] : undefined
}

export function attachmentError(file: Pick<File, 'name' | 'type' | 'size'>) {
  const expected = attachmentMime(file.name)
  if (!expected || (file.type && file.type !== 'application/octet-stream' && file.type !== expected)) {
    return '지원하지 않는 파일 형식이에요. PPTX, HWPX 등은 PDF로 저장하거나 결과 링크를 등록해 주세요.'
  }
  if (file.size > attachmentLimit) return '파일당 최대 10 MiB까지 첨부할 수 있어요. 더 큰 파일은 결과 링크로 등록해 주세요.'
  if (!file.size) return '빈 파일은 첨부할 수 없어요. 다른 파일을 선택해 주세요.'
  return ''
}

export function stageAttachment(file: File) {
  const error = attachmentError(file)
  return { file: error ? undefined : file, error }
}

export async function publishAttachmentDraft(file: File | undefined, publish: (file: File) => Promise<boolean>) {
  return !!file && !attachmentError(file) && await publish(file)
}

// The server validates the full upload. This check catches common unsupported PDFs before transfer.
const interactivePdf = /\/(?:JS|JavaScript|AA|OpenAction|Launch|EmbeddedFile|Filespec|FileAttachment|AcroForm|XFA|RichMedia|Movie|Sound|Rendition|SubmitForm|ImportData|GoToR|GoToE|URI|Encrypt|ObjStm|3D)(?=[\x00\s()<>\[\]{}/%]|$)/i

export async function pdfPreflight(file: Blob) {
  const text = await file.text()
  const decoded = text.replace(/#([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
  if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(text) || !text.trimEnd().endsWith('%%EOF') ||
    !decoded.includes('/Catalog') || !decoded.includes('/Page') || !text.includes('startxref') ||
    !text.includes('endobj') || interactivePdf.test(decoded)) {
    return '정적 PDF만 첨부할 수 있어요. 인쇄용 PDF로 다시 저장하거나 결과 링크를 등록해 주세요.'
  }
  return ''
}
