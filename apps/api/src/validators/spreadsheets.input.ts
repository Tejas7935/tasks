import { z } from 'zod';
import { idField } from './common';
import { filterInput } from './task.input';

const previewLimit = 500;
export const importSchema = z.object({
  rows: z.array(z.array(z.string().max(30000)).max(50)).min(1).max(previewLimit),
  mapping: z.record(z.string(), z.number().int().min(-1).max(49)),
  projectId: idField.optional(),
  validateOnly: z.boolean().optional(),
});

export const exportSchema = filterInput.extend({ format: z.enum(['csv', 'xlsx']).default('csv') });
