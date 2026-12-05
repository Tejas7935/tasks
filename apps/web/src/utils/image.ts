export const ACCEPTED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
])

export async function normalizeSquareImage(
  file: File,
  targetSize = 256,
  fileNameBase = 'image',
): Promise<File> {
  if (file.type === 'image/gif') return file
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return file
  try {
    const side = Math.min(bitmap.width, bitmap.height)
    const sx = Math.max(0, Math.floor((bitmap.width - side) / 2))
    const sy = Math.max(0, Math.floor((bitmap.height - side) / 2))
    const canvas = document.createElement('canvas')
    canvas.width = targetSize
    canvas.height = targetSize
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, targetSize, targetSize)
    const blob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, 'image/webp', 0.9),
    )
    if (!blob || !blob.size) return file
    const ext = blob.type === 'image/webp' ? 'webp' : 'png'
    return new File([blob], `${fileNameBase}.${ext}`, { type: blob.type })
  } finally {
    bitmap.close()
  }
}
