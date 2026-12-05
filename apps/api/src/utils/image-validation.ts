import { BadRequestException } from '@nestjs/common';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

function matchesMagicBytes(mimeType: string, buf: Buffer): boolean {
  if (buf.length < 12) return false;
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/gif') {
    return buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export function validateUploadedImage(
  file?: { mimetype: string; buffer: Buffer; size: number },
): { mimetype: string; bytes: Uint8Array<ArrayBuffer> } {
  if (!file || !file.buffer?.length) {
    throw new BadRequestException('Choose an image file to upload.');
  }
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
    throw new BadRequestException('Use a PNG, JPEG, WebP, or GIF image.');
  }
  if (!matchesMagicBytes(file.mimetype, file.buffer)) {
    throw new BadRequestException('Uploaded file is not a valid image.');
  }
  return { mimetype: file.mimetype, bytes: Uint8Array.from(file.buffer) };
}
