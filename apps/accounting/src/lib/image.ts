import { Plain } from '../data/errors'

export const FILE_TYPES = 'image/jpeg,image/png,image/webp,application/pdf'
const MAX_PDF = 4_500_000

export interface ReadyFile { blob: Blob; mediaType: string; extension: string; name: string }

/** Shrinks photos so they upload quickly on a phone but stay easy to read. PDFs go through as they are. */
export async function prepareFile(file: File): Promise<ReadyFile> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_PDF) throw new Plain('That PDF is too big. Use one under 4.5 MB.')
    return { blob: file, mediaType: file.type, extension: 'pdf', name: file.name }
  }
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) throw new Plain('That file could not be opened. Use a JPG, PNG or PDF.')
  const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')!
  // See-through areas would turn black in a JPEG.
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85))
  if (!blob) throw new Plain('That photo could not be prepared. Try another one.')
  return { blob, mediaType: 'image/jpeg', extension: 'jpg', name: file.name }
}

export const toBase64 = (blob: Blob) => new Promise<string>((done, fail) => {
  const reader = new FileReader()
  reader.onload = () => done(String(reader.result).split(',')[1] ?? '')
  reader.onerror = () => fail(new Plain('That file could not be read.'))
  reader.readAsDataURL(blob)
})
