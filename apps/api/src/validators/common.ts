import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

export const idField = z.string().min(1).max(100);
export const titleField = z.string().trim().min(1).max(200);
export const colorField = z.string().regex(/^#[0-9a-f]{6}$/i);
export const dateField = z.iso.date();
export const frequencyField = z.enum(['DAILY', 'WEEKLY', 'MONTHLY']);
export const issueTypeField = z.enum(['EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK']);
export const projectKeyField = z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,5}$/, 'Use 2–6 uppercase letters or digits starting with a letter.');

export function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new BadRequestException([issue?.path.join('.'), issue?.message].filter(Boolean).join(' — '));
  }
  return result.data;
}
