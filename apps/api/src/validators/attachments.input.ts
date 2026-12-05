import { z } from 'zod';
import { idField } from './common';

const maxFileSize = 20 * 1024 * 1024;
export const reserveSchema = z.object({
      fileName: z.string().trim().min(1).max(200).regex(/^[^/\\\u0000-\u001f\u007f]+$/),
      mimeType: z.string().regex(/^(image\/(png|jpeg|webp|gif)|application\/(pdf|octet-stream|zip|vnd\.[a-z0-9.+-]+)|text\/(plain|csv))$/),
      size: z.number().int().min(1).max(maxFileSize),
      commentId: idField.optional(),
    });
